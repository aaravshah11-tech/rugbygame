/**
 * Try Line ONLINE: everything the hub does with the server, in one place.
 * Every call can fail (no signal): callers show "Offline" and carry on.
 */
import type { RealtimeChannel } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';
import { errText, onlineConfigured, sb } from './client';

export interface Badge {
  c1: string;
  c2: string;
  shape?: string;
  emblem?: string;
  /** Update Day: the Locker look friends see (banner, card frame, celebration, kit) */
  look?: { banner?: string; frame?: string; cel?: string; kit?: string };
}
export interface OnlineProfile {
  id: string;
  username: string;
  friend_code: string;
  badge: Badge;
  fav_team: string | null;
  level: number;
  achievements: { id: string; tier: string }[];
  trophies: { kind: string; week: string }[];
}
export interface Stats {
  user_id: string;
  matches: number;
  wins: number;
  tries: number;
  streak: number;
  best_streak: number;
  kick_best: number;
  ut_rating: number;
  rivals_div: number;
  week: string;
  week_tries: number;
  week_wins: number;
  week_matches: number;
  /** online rank points this season (needs the ranks migration; 0 if missing) */
  rp?: number;
  season?: number;
}
export interface Notification {
  id: number;
  kind: string;
  body: Record<string, unknown>;
  read: boolean;
  created_at: string;
}

export type OnlineStatus = 'disabled' | 'connecting' | 'offline' | 'signedout' | 'noprofile' | 'ready';

interface State {
  status: OnlineStatus;
  me: OnlineProfile | null;
  friends: OnlineProfile[];
  online: Set<string>;
  /** what each online friend is doing: menu | match | ut | online */
  activity: Record<string, string>;
  notifications: Notification[];
  error: string | null;
}

let state: State = { status: onlineConfigured ? 'connecting' : 'disabled', me: null, friends: [], online: new Set(), activity: {}, notifications: [], error: null };
const listeners = new Set<() => void>();
function set(p: Partial<State>) {
  state = { ...state, ...p };
  for (const l of listeners) l();
}
export const getOnline = () => state;
export function useOnline(): State {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
  );
}

/** current week (UTC Monday), same as the server's week_key() */
export function weekKey(d = new Date()): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
  return t.toISOString().slice(0, 10);
}

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const c = await sb();
  const { data, error } = await c.rpc(fn, args);
  if (error) throw new Error(errText(error));
  return data as T;
}

// ---------------------------------------------------------------- start-up
let started = false;
let presence: RealtimeChannel | null = null;
let inbox: RealtimeChannel | null = null;

/**
 * Connect: restore (or create) the anonymous account, load profile, friends and notifications,
 * join presence. Safe to call many times; never throws.
 */
export async function connect(force = false): Promise<void> {
  if (!onlineConfigured) return set({ status: 'disabled' });
  if (started && !force) return;
  started = true;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    set({ status: 'offline' });
    window.addEventListener('online', () => void connect(true), { once: true });
    return;
  }
  try {
    const c = await sb();
    let { data } = await c.auth.getSession();
    if (!data.session) {
      // magic link landing (?code=… or #access_token) is picked up by getSession above;
      // otherwise a silent anonymous account for this phone
      const r = await c.auth.signInAnonymously();
      if (r.error) throw r.error;
      data = { session: r.data.session };
    }
    const uid = data.session!.user.id;
    const { data: me, error } = await c.from('profiles').select('*').eq('id', uid).maybeSingle();
    if (error) throw error;
    if (!me) return set({ status: 'noprofile', error: null });
    set({ me: me as OnlineProfile, status: 'ready', error: null });
    await Promise.all([refreshFriends(), refreshNotifications()]);
    joinPresence(uid);
    listenInbox(uid);
    void rpc('finalize_leagues').catch(() => {});
  } catch (e) {
    started = false;
    set({ status: 'offline', error: errText(e) });
  }
}

export async function createProfile(username: string, badge: Badge): Promise<void> {
  const p = await rpc<OnlineProfile>('create_profile', { p_username: username.trim(), p_badge: badge });
  set({ me: p, status: 'ready' });
  started = false;
  await connect(true);
}

export async function updateProfile(patch: Partial<Pick<OnlineProfile, 'username' | 'badge' | 'fav_team' | 'level' | 'achievements'>>) {
  const c = await sb();
  const me = state.me;
  if (!me) return;
  const { data, error } = await c.from('profiles').update(patch).eq('id', me.id).select('*').single();
  if (error) throw new Error(errText(error));
  set({ me: data as OnlineProfile });
}

