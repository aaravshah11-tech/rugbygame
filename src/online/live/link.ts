/**
 * The connection between two phones for a live match.
 *
 * Signalling (offer / answer / ICE) goes over the room's private Supabase Realtime channel
 * "live:CODE". Once WebRTC is up, game traffic goes over two DataChannels: "u" (unordered,
 * no retries: snapshots and joystick) and "r" (reliable: events, buttons). If WebRTC can't
 * connect (strict NAT, no STUN), or drops mid-match, everything falls back to Realtime
 * broadcast at a lower rate.
 */
import type { RealtimeChannel } from '@supabase/supabase-js';
import { sb } from '../client';

export type Msg = { k: string; [x: string]: unknown };
export type Transport = 'connecting' | 'p2p' | 'relay';

const ICE: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];

const b64 = (buf: ArrayBuffer) => {
  let s = '';
  const u = new Uint8Array(buf);
  for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
  return btoa(s);
};
const unb64 = (s: string) => {
  const bin = atob(s);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u.buffer;
};

export class LiveLink {
  ch: RealtimeChannel | null = null;
  pc: RTCPeerConnection | null = null;
  u: RTCDataChannel | null = null;
  r: RTCDataChannel | null = null;
  transport: Transport = 'connecting';
  /** ms round trip, smoothed */
  rtt = 0;
  /** debug stats: rtt jitter (ms), messages in/out */
  jitter = 0;
  sent = 0;
  recvd = 0;
  lastHeard = 0;
  peerHere = false;
  closed = false;
  onMsg: (m: Msg) => void = () => {};
  onBin: (b: ArrayBuffer) => void = () => {};
  onChange: () => void = () => {};
  private pingT = 0;
  private relayT = 0;
  private pendingIce: RTCIceCandidateInit[] = [];

  constructor(
    public code: string,
    public role: 'host' | 'guest',
    public me: string,
  ) {}