/** keep this account on a new phone: link an email (sends a confirmation link) */
export async function linkEmail(email: string) {
  const c = await sb();
  const { error } = await c.auth.updateUser({ email }, { emailRedirectTo: location.origin + location.pathname });
  if (error) throw new Error(errText(error));
}
/** on the new phone: sign in with the email you linked (magic link) */
export async function signInWithEmail(email: string) {
  const c = await sb();
  const { error } = await c.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname } });
  if (error) throw new Error(errText(error));
}
export async function accountEmail(): Promise<string | null> {
  const c = await sb();
  const { data } = await c.auth.getUser();
  return data.user?.email ?? null;
}

// ---------------------------------------------------------------- friends + presence
export async function refreshFriends() {
  const c = await sb();
  const me = state.me;
  if (!me) return;
  const { data, error } = await c.from('friendships').select('friend_id, profiles!friendships_friend_id_fkey(*)').eq('user_id', me.id);
  if (error) throw new Error(errText(error));
  const friends = (data ?? []).map((r) => (r as unknown as { profiles: OnlineProfile }).profiles).filter(Boolean);
  friends.sort((a, b) => a.username.localeCompare(b.username));
  set({ friends });
}

export async function addFriend(code: string): Promise<OnlineProfile> {
  const f = await rpc<OnlineProfile>('add_friend', { p_code: code });
  await refreshFriends();
  return f;
}

export async function removeFriend(id: string) {
  const c = await sb();
  const me = state.me!;
  await c.from('friendships').delete().or(`and(user_id.eq.${me.id},friend_id.eq.${id}),and(user_id.eq.${id},friend_id.eq.${me.id})`);
  await refreshFriends();
}

function joinPresence(uid: string) {
  void sb().then((c) => {
    if (presence) void c.removeChannel(presence);
    presence = c.channel('presence:tryline', { config: { presence: { key: uid } } });
    presence
      .on('presence', { event: 'sync' }, () => {
        const st = presence!.presenceState() as Record<string, { st?: string }[]>;
        const activity: Record<string, string> = {};
        for (const [k, v] of Object.entries(st)) activity[k] = v[v.length - 1]?.st ?? 'menu';
        set({ online: new Set(Object.keys(st)), activity });
      })
      .subscribe((s) => {
        if (s === 'SUBSCRIBED') void presence!.track({ at: Date.now(), st: myActivity });
      });
  });
}
let myActivity = 'menu';
/** tell friends what you're doing (shown under your avatar in their lobby) */
export function setActivity(a: 'menu' | 'match' | 'ut' | 'online') {
  if (a === myActivity) return;
  myActivity = a;
  void presence?.track({ at: Date.now(), st: a }).catch(() => {});
}
export const activityText = (a?: string) => (a === 'match' ? 'In a match' : a === 'ut' ? 'In Ultimate Team' : a === 'online' ? 'In the lobby' : 'In menu');
/** your rank for friends to see (silently ignored until the ranks migration is run) */
export async function submitRp(rp: number, season: number) {
  if (state.status !== 'ready') return;
  await rpc('submit_rp', { p_rp: Math.max(0, Math.min(6000, Math.round(rp))), p_season: season }).catch(() => {});
}
export const friendsOnline = () => state.friends.filter((f) => state.online.has(f.id)).length;