  async open(): Promise<void> {
    const client = await sb();
    if (!client) throw new Error('Online is not set up');
    // private channels check the room table (only host + guest); realtime needs the JWT first
    const { data } = await client.auth.getSession();
    if (data.session) client.realtime.setAuth(data.session.access_token);
    const ch = client.channel(`live:${this.code}`, { config: { private: true, broadcast: { self: false, ack: false }, presence: { key: this.me } } });
    this.ch = ch;
    ch.on('broadcast', { event: 'sig' }, ({ payload }) => void this.signal(payload as Msg));
    ch.on('broadcast', { event: 'g' }, ({ payload }) => this.recv(payload as Msg));
    ch.on('presence', { event: 'sync' }, () => {
      const here = Object.keys(ch.presenceState()).some((k) => k !== this.me);
      if (here !== this.peerHere) {
        this.peerHere = here;
        if (here) this.lastHeard = performance.now();
        if (here && this.role === 'host' && this.transport !== 'p2p') void this.startRtc();
        this.onChange();
      }
    });
    await new Promise<void>((res, rej) => {
      const t = setTimeout(() => rej(new Error('Could not reach the room')), 12000);
      ch.subscribe((s, err) => {
        if (s === 'SUBSCRIBED') {
          clearTimeout(t);
          void ch.track({ at: Date.now() });
          res();
        } else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') {
          clearTimeout(t);
          rej(new Error(err?.message?.includes('nauthorized') ? 'Not allowed in this room' : 'Could not reach the room'));
        }
      });
    });
    this.pingT = window.setInterval(() => this.send({ k: 'ping', t: performance.now() }), 1000);
    // no direct link after 8 s: use the relay
    this.relayT = window.setTimeout(() => {
      if (this.transport === 'connecting') this.setTransport('relay');
    }, 8000);
  }

  private setTransport(t: Transport) {
    if (import.meta.env.DEV) console.log(`[live ${this.role}] transport ${this.transport} -> ${t}`, new Error().stack?.split('\n')[2]?.trim());
    this.transport = t;
    this.onChange();
  }

  // ---------------------------------------------------------------- WebRTC
  private makePc() {
    this.pc?.close();
    const pc = new RTCPeerConnection({ iceServers: ICE });
    this.pc = pc;
    this.pendingIce = [];
    pc.onicecandidate = (e) => e.candidate && this.sig({ k: 'ice', c: e.candidate.toJSON() });
    pc.onconnectionstatechange = () => {
      if (pc !== this.pc) return;
      if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected' || pc.connectionState === 'closed') {
        if (this.transport === 'p2p') this.setTransport('relay');
        // try again in a bit (host drives it)
        if (this.role === 'host' && !this.closed && pc.connectionState === 'failed') setTimeout(() => this.peerHere && this.transport !== 'p2p' && void this.startRtc(), 4000);
      }
    };
    pc.ondatachannel = (e) => this.bindDc(e.channel);
    return pc;
  }

  private bindDc(dc: RTCDataChannel) {
    dc.binaryType = 'arraybuffer';
    if (dc.label === 'u') this.u = dc;
    else this.r = dc;
    dc.onopen = () => {
      if (this.u?.readyState === 'open' && this.r?.readyState === 'open') {
        clearTimeout(this.relayT);
        this.setTransport('p2p');
      }
    };
    dc.onclose = () => {
      if (this.transport === 'p2p' && !this.closed) this.setTransport('relay');
    };
    dc.onmessage = (e) => {
      if (typeof e.data === 'string') this.recv(JSON.parse(e.data) as Msg);
      else this.recvBin(e.data as ArrayBuffer);
    };
  }

  private async startRtc() {
    if (import.meta.env.DEV) console.log(`[live ${this.role}] startRtc`);
    if (typeof RTCPeerConnection === 'undefined') return this.setTransport('relay');
    const pc = this.makePc();
    this.bindDc(pc.createDataChannel('u', { ordered: false, maxRetransmits: 0 }));
    this.bindDc(pc.createDataChannel('r', { ordered: true }));
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.sig({ k: 'offer', sdp: offer.sdp });
  }

  private async signal(m: Msg) {
    if (this.closed) return;
    try {
      if (m.k === 'offer' && this.role === 'guest') {
        const pc = this.makePc();
        await pc.setRemoteDescription({ type: 'offer', sdp: m.sdp as string });
        for (const c of this.pendingIce.splice(0)) await pc.addIceCandidate(c);
        const ans = await pc.createAnswer();
        await pc.setLocalDescription(ans);
        this.sig({ k: 'answer', sdp: ans.sdp });
      } else if (m.k === 'answer' && this.role === 'host' && this.pc) {
        await this.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp as string });
        for (const c of this.pendingIce.splice(0)) await this.pc.addIceCandidate(c);
      } else if (m.k === 'ice') {
        if (this.pc?.remoteDescription) await this.pc.addIceCandidate(m.c as RTCIceCandidateInit);
        else this.pendingIce.push(m.c as RTCIceCandidateInit);
      } else if (m.k === 'rtc?' && this.role === 'host') void this.startRtc();
    } catch {
      /* a bad candidate shouldn't end the match */
    }
  }

  private sig(m: Msg) {
    void this.ch?.send({ type: 'broadcast', event: 'sig', payload: m });
  }

  /** guest: ask the host to (re)start WebRTC */
  askRtc() {
    this.sig({ k: 'rtc?' });
  }

  // ---------------------------------------------------------------- game traffic
  private recv(m: Msg) {
    if (import.meta.env.DEV && (window as unknown as { __netcut?: boolean }).__netcut) return;
    this.recvd++;
    this.lastHeard = performance.now();
    if (m.k === 'ping') return this.send({ k: 'pong', t: m.t });
    if (m.k === 'pong') {
      const d = performance.now() - (m.t as number);
      if (this.rtt) this.jitter = this.jitter * 0.8 + Math.abs(d - this.rtt) * 0.2;
      this.rtt = this.rtt ? this.rtt * 0.7 + d * 0.3 : d;
      return this.onChange();
    }
    if (m.k === 'bin') return this.recvBin(unb64(m.d as string));
    this.onMsg(m);
  }
  private recvBin(b: ArrayBuffer) {
    if (import.meta.env.DEV && (window as unknown as { __netcut?: boolean }).__netcut) return;
    this.recvd++;
    this.lastHeard = performance.now();
    this.onBin(b);
  }

  /** dev: ?netsim=latency,jitter,loss% adds a fake bad network to everything this phone sends */
  private sim = (() => {
    if (!import.meta.env.DEV) return null;
    const q = new URLSearchParams(location.search).get('netsim');
    if (!q) return null;
    const [lat, jit, loss] = q.split(',').map(Number);
    return { lat: lat || 0, jit: jit || 0, loss: (loss || 0) / 100 };
  })();
  private relDue = 0;
  private out(f: () => void, reliable: boolean) {
    this.sent++;
    const w = window as unknown as { __netcut?: boolean };
    if (import.meta.env.DEV && w.__netcut) return;
    const sim = this.sim;
    if (!sim) return f();
    // lost packets: unreliable ones vanish; reliable ones arrive a round trip later (a resend)
    const lost = Math.random() < sim.loss;
    if (lost && !reliable) return;
    let d = sim.lat / 2 + Math.random() * sim.jit + (lost ? sim.lat : 0);
    // a reliable channel never reorders: each message waits for the one before it
    if (reliable) {
      const now = performance.now();
      d = Math.max(d, this.relDue - now);
      this.relDue = now + d;
    }
    setTimeout(f, d);
  }

  /** reliable message */
  send(m: Msg) {
    if (this.closed) return;
    this.out(() => this.sendNow(m), true);
  }
  private sendNow(m: Msg) {
    if (this.closed) return;
    if (this.transport === 'p2p' && this.r?.readyState === 'open') this.r.send(JSON.stringify(m));
    else void this.ch?.send({ type: 'broadcast', event: 'g', payload: m });
  }
  /** fast, droppable message (snapshots, joystick). Over the relay it is rate-limited by the caller. */
  sendFast(m: Msg | ArrayBuffer) {
    if (this.closed) return;
    this.out(() => this.sendFastNow(m), false);
  }
  private sendFastNow(m: Msg | ArrayBuffer) {
    if (this.closed) return;
    if (this.transport === 'p2p' && this.u?.readyState === 'open') {
      if (m instanceof ArrayBuffer) this.u.send(m);
      else this.u.send(JSON.stringify(m));
    } else if (m instanceof ArrayBuffer) void this.ch?.send({ type: 'broadcast', event: 'g', payload: { k: 'bin', d: b64(m) } });
    else void this.ch?.send({ type: 'broadcast', event: 'g', payload: m });
  }

  get silentFor() {
    return this.lastHeard ? performance.now() - this.lastHeard : 0;
  }

  async close() {
    if (this.closed) return;
    this.send({ k: 'bye' });
    this.closed = true;
    clearInterval(this.pingT);
    clearTimeout(this.relayT);
    this.u?.close();
    this.r?.close();
    this.pc?.close();
    const client = await sb();
    if (this.ch && client) await client.removeChannel(this.ch);
    this.ch = null;
  }
}