// ---------------------------------------------------------------- notifications + emotes
export async function refreshNotifications() {
  const c = await sb();
  const me = state.me;
  if (!me) return;
  const { data, error } = await c.from('notifications').select('*').eq('user_id', me.id).order('created_at', { ascending: false }).limit(40);
  if (error) throw new Error(errText(error));
  set({ notifications: (data ?? []) as Notification[] });
}
function listenInbox(uid: string) {
  void sb().then((c) => {
    if (inbox) void c.removeChannel(inbox);
    inbox = c
      .channel('inbox:' + uid)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${uid}` }, (p) => {
        set({ notifications: [p.new as Notification, ...state.notifications].slice(0, 40) });
        for (const l of toastListeners) l(p.new as Notification);
      })
      .subscribe();
  });
}
const toastListeners = new Set<(n: Notification) => void>();
export function onNotification(fn: (n: Notification) => void) {
  toastListeners.add(fn);
  return () => void toastListeners.delete(fn);
}
export async function markRead(ids?: number[]) {
  const c = await sb();
  const me = state.me;
  if (!me) return;
  let q = c.from('notifications').update({ read: true }).eq('user_id', me.id).eq('read', false);
  if (ids?.length) q = q.in('id', ids);
  await q;
  set({ notifications: state.notifications.map((n) => (!ids || ids.includes(n.id) ? { ...n, read: true } : n)) });
}
export const unread = (kinds?: string[]) => state.notifications.filter((n) => !n.read && (!kinds || kinds.some((k) => n.kind.startsWith(k)))).length;

export const EMOTES = ['👏', '🔥', '😂', '😤'] as const;
export const sendEmote = (to: string, emote: string) => rpc('send_emote', { p_to: to, p_emote: emote });

/** One line of text for a notification. */
export function notificationText(n: Notification): string {
  const b = n.body as Record<string, string | number | boolean>;
  switch (n.kind) {
    case 'friend':
      return `${b.from} added you as a friend`;
    case 'emote':
      return `${b.from} sent ${b.emote}`;
    case 'challenge':
      return `${b.from} challenged you: beat ${b.score}!`;
    case 'challenge_result':
      return b.beat ? `${b.from} beat your ${b.kind === 'kick' ? 'kicking ' : ''}score! (${b.their} v ${b.yours})` : `${b.from} couldn't beat your score (${b.their} v ${b.yours})`;
    case 'league':
      return `Weekly league results are in: you finished ${ordinal(Number(b.rank))} with ${b.points} pts`;
    case 'squad_match':
      return `${b.from} played your squad: ${Number(b.their) > Number(b.yours) ? 'they won' : Number(b.their) < Number(b.yours) ? 'your squad won' : 'a draw'} ${b.their}-${b.yours}`;
    case 'trade':
      return b.counter ? `${b.from} sent a counter offer` : `New trade offer from ${b.from}`;
    case 'trade_accepted':
      return `${b.from} accepted your trade: collect your cards`;
    case 'trade_declined':
      return `${b.from} declined your trade`;
    case 'trade_cancelled':
      return `${b.from} cancelled a trade`;
    case 'live':
      return `${b.from} invited you to a live match (room ${b.room})`;
    default:
      return 'Something new';
  }
}
export const ordinal = (n: number) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');

// ---------------------------------------------------------------- stats + leaderboards
export async function submitMatch(us: number, them: number, tries: number, tackles: number, minutes: number) {
  if (state.status !== 'ready') return null;
  return rpc<Stats>('submit_match', { p_us: us, p_them: them, p_tries: tries, p_tackles: tackles, p_minutes: Math.max(1, Math.round(minutes)) });
}
export async function submitBests(kick: number | null, utRating: number | null, rivalsDiv: number | null) {
  if (state.status !== 'ready') return null;
  return rpc<Stats>('submit_bests', { p_kick: kick, p_ut_rating: utRating, p_rivals_div: rivalsDiv });
}
export async function friendStats(): Promise<Stats[]> {
  const c = await sb();
  const { data, error } = await c.from('stats').select('*');
  if (error) throw new Error(errText(error));
  return (data ?? []) as Stats[];
}

// ---------------------------------------------------------------- challenges
export interface Challenge {
  id: string;
  from_id: string;
  to_id: string | null;
  kind: 'kick' | 'moment' | 'drill' | 'sevens';
  seed: number;
  config: Record<string, unknown>;
  from_score: number;
  to_score: number | null;
  parent: string | null;
  created_at: string;
  from_name?: string;
  to_name?: string;
}
export const createChallenge = (to: string | null, kind: Challenge['kind'], seed: number, config: Record<string, unknown>, score: number, parent: string | null = null) =>
  rpc<Challenge>('create_challenge', { p_to: to, p_kind: kind, p_seed: seed, p_config: config, p_score: score, p_parent: parent });
export const getChallenge = (id: string) => rpc<Challenge | null>('get_challenge', { p_id: id });
export const answerChallenge = (id: string, score: number) => rpc<Challenge>('answer_challenge', { p_id: id, p_score: score });
export async function myChallenges(): Promise<Challenge[]> {
  const c = await sb();
  const { data, error } = await c.from('challenges').select('*').order('created_at', { ascending: false }).limit(60);
  if (error) throw new Error(errText(error));
  return (data ?? []) as Challenge[];
}
export const challengeLink = (id: string) => `${location.origin}${location.pathname}?challenge=${id}`;

// ---------------------------------------------------------------- league
export interface LeagueEntry {
  week: string;
  user_id: string;
  results: Record<string, { us: number; them: number; tries: number; pts: number }>;
  points: number;
  tries: number;
  played: number;
}
export const joinLeague = () => rpc<LeagueEntry>('join_league');
export const submitLeagueResult = (fixture: number, us: number, them: number, tries: number) =>
  rpc<LeagueEntry>('submit_league_result', { p_fixture: fixture, p_us: us, p_them: them, p_tries: tries });
export async function leagueTable(week = weekKey()): Promise<LeagueEntry[]> {
  const c = await sb();
  const { data, error } = await c.from('league_entries').select('*').eq('week', week);
  if (error) throw new Error(errText(error));
  return ((data ?? []) as LeagueEntry[]).sort((a, b) => b.points - a.points || b.tries - a.tries);
}
export async function leagueHistory(): Promise<{ week: string; user_id: string; rank: number; points: number; claimed: boolean }[]> {
  const c = await sb();
  const { data, error } = await c.from('league_results').select('*').order('week', { ascending: false }).limit(200);
  if (error) throw new Error(errText(error));
  return data ?? [];
}
export const claimLeagueReward = (week: string) => rpc<{ rank: number; points: number }>('claim_league_reward', { p_week: week });

// ---------------------------------------------------------------- squads
export interface SquadRow {
  user_id: string;
  club: { name: string; short: string; badge: Badge; kit: { primary: string; secondary: string; pattern: string }; stadium: string };
  cards: { base: string; special?: string; pos?: number }[];
  rating: number;
  chem: number;
  updated_at: string;
}
export async function uploadSquad(row: Omit<SquadRow, 'user_id' | 'updated_at'>) {
  if (state.status !== 'ready' || !state.me) return;
  const c = await sb();
  const { error } = await c.from('squads').upsert({ ...row, user_id: state.me.id, updated_at: new Date().toISOString() });
  if (error) throw new Error(errText(error));
}
export async function friendSquad(id: string): Promise<SquadRow | null> {
  const c = await sb();
  const { data, error } = await c.from('squads').select('*').eq('user_id', id).maybeSingle();
  if (error) throw new Error(errText(error));
  return data as SquadRow | null;
}
export const recordSquadMatch = (owner: string, us: number, them: number) => rpc('record_squad_match', { p_owner: owner, p_us: us, p_them: them });
export async function squadMatches(): Promise<{ player_id: string; owner_id: string; player_score: number; owner_score: number; created_at: string }[]> {
  const c = await sb();
  const { data, error } = await c.from('squad_matches').select('*').order('created_at', { ascending: false }).limit(200);
  if (error) throw new Error(errText(error));
  return data ?? [];
}

// ---------------------------------------------------------------- trades
export interface TradeCard {
  base: string;
  special?: string;
  pos?: number;
  untradeable?: boolean;
}
export interface Trade {
  id: string;
  from_id: string;
  to_id: string;
  give: TradeCard[];
  want: TradeCard[];
  coins: number;
  got: TradeCard[] | null;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled' | 'countered';
  from_collected: boolean;
  to_collected: boolean;
  parent: string | null;
  created_at: string;
}
export const createTrade = (to: string, give: TradeCard[], want: TradeCard[], coins: number, parent: string | null = null) =>
  rpc<Trade>('create_trade', { p_to: to, p_give: give, p_want: want, p_coins: coins, p_parent: parent });
export const respondTrade = (id: string, action: 'accept' | 'decline' | 'cancel', got: TradeCard[] | null = null) =>
  rpc<Trade>('respond_trade', { p_id: id, p_action: action, p_got: got });
export const collectTrade = (id: string) => rpc<{ cards: TradeCard[]; coins: number } | null>('collect_trade', { p_id: id });
export async function myTrades(): Promise<Trade[]> {
  const c = await sb();
  const { data, error } = await c.from('trades').select('*').order('created_at', { ascending: false }).limit(60);
  if (error) throw new Error(errText(error));
  return (data ?? []) as Trade[];
}

// ---------------------------------------------------------------- events
export const submitEventScore = (event: string, score: number) => rpc('submit_event_score', { p_event: event, p_score: score });
export async function eventScores(event: string): Promise<{ user_id: string; score: number }[]> {
  const c = await sb();
  const { data, error } = await c.from('event_scores').select('user_id, score').eq('event_id', event).order('score', { ascending: false });
  if (error) throw new Error(errText(error));
  return data ?? [];
}

/** a player's display name: me, a friend, or "Player" */
export function nameOf(id: string | null | undefined): string {
  if (!id) return 'Player';
  if (state.me?.id === id) return state.me.username;
  return state.friends.find((f) => f.id === id)?.username ?? 'Player';
}
export const profileOf = (id: string) => (state.me?.id === id ? state.me : state.friends.find((f) => f.id === id) ?? null);

// dev builds: poke the online layer from tests
if (import.meta.env.DEV && typeof window !== 'undefined')
  void import('./api').then((m) => Object.assign(window, { __online: m }));
