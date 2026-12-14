import { posInfo, RATING_KEYS, RATING_LABEL } from '../data/players';
import { rand } from '../util/rng';
import { useEffect, useMemo, useRef, useState } from 'react';
import { MatchEngine } from '../game/engine';
import { loadPlayerAsset } from '../game/view/assets';
import { createInput, type KickKind, type EngineEvent, type EngineResult, type HudState, type MatchConfig, type MiniGameRequest, type PenaltyChoice, type PlaceKickRequest, type SetPlayId, type RefSignal } from '../game/types';
import { ActionButtons, setControlLayout, CatchButton, DodgeLayer, Joystick, KICKS, KickPicker, KickSwipe } from '../ui/controls';
import { RefSignalIcon } from '../ui/RefSignal';
import { GameLogo } from '../ui/GameLogo';
import { MiniGame, PlaceKickUI, PROMPT_TIMEOUT, ScoreBug, ScrumBattle, usePromptTimeout, type BugFlip, type Comm } from '../ui/overlays';
import { audio } from '../util/audio';
import { TeamLogo } from '../ui/logos';
import { BrandLogo } from '../ui/BrandLogo';
import { COMP_TITLE, GROUND_TITLE, SPONSOR_BY_ID, TEAM_DEALS } from '../data/sponsors';
import type { MatchSponsors } from '../sponsors/manager';
import { TacticsPanel } from '../ui/tactics';
import { BUILTIN_DIAGRAMS, CustomPlaysEditor, customDiagram, PlayDiagram } from '../ui/setplays';
import { getProfile, update, useProfile } from '../state/store';
import { MatchTip, TutorialOverlay, type TutState } from '../ui/tutorial';
import type { TipId } from '../tutorial/steps';
import { finishTutorial } from '../state/outcomes';
import { clipsSupported, recordClip, shareClip } from '../online/clips';
import type { CameraMode } from '../state/types';
import type { LiveMatch } from '../online/live/session';
import { LiveHud } from '../online/live/LiveHud';
import { goalCoins, matchGoals } from '../game/goals';
import { MODIFIERS, modifierInfo, type Modifier } from '../game/engine/fun';

export interface MatchOutcome {
  title: string;
  lines: string[];
  coins: number;
  /** extra buttons on the result card (e.g. "Challenge a friend", "Rematch") */
  actions?: { label: string; primary?: boolean; run: () => void }[];
  /** something to show above the lines (the side-by-side challenge result) */
  extra?: React.ReactNode;
}

const SET_PLAYS: { id: SetPlayId; name: string; desc: string }[] = [
  { id: 'crash', name: 'Crash Ball', desc: 'Inside centre runs a hard line off you — next pass finds him' },
  { id: 'loop', name: 'Loop Play', desc: 'Pass to 12, fly-half loops round for the return' },
  { id: 'miss', name: 'Skip Wide', desc: 'Long pass to the outside backs, winger hugs the touchline' },
  { id: 'switch', name: 'Switch Play', desc: 'Outside centre cuts back for an inside ball' },
  { id: 'upandunder', name: 'Up & Under', desc: 'High hanging kick, back three chase' },
];

const emptyHud: HudState = {
  userScore: 0, cpuScore: 0, clock: '00:00', half: 1, attacking: false, canAct: false,
  controlledName: '', controlledNum: 0, stamina: 1, timeUp: false, phase: 'pre', phaseNum: 0, ruck: null, canDrop: false, mph: 0, scrum: null, nearDef: false, offload: false, ruckDef: 'none', ruckBall: null, catchPrompt: false, wind: { deg: 0, mph: 0 }, isNine: false, call: null, penTouch: false, atBase: false, nineWait: false, chargePrompt: null, canDiveTry: false, kickoffAim: false, maulDefend: false, advantage: null, sinBin: [],
};

export function MatchScreen({
  cfg,
  onFinish,
  onDrillDone,
  onExit,
  onTutorialMatch,
  live,
}: {
  cfg: MatchConfig;
  onFinish?: (r: EngineResult) => MatchOutcome;
  onDrillDone?: (score: number, total: number) => MatchOutcome;
  onExit: () => void;
  /** tutorial: steps 1-9 done, start the mini match */
  onTutorialMatch?: () => void;
  /** live 1v1 with a friend (beta) */
  live?: LiveMatch;
}) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<MatchEngine | null>(null);
  const input = useRef(createInput());
  const profile = useProfile();
  const [hud, setHud] = useState<HudState>(emptyHud);
  const [shake, setShake] = useState(0);
  const [slot, setSlot] = useState(!!cfg.chaos);
  const [comms, setComms] = useState<Comm[]>([]);
  const [mini, setMini] = useState<MiniGameRequest | null>(null);
  const [pk, setPk] = useState<PlaceKickRequest | null>(null);
  const [penalty, setPenalty] = useState<{ canKick: boolean; resolve: (c: PenaltyChoice) => void } | null>(null);
  const [halftime, setHalftime] = useState(false);
  const [outcome, setOutcome] = useState<MatchOutcome | null>(null);
  // challenge goals: two bonus objectives for this match (kick-off card, ticked off at full time)
  const goals = useMemo(() => (onFinish ? matchGoals(cfg) : []), [cfg, onFinish]);
  const [goalsMet, setGoalsMet] = useState<boolean[] | null>(null);
  const [paused, setPaused] = useState(false);
  const [pauseTab, setPauseTab] = useState<'menu' | 'tactics' | 'subs'>('menu');
  const [plays, setPlays] = useState(false);
  const [drill, setDrill] = useState<{ text: string; progress: string } | null>(null);
  setControlLayout(profile.settings.controlLayout);
  const [kickMenu, setKickMenu] = useState(false);
  const contestStart = useRef<{ y: number; t: number } | null>(null);
  const [designing, setDesigning] = useState(false);
  const [kickKind, setKickKind] = useState<KickKind>('punt');
  const [intro, setIntro] = useState<null | { title: string; sub: string }>(null);
  const [fullStats, setFullStats] = useState<import('../game/types').MatchStats | null>(null);
  const [tmo, setTmo] = useState<null | 'check' | 'try' | 'notry' | 'review' | 'done'>(null);
  const [tmoWhat, setTmoWhat] = useState('');
  const [bugFlip, setBugFlip] = useState<BugFlip | null>(null);
  const [stat, setStat] = useState<null | { id: number; label: string; a: number; b: number; pct: boolean }>(null);
  const [replayWipe, setReplayWipe] = useState(0);
  const [shouts, setShouts] = useState<{ id: number; text: string; x: number; y: number; mine: boolean }[]>([]);
  const [refCall, setRefCall] = useState<null | { id: number; text: string; signal: RefSignal }>(null);
  const [teeRunner, setTeeRunner] = useState<string | null>(null);
  const [pops, setPops] = useState<{ id: number; text: string; tone: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [sp, setSp] = useState<MatchSponsors | null>(null);
  // loading screen: the competition's title sponsor and the home side's partners, rotating
  const loadingBrands = useMemo(() => {
    if (cfg.realSponsors === false) return [];
    const home = cfg.userIsHome ? cfg.user.id : cfg.cpu.id;
    const ids = [GROUND_TITLE[home] ?? COMP_TITLE[cfg.competition ?? 'quick'], ...(TEAM_DEALS[home]?.partners ?? [])].filter((id, i, a) => id && a.indexOf(id) === i);
    return ids.map((id) => SPONSOR_BY_ID[id]).filter(Boolean);
  }, [cfg]);
  const [brandI, setBrandI] = useState(0);
  useEffect(() => {
    if (!loading || loadingBrands.length < 2) return;
    const t = setInterval(() => setBrandI((i) => i + 1), 1100);
    return () => clearInterval(t);
  }, [loading, loadingBrands.length]);
  const [tryBanner, setTryBanner] = useState<{ id: number; scorer: string; team: string; user: boolean } | null>(null);
  const [replay, setReplay] = useState(false);
  const [howTo, setHowTo] = useState(false);
  // try clips: a "Save clip" button for a while after you score
  const [clipBtn, setClipBtn] = useState(false);
  const [clipState, setClipState] = useState<'idle' | 'rec' | 'saved'>('idle');
  const clipTimer = useRef(0);
  const [tut, setTut] = useState<TutState | null>(null);
  // contextual tips: first 3 matches (or always in the tutorial mini match), each once
  const tipsOn = cfg.tips === 'all' || (cfg.tips !== 'off' && !cfg.drill && !cfg.challenge && !cfg.kickChallenge && profile.stats.matches < 3);
  const [tip, setTip] = useState<TipId | null>(null);
  const tipsShown = useRef(new Set<string>());
  const showTip = (id: TipId) => {
    if (!tipsOn || tipsShown.current.has(id)) return;
    if (cfg.tips !== 'all' && (getProfile().tipsSeen ?? []).includes(id)) return;
    if (cfg.tips !== 'all' && !['penalty', 'lineout', 'maul', 'advantage', 'sinbin'].includes(id)) return;
    tipsShown.current.add(id);
    setTip(id);
    if (cfg.tips !== 'all') update((p) => (p.tipsSeen = [...(p.tipsSeen ?? []), id]));
  };
  useEffect(() => {
    if (!tipsOn || loading) return;
    if (hud.phase === 'lineout') showTip('lineout');
    else if (hud.phase === 'maul') showTip('maul');
    else if (hud.phase === 'scrum') showTip('scrum');
    else if (hud.ruck) showTip('ruck');
    else if (hud.kickoffAim) showTip('kickoff');
    if (hud.advantage) showTip('advantage');
    if (hud.sinBin.length) showTip('sinbin');
  }, [hud.phase, hud.ruck, hud.kickoffAim, hud.advantage, hud.sinBin.length, loading]); // eslint-disable-line react-hooks/exhaustive-deps
  // a penalty decision left too long goes to the obvious option
  usePromptTimeout(PROMPT_TIMEOUT.penaltyChoice, paused || howTo, () => {
    if (!penalty) return;
    penalty.resolve(penalty.canKick ? 'goal' : 'touch');
    setPenalty(null);
  }, !!penalty);
  const commId = useRef(0);
  const finished = useRef(false);
  const showTipRef = useRef(showTip);
  showTipRef.current = showTip;

  useEffect(() => {
    const onEvent = (e: EngineEvent) => {
      switch (e.type) {
        case 'hud':
          setHud(e.hud);
          break;
        case 'commentary': {
          const id = ++commId.current;
          setComms((c) => [...c.slice(-1), { id, text: e.text, tone: e.tone, sub: e.sub }]);
          setTimeout(() => setComms((c) => c.filter((x) => x.id !== id)), 2300);
          break;
        }
        case 'minigame':
          setMini(e.req);
          break;
        case 'minigameCancel':
          setMini((m) => (m && !m.blocking ? null : m));
          break;
        case 'placekick':
          setPk(e.req);
          break;
        case 'placekickDone':
          setPk(null);
          break;
        case 'penalty':
          setPenalty({ canKick: e.canKick, resolve: e.resolve });
          showTipRef.current('penalty');
          break;
        case 'tutorial':
          setTut({ step: e.step, task: e.task, stepDone: e.stepDone, finished: e.finished });
          break;
        case 'halftime':
          setTimeout(() => setHalftime(true), 1500);
          break;
        case 'end':
          if (finished.current) return;
          finished.current = true;
          if (e.result.match) setFullStats(e.result.match);
          setTimeout(() => {
            const out = onFinish ? onFinish(e.result) : { title: 'Full time', lines: [], coins: 0 };
            if (goals.length) {
              const met = goals.map((g) => g.done(e.result));
              const bonus = goals.reduce((a, g, i) => a + (met[i] ? goalCoins(g, cfg) : 0), 0);
              if (bonus) update((p) => (p.coins += bonus));
              setGoalsMet(met);
              out.coins += bonus;
            }
            setOutcome(out);
          }, 1800);
          break;
        case 'try': {
          if (e.userScored && clipsSupported()) {
            setClipBtn(true);
            setClipState('idle');
            clearTimeout(clipTimer.current);
            clipTimer.current = window.setTimeout(() => setClipBtn(false), 20000);
          }
          const id = ++commId.current;
          setTryBanner({ id, scorer: e.scorer, team: e.team, user: e.userScored });
          setComms([]);
          setTimeout(() => setTryBanner((b) => (b && b.id === id ? null : b)), 2600);
          break;
        }
        case 'replay':
          setReplay(e.active);
          // the logo wipe in and out of a replay
          setReplayWipe((w) => w + 1);
          break;
        case 'drill':
          setDrill({ text: e.text, progress: e.progress });
          break;
        case 'intro':
          setIntro(e.on ? { title: e.title, sub: e.sub } : null);
          break;
        case 'teeRunner':
          setTeeRunner(e.on ? e.name : null);
          break;
        case 'tmo':
          setTmo(e.stage);
          setTmoWhat(e.what ?? '');
          if (e.stage !== 'check' && e.stage !== 'review') setTimeout(() => setTmo(null), 1500);
          break;
        case 'statFlash': {
          const id = ++commId.current;
          setStat({ id, label: e.label, a: e.a, b: e.b, pct: e.pct });
          setTimeout(() => setStat((s) => (s && s.id === id ? null : s)), 4200);
          break;
        }
        case 'bug': {
          const id = ++commId.current;
          const color = e.side === 0 ? cfg.user.kit.primary : cfg.cpu.kit.primary;
          setBugFlip({ id, kind: e.kind, team: e.team, name: e.name, color });
          setTimeout(() => setBugFlip((f) => (f && f.id === id ? null : f)), e.kind === 'tmo' ? 2600 : 3600);
          break;
        }
        case 'shout': {
          const id = ++commId.current;
          setShouts((s) => [...s.slice(-1), { id, text: e.text, x: e.x, y: e.y, mine: e.mine }]);
          setTimeout(() => setShouts((s) => s.filter((x) => x.id !== id)), 950);
          break;
        }
        case 'ref': {
          const id = ++commId.current;
          setRefCall({ id, text: e.text, signal: e.signal });
          setTimeout(() => setRefCall((r) => (r && r.id === id ? null : r)), 2000);
          break;
        }
        case 'pop': {
          const id = ++commId.current;
          setPops((p) => [...p.slice(-1), { id, text: e.text, tone: e.tone }]);
          setTimeout(() => setPops((p) => p.filter((x) => x.id !== id)), 1100);
          break;
        }
        case 'shake':
          setShake(1);
          setTimeout(() => setShake(0), 460);
          break;
        case 'drillDone':
          if (finished.current) return;
          finished.current = true;
          setOutcome(onDrillDone ? onDrillDone(e.score, e.total) : { title: 'Drill complete', lines: [], coins: 0 });
          break;
      }
    };
    let eng: MatchEngine | null = null;
    let cancelled = false;
    let detachLive: (() => void) | null = null;
    audio.stopMusic();
    void loadPlayerAsset().then((asset) => {
      if (cancelled) return;
      eng = new MatchEngine(host.current!, cfg, input.current, onEvent, asset);
      engine.current = eng;
      setSp(eng.sponsors);
      // the dev panel's FPS overlay reads the engine (and tests use it)
      Object.assign(window, { __engine: eng });
      if (import.meta.env.DEV) Object.assign(window, { __rand: rand });
      setLoading(false);
      let seen = false;
      try {
        seen = localStorage.getItem('tl-howto') === '1';
      } catch {
        /* private mode */
      }
      // the guided tutorial replaced the kick-off How to Play card (it is still in the pause menu)
      const firstTime = false && !cfg.drill && !cfg.challenge && !seen;
      // first match: How to Play comes first; the intro only starts once it's closed
      eng.start(firstTime);
      if (live) detachLive = live.attach(eng, onEvent);
      if (firstTime) {
        eng.setPaused(true);
        setHowTo(true);
      }
    });
    const vis = () => {
      if (document.hidden && eng && live?.role !== 'guest') {
        setPaused(true);
        eng.setPaused(true);
      }
    };
    document.addEventListener('visibilitychange', vis);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', vis);
      detachLive?.();
      // only end the live match when this screen really goes (not a dev double-mount)
      const node = host.current;
      if (live) setTimeout(() => !node?.isConnected && live.leave(), 0);
      eng?.dispose();
      engine.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pause = (p: boolean) => {
    audio.click();
    setPaused(p);
    // live guest: the menu opens but the match carries on (the host runs it)
    if (live?.role !== 'guest') engine.current?.setPaused(p);
  };

  // live: the host restarts the second half for both phones
  useEffect(() => {
    if (live && halftime && hud.phase !== 'halftime' && hud.phase !== 'dead') setHalftime(false);
  }, [live, halftime, hud.phase]);

  const userIsHome = cfg.userIsHome;
  const userSide = { id: cfg.user.id, short: cfg.user.short, color: cfg.user.kit.primary, score: hud.userScore };
  const cpuSide = { id: cfg.cpu.id, short: cfg.cpu.short, color: cfg.cpu.kit.primary, score: hud.cpuScore };
  const showControls = !loading && !howTo && !replay && !tryBanner && hud.phase !== 'dead' && hud.phase !== 'maul' && hud.phase !== 'scrum' && hud.phase !== 'lineout' && !pk && !(mini && mini.blocking) && !penalty && !halftime && !outcome && cfg.drill !== 'kicking' && cfg.drill !== 'setpieces';
  // swipe kick: slow motion while the swipe layer is up; it closes if the moment passes
  const swipeKick = kickMenu && (profile.settings.kickControls ?? 'swipe') === 'swipe';
  const swipeLive = swipeKick && showControls && hud.attacking;
  useEffect(() => {
    if (!swipeKick) return;
    if (!swipeLive) setKickMenu(false);
    engine.current?.setKickHold(swipeLive);
    return () => engine.current?.setKickHold(false);
  }, [swipeKick, swipeLive]);

  return (
    <div className={`match-root ${profile.settings.leftHanded ? 'left-handed' : ''} ${shake ? 'shake' : ''} ${cfg.rumble ? 'rumble' : ''}`} style={{ ['--btn-scale' as string]: profile.settings.buttonScale ?? 1 }}>
      <div ref={host} className="match-canvas" />
      <div className="vignette" />
      {loading && (
        <div className="gate" style={{ background: 'var(--bg)' }}>
          <div className="logo">
            TRY <span>LINE</span>
          </div>
          <div className="muted italic">Warming up the players…</div>
          {loadingBrands.length > 0 && (
            <div className="loading-partners">
              <small>Official partners</small>
              <div className="loading-brand" key={brandI}>
                <BrandLogo sponsor={loadingBrands[brandI % loadingBrands.length]} height={30} />
              </div>
            </div>
          )}
        </div>
      )}
      {slot && cfg.chaos && <ChaosSlot mod={cfg.chaos} onDone={() => setSlot(false)} />}
      {intro && !howTo && (
        <div className="intro-card" onPointerDown={() => engine.current?.skipIntro()}>
          {cfg.drill || cfg.challenge ? (
            <>
              <div className="intro-title">{intro.title}</div>
              <div className="intro-sub">{intro.sub}</div>
            </>
          ) : (
            // broadcast-style versus card: badges slam in from each side
            <div className="vs">
              {[userIsHome ? cfg.user : cfg.cpu, userIsHome ? cfg.cpu : cfg.user].map((t, i) => (
                <div key={t.id} className={`vs-team ${i ? 'r' : 'l'}`} style={{ '--kit': t.kit.primary } as React.CSSProperties}>
                  <TeamLogo id={t.id} size={64} />
                  <b>{t.name}</b>
                </div>
              ))}
              <div className="vs-v">V</div>
              <div className="vs-venue">
                <span className="vs-wx" aria-label={cfg.weather === 'rain' ? 'Rain' : 'Dry'}>{cfg.weather === 'rain' ? '🌧' : '☾'}</span>
                {intro.sub}
              </div>
              {goals.length > 0 && (
                <div className="match-goals">
                  <small>Match goals</small>
                  {goals.map((g) => (
                    <div key={g.id}>
                      {g.text} <span className="coins"><i className="coin-dot" />{goalCoins(g, cfg)}</span>
                    </div>
                  ))}
                </div>
              )}
              {sp && (
                <div className="vs-sponsor">
                  <small>In association with</small> <BrandLogo sponsor={sp.title} height={20} />
                </div>
              )}
              <button className="btn primary vs-go" onPointerDown={(e) => (e.stopPropagation(), engine.current?.skipIntro())}>
                Kick off
              </button>
            </div>
          )}
          <div className="intro-skip">Tap to skip</div>
        </div>
      )}
      <div className="hud">
        {!cfg.drill && (
          <ScoreBug
            hud={hud}
            left={userIsHome ? userSide : cpuSide}
            right={userIsHome ? cpuSide : userSide}
            comp={cfg.competition}
            flip={replay ? null : bugFlip}
            advantageTeam={hud.advantage ? (hud.advantage === 'user' ? cfg.user.short : cfg.cpu.short) : null}
          />
        )}
        {drill && cfg.drill && (
          <div className="drill-bar">
            <b>{drill.progress}</b>
            <div>{drill.text}</div>
          </div>
        )}
        {showControls && hud.controlledName && (
          <div className="ctrl-name">
            <span style={{ color: hud.attacking ? 'var(--neon)' : 'var(--pink)' }}>#{hud.controlledNum}</span>
            {hud.controlledName}
            <span className="stam">
              <i style={{ width: `${hud.stamina * 100}%` }} />
            </span>
          </div>
        )}
        {live && <LiveHud live={live} hud={hud} input={input.current} onExit={onExit} />}
        {hud.fun && <FunHud f={hud.fun} />}
        <button className="pause-btn" aria-label="Pause" onClick={() => pause(true)}>
          ❚❚
        </button>
        {!cfg.drill && !loading && hud.phase !== 'pre' && (
          <div className={`phase-chip ${hud.attacking ? '' : 'def'}`}>
            <b>{hud.attacking ? 'Attacking' : 'Defending'}</b>
            {hud.attacking && hud.phaseNum > 0 && <span>Phase {hud.phaseNum + 1}</span>}
            {hud.phase === 'ruck' && <span>Ruck</span>}
            {comms.length > 0 && !tryBanner && (
              <span className="call">
                {comms[comms.length - 1].text}
                {comms[comms.length - 1].sub ? ` · ${comms[comms.length - 1].sub}` : ''}
              </span>
            )}
          </div>
        )}
        {showControls && hud.attacking && (hud.ruck === 'attack' || hud.phaseNum > 0) && hud.canAct && !cfg.drill && (
          <button className="setplays-btn pill-bottom" onClick={() => (audio.click(), setPlays(true))}>
            Set Plays
          </button>
        )}
        {showControls && !kickMenu && hud.attacking && !hud.ruck && hud.canAct && !cfg.drill && (
          <div className="moves-strip">
            <small>MOVES</small>
            {[
              { id: 'crash' as SetPlayId, name: 'Crash' },
              { id: 'loop' as SetPlayId, name: 'Loop' },
              { id: 'miss' as SetPlayId, name: 'Skip' },
              { id: 'switch' as SetPlayId, name: 'Switch' },
              ...(cfg.customPlays ?? []).map((cp) => ({ id: `custom:${cp.id}` as SetPlayId, name: cp.name })),
            ]
              // starred plays (Set Plays screen) come first
              .sort((a, b) => Number((profile.settings.favPlays ?? []).includes(b.id)) - Number((profile.settings.favPlays ?? []).includes(a.id)))
              .map((m) => (
              <button
                key={m.id}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  audio.click();
                  input.current.actions.push({ type: 'setplay', id: m.id });
                }}
              >
                {(profile.settings.favPlays ?? []).includes(m.id) ? '★ ' : ''}
                {m.name}
              </button>
            ))}
          </div>
        )}
        {tryBanner && <div className={`try-flash ${tryBanner.user ? '' : 'them'}`} key={'f' + tryBanner.id} />}
        {tryBanner && (
          <div className={`try-banner ${tryBanner.user ? '' : 'them'}`} key={tryBanner.id}>
            <div className="try-word">TRY!</div>
            <div className="try-sub">
              {tryBanner.scorer} · {tryBanner.team}
            </div>
          </div>
        )}
        {clipBtn && !outcome && (
          <button
            className={`clip-btn ${clipState === 'rec' ? 'rec' : ''}`}
            onPointerDown={async (e) => {
              e.stopPropagation();
              const eng = engine.current;
              if (!eng || clipState === 'rec') return;
              // wait for the try replay to finish, then record our own
              const go = async () => {
                if (eng.replay) return void setTimeout(go, 300);
                setClipState('rec');
                const c = await recordClip(eng, { home: cfg.user.short, away: cfg.cpu.short, score: `${hud.userScore}-${hud.cpuScore}`, title: `${cfg.user.short} try v ${cfg.cpu.short}` });
                setClipState(c ? 'saved' : 'idle');
                if (c) void shareClip(c);
                setTimeout(() => setClipBtn(false), 2500);
              };
              void go();
            }}
          >
            {clipState === 'rec' ? '● Recording…' : clipState === 'saved' ? '✓ Clip saved' : '🎬 Save clip'}
          </button>
        )}
        {replayWipe > 0 && (
          <div key={replayWipe} className="replay-wipe">
            <GameLogo size={56} />
          </div>
        )}
        {replay && (
          <div className="replay-frame" aria-hidden>
            <i className="c tl" />
            <i className="c tr" />
            <i className="c bl" />
            <i className="c br" />
          </div>
        )}
        {stat && !replay && (
          <div key={stat.id} className="stat-flash">
            <span className="t">{cfg.userIsHome ? cfg.user.short : cfg.cpu.short}</span>
            <b>{cfg.userIsHome ? stat.a : stat.b}{stat.pct ? '%' : ''}</b>
            <span className="lbl">{stat.label}</span>
            <b>{cfg.userIsHome ? stat.b : stat.a}{stat.pct ? '%' : ''}</b>
            <span className="t">{cfg.userIsHome ? cfg.cpu.short : cfg.user.short}</span>
            {stat.pct && (
              <i className="bar" style={{ ['--p' as string]: `${cfg.userIsHome ? stat.a : stat.b}%` }} />
            )}
          </div>
        )}
        {replay && (
          <button className="replay-tag" onClick={() => engine.current?.skipReplay()}>
            <span className="rec" /> REPLAY <small>tap to skip</small>
          </button>
        )}
        {replay && sp && (
          <div className="replay-sting" style={{ '--b': sp.replay.colors.bg } as React.CSSProperties}>
            <small>Replay brought to you by</small>
            <BrandLogo sponsor={sp.replay} height={22} />
          </div>
        )}
        {sp && !cfg.drill && !loading && hud.phase !== 'pre' && (
          <div className="bug-sponsor">
            <small>in association with</small> <BrandLogo sponsor={sp.title} height={13} />
          </div>
        )}
        {pops.map((p) => (
          <div key={p.id} className={`pop-text pop-${p.tone}`}>
            {p.text}
          </div>
        ))}
        {kickMenu && showControls && hud.attacking && (profile.settings.kickControls ?? 'swipe') === 'swipe' && (
          <KickSwipe input={input.current} base={kickKind} pro={!!profile.settings.proControls} onClose={() => setKickMenu(false)} />
        )}
        {kickMenu && hud.attacking && profile.settings.kickControls === 'aim' && (
          <KickPicker
            input={input.current}
            isNine={hud.isNine}
            kind={kickKind}
            setKind={setKickKind}
            powerMode
            aimAt={(x, y, k) => engine.current?.aimKickAt(x, y, k) ?? null}
            onClose={(kicked) => {
              setKickMenu(false);
              engine.current?.setAimFreeze(false);
              if (!kicked) engine.current?.clearKickTarget();
            }}
          />
        )}
        {hud.atBase && (
          <div className="base-tag">
            <b>#9 AT THE BASE</b> {hud.controlledName}
          </div>
        )}
        {hud.chargePrompt && (
          <div className={`charge-layer ${hud.chargePrompt}`} onPointerDown={() => input.current.actions.push({ type: 'charge' })}>
            <div className="charge-banner">
              <small>THEIR CONVERSION</small>
              {hud.chargePrompt === 'wait' ? 'WAIT FOR THE RUN-UP…' : 'CHARGE! TAP!'}
            </div>
            <div className={`charge-btn ${hud.chargePrompt}`}>
              CHARGE
              <small>{hud.chargePrompt === 'wait' ? 'too early = wasted' : 'GO NOW!'}</small>
            </div>
          </div>
        )}
        {showControls && !paused && hud.canDiveTry && (
          <button className="dive-try-btn" onPointerDown={() => input.current.actions.push({ type: 'diveTry' })}>
            DIVE!
            <small>for the line</small>
          </button>
        )}
        {hud.maulDefend && (
          <button className="collapse-btn" onPointerDown={() => input.current.actions.push({ type: 'collapseMaul' })}>
            COLLAPSE
            <small>stop the drive · penalty risk</small>
          </button>
        )}
        {hud.nineWait && <div className="base-tag wait">WAITING FOR THE 9…</div>}
        {hud.penTouch && !penalty && (
          <KickPicker key="pen" input={input.current} isNine={false} kind="touch" locked title="Kick for touch" aimAt={(x, y, k) => engine.current?.aimKickAt(x, y, k) ?? null}
            flick={(dx, dy, k) => engine.current?.aimKickFlick(dx, dy, k) ?? null} onClose={() => {}} />
        )}
        {hud.kickoffAim && (
          <KickPicker key="ko" input={input.current} isNine={false} kind="high" locked title="Kick-off" aimAt={(x, y, k) => engine.current?.aimKickAt(x, y, k) ?? null}
            flick={(dx, dy, k) => engine.current?.aimKickFlick(dx, dy, k) ?? null} onClose={() => {}} />
        )}
        {showControls && hud.catchPrompt && (
          <>
            <div
              className="contest-layer"
              onPointerDown={(e) => (contestStart.current = { y: e.clientY, t: performance.now() })}
              onPointerUp={(e) => {
                const c0 = contestStart.current;
                contestStart.current = null;
                if (c0 && c0.y - e.clientY > 30 && performance.now() - c0.t < 600) input.current.actions.push({ type: 'catch' });
              }}
            >
              <span>SWIPE UP TO GO UP FOR IT</span>
            </div>
            <CatchButton input={input.current} />
          </>
        )}
        {teeRunner && (
          <div className="tee-runner">
            <div className="tee-runner-text">
              <small>Kicking tee</small>
              <b>{teeRunner}</b>
            </div>
            <button className="tee-runner-skip" onClick={() => engine.current?.skipTeeRun()}>
              Skip
            </button>
          </div>
        )}
        {tmo && (
          <div className={`tmo tmo-${tmo}`}>
            <small>TMO REVIEW</small>
            {tmo === 'check' ? 'CHECKING THE GROUNDING…' : tmo === 'try' ? 'TRY!' : tmo === 'notry' ? 'NO TRY' : tmo === 'review' ? `${tmoWhat.toUpperCase()}…` : tmoWhat}
          </div>
        )}
        {!replay &&
          shouts.map((s) => (
            <div key={s.id} className={`shout ${s.mine ? 'mine' : 'theirs'}`} style={{ left: `${(s.x * 100).toFixed(1)}%`, top: `${(s.y * 100).toFixed(1)}%` }}>
              {s.text}
            </div>
          ))}
        {refCall && !replay && (
          <div key={refCall.id} className={`ref-call ref-${refCall.signal}`}>
            <RefSignalIcon signal={refCall.signal} />
            <div>
              <small>REFEREE</small>
              {refCall.text}
            </div>
          </div>
        )}
        {hud.call && !mini && (
          <div className="scrum-choose">
            <div className="scrum-choose-title">{hud.call.title}</div>
            <div className="scrum-choose-row">
              {hud.call.opts.map((o) => (
                <button key={o.id} className="scrum-play call-play" onPointerDown={() => input.current.actions.push({ type: 'call', id: o.id })}>
                  <b>{o.label}</b>
                  {o.sub && <small>{o.sub}</small>}
                </button>
              ))}
            </div>
          </div>
        )}
        {!cfg.drill && hud.wind.mph > 0 && (
          <div className="wind-chip">
            <span style={{ transform: `rotate(${hud.wind.deg}deg)` }}>↑</span>
            {hud.wind.mph} mph
          </div>
        )}
        {hud.scrum && !mini && <ScrumBattle s={hud.scrum} input={input.current} userShort={cfg.user.short} cpuShort={cfg.cpu.short} />}
        {showControls && <Joystick input={input.current} />}
        {showControls && hud.attacking && !hud.ruck && <DodgeLayer input={input.current} />}
        {showControls && <ActionButtons input={input.current} attacking={hud.attacking} ruck={hud.ruck} ruckDef={hud.ruckDef} ruckBall={hud.ruckBall} onKick={(k) => {
              if (k) setKickKind(k);
              setKickMenu(true);
              if (profile.settings.kickControls === 'aim') engine.current?.setAimFreeze(true);
              else engine.current?.setKickHold(true);
            }}
            kickMode={profile.settings.kickControls ?? 'swipe'}
            passMode={profile.settings.passButtons ?? 'two'}
            kickKind={kickKind}
            kickLabel={(profile.settings.kickControls ?? 'swipe') === 'swipe' ? 'tap · swipe' : KICKS.find((k) => k.kind === kickKind)?.label}
            atBase={hud.atBase} canDrop={hud.canDrop} nearDef={hud.nearDef} offload={hud.offload} stepUseful={hud.stepUseful !== false} diveRange={hud.diveRange !== false} />}
        {showControls && !cfg.drill && <div className="mph">{hud.mph}<small>mph</small></div>}
        {mini && <MiniGame key={mini.id} req={mini} difficulty={cfg.difficulty} paused={paused || howTo} onDone={() => setMini(null)} />}
        {pk && engine.current && <PlaceKickUI key={pk.kind + pk.distance} req={pk} engine={engine.current} paused={paused || howTo} onDone={() => {}} />}
      </div>

      {howTo && (
        <div className="sheet">
          <div className="card howto" style={{ textAlign: 'center' }}>
            <h2>Controls</h2>
            <div className="howto-grid" style={{ textAlign: 'left' }}>
              <div>
                <b>Run</b>The stick appears where your left thumb lands. Push it to the edge or hold SPRINT to sprint. STEP (or swipe up on the right) sidesteps; HAND-OFF lights up when a defender is close.
              </div>
              <div>
                <b>Pass</b>
                {profile.settings.passButtons === 'one'
                  ? 'PASS goes to the side you push the stick, or the best runner. '
                  : '◀ PASS and PASS ▶ pass that way. '}
                Hold for a long pass; swipe left/right on the right half for a quick one. The ! marks who is calling for it. In a tackle, PASS becomes OFFLOAD.
              </div>
              <div>
                <b>Kick</b>
                {profile.settings.kickControls === 'aim'
                  ? 'KICK pauses play: pick the kick, touch where it should land, hold to fill the power bar into the green, let go. '
                  : 'Tap KICK and the game goes into slow motion, then swipe anywhere like a conversion: the direction aims it, a little swipe grubbers it along the ground, a big swipe kicks it long. '}
                DROP GOAL appears in range.
              </div>
              <div>
                <b>Rucks</b>Your 9 waits at the base: spin PASS left or right, BOX KICK, PICK &amp; GO or SNIPE. ADD PLAYER for quicker ball. Defending: CONTEST (tap fast) or FAN OUT.
              </div>
              <div>
                <b>Defending</b>Hold TACKLE to chase the carrier and tackle him, DIVE for extra reach, SWITCH to change player. Swipe up (or CATCH) to contest high balls; CHARGE their conversions once the kicker runs in.
              </div>
              <div>
                <b>Set pieces</b>Scrum: swipe UP on SET, then keep swiping UP to push and call the play. Lineout: pick Front / Middle / Back, tap in the green, then PASS, RUN or MAUL. Maul: swipe UP each time the arrow fills; COLLAPSE when defending.
              </div>
              <div>
                <b>Kicks at goal</b>Swipe from the ball to the posts: speed is power, curve it to beat the wind. On conversions you can move the ball back for a better angle.
              </div>
            </div>
            <button
              className="btn primary"
              style={{ minWidth: 180 }}
              onClick={() => {
                try {
                  localStorage.setItem('tl-howto', '1');
                } catch {
                  /* private mode */
                }
                setHowTo(false);
                engine.current?.setPaused(false);
                engine.current?.beginIntro();
              }}
            >
              Play
            </button>
          </div>
        </div>
      )}

      {tut && !outcome && !paused && (
        <TutorialOverlay
          s={tut}
          onSkipStep={() => engine.current?.tutorial?.skip()}
          onSkipAll={() => {
            finished.current = true;
            engine.current?.setPaused(true);
            setOutcome(finishTutorial(null));
          }}
          onMiniMatch={() => onTutorialMatch?.()}
        />
      )}
      {tip && !outcome && !paused && <MatchTip id={tip} onClose={() => setTip(null)} />}

      {plays && (
        <div className="sheet" onClick={() => setPlays(false)}>
          <div className="card" onClick={(e) => e.stopPropagation()}>
            <h2>Set Plays</h2>
            <div className="setplay-grid">
              {[...SET_PLAYS, ...(cfg.customPlays ?? []).map((cp) => ({ id: `custom:${cp.id}` as SetPlayId, name: cp.name, desc: cp.steps.map((x) => `${x.num} ${x.line}`).join(' → ') }))].map((sp) => (
                <button
                  key={sp.id}
                  onClick={() => {
                    input.current.actions.push({ type: 'setplay', id: sp.id });
                    setPlays(false);
                  }}
                >
                  <PlayDiagram d={sp.id.startsWith('custom:') ? customDiagram((cfg.customPlays ?? []).find((c) => 'custom:' + c.id === sp.id)!) : BUILTIN_DIAGRAMS[sp.id]} w={150} />
                  <b>{(profile.settings.favPlays ?? []).includes(sp.id) ? '★ ' : ''}{sp.name}</b>
                  <small>{sp.desc}</small>
                </button>
              ))}
            </div>
            <button
              className="btn cyan"
              style={{ marginTop: 10 }}
              onClick={(e) => {
                e.stopPropagation();
                setPlays(false);
                setDesigning(true);
                engine.current?.setPaused(true);
              }}
            >
              + Design a play on the pitch
            </button>
          </div>
        </div>
      )}

      {designing && (
        <div className="sheet" onClick={(e) => e.stopPropagation()}>
          <div className="card" style={{ minWidth: 320, maxHeight: '88vh', overflowY: 'auto' }}>
          <h3>My set plays</h3>
          <CustomPlaysEditor
            plays={profile.settings.customPlays ?? []}
            onChange={(pl) => {
              update((p) => (p.settings.customPlays = pl));
              cfg.customPlays = pl;
              engine.current?.setCustomPlays(pl);
            }}
          />
          </div>
          <button className="btn primary design-done" onClick={() => (setDesigning(false), engine.current?.setPaused(false))}>
            Done
          </button>
        </div>
      )}
      {penalty && (
        <div className="sheet">
          <div className="card" style={{ textAlign: 'center' }}>
            <h2>Penalty to {cfg.user.name}</h2>
            <p className="muted">Choose your option</p>
            <div className="row" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
              <button className="btn primary" disabled={!penalty.canKick} onClick={() => (penalty.resolve('goal'), setPenalty(null))}>
                Kick at goal
              </button>
              <button className="btn cyan" onClick={() => (penalty.resolve('touch'), setPenalty(null))}>
                Kick to touch
              </button>
              <button className="btn" onClick={() => (penalty.resolve('tap'), setPenalty(null))}>
                Tap &amp; go
              </button>
              <button className="btn ghost" onClick={() => (penalty.resolve('scrum'), setPenalty(null))}>
                Scrum
              </button>
            </div>
          </div>
        </div>
      )}

      {halftime && (
        <div className="sheet">
          <div className="card" style={{ textAlign: 'center' }}>
            <h2>Half Time</h2>
            <div className="result-score">
              {cfg.user.short} {hud.userScore} – {hud.cpuScore} {cfg.cpu.short}
            </div>
            {engine.current && <StatsTable st={engine.current.matchStats()} user={cfg.user.short} cpu={cfg.cpu.short} sp={sp} />}
            <button
              className="btn primary"
              disabled={live?.role === 'guest'}
              onClick={() => {
                setHalftime(false);
                engine.current?.continueSecondHalf();
              }}
            >
              {live?.role === 'guest' ? 'Waiting for the host…' : 'Second half'}
            </button>
          </div>
        </div>
      )}

      {paused && !outcome && (
        <div className="sheet">
          <div className="card" style={{ textAlign: 'center', maxHeight: '88vh', overflowY: 'auto' }}>
            <h2>Paused</h2>
            <div className="tabs" style={{ justifyContent: 'center', marginBottom: 10 }}>
              {(['menu', 'tactics', 'subs'] as const).map((t) => (
                <button key={t} className={`tab ${pauseTab === t ? 'on' : ''}`} onClick={() => setPauseTab(t)}>
                  {t === 'menu' ? 'Match' : t === 'tactics' ? 'Tactics' : 'Subs'}
                </button>
              ))}
            </div>
            {pauseTab === 'tactics' && (
              <div style={{ textAlign: 'left', marginBottom: 12 }}>
                <TacticsPanel
                  value={profile.settings.tactics}
                  onChange={(t) => {
                    update((p) => (p.settings.tactics = t));
                    engine.current?.setTactics(t);
                  }}
                />
              </div>
            )}
            {pauseTab === 'subs' && engine.current && <SubsPanel engine={engine.current} />}
            {pauseTab === 'menu' && <>
            <p className="muted">Camera</p>
            <div className="seg" style={{ marginBottom: 12 }}>
              {(['broadcast', 'sideline', 'close'] as CameraMode[]).map((m) => (
                <button
                  key={m}
                  className={profile.settings.camera === m ? 'on' : ''}
                  onClick={() => {
                    update((p) => (p.settings.camera = m));
                    engine.current?.setCamera(m);
                  }}
                >
                  {m === 'broadcast' ? 'Broadcast' : m === 'close' ? 'Behind' : 'Side-on'}
                </button>
              ))}
            </div>
            </>}
            <div className="row" style={{ justifyContent: 'center' }}>
              <button className="btn primary" onClick={() => pause(false)}>
                Resume
              </button>
              {!cfg.drill && (
                <button
                  className="btn cyan"
                  onClick={() => {
                    audio.click();
                    pause(false);
                    engine.current?.simulateRest();
                  }}
                >
                  Simulate result
                </button>
              )}
              {engine.current?.lastTryClip && clipsSupported() && (
                <button
                  className="btn cyan"
                  onClick={() => {
                    pause(false);
                    setClipBtn(true);
                    setClipState('idle');
                  }}
                >
                  Clip last try
                </button>
              )}
              <button
                className="btn"
                onClick={() => {
                  setPaused(false); // close the pause sheet; the engine stays paused until "Play"
                  setHowTo(true);
                }}
              >
                Controls
              </button>
              <button
                className="btn danger"
                onClick={() => {
                  audio.click();
                  onExit();
                }}
              >
                Quit {cfg.drill ? 'drill' : 'match'}
              </button>
            </div>
            {!cfg.drill && <p className="muted" style={{ fontSize: 12 }}>Quitting forfeits the match — no result is recorded.</p>}
          </div>
        </div>
      )}

      {outcome && (
        <div className="sheet fulltime">
          <div className="card" style={{ textAlign: 'center' }}>
            <h2>{outcome.title}</h2>
            {!cfg.drill && (
              <div className="result-score">
                {cfg.user.short} {hud.userScore} – {hud.cpuScore} {cfg.cpu.short}
              </div>
            )}
            {fullStats && !cfg.drill && <StatsTable st={fullStats} user={cfg.user.short} cpu={cfg.cpu.short} potm sp={sp} />}
            {outcome.lines.map((l, i) => (
              <div key={i} className="muted">
                {l}
              </div>
            ))}
            {goalsMet && (
              <div className="match-goals end">
                <small>Match goals</small>
                {goals.map((g, i) => (
                  <div key={g.id} className={goalsMet[i] ? 'met' : 'missed'}>
                    {goalsMet[i] ? '✓' : '✗'} {g.text} {goalsMet[i] && <span className="coins"><i className="coin-dot" />+{goalCoins(g, cfg)}</span>}
                  </div>
                ))}
              </div>
            )}
            {outcome.coins > 0 && (
              <p>
                <span className="coins">
                  <i className="coin-dot" />+{outcome.coins}
                </span>
              </p>
            )}
            {outcome.extra}
            {outcome.actions?.map((a) => (
              <button key={a.label} className={`btn ${a.primary ? 'cyan' : 'ghost'}`} style={{ marginRight: 8 }} onClick={() => (audio.click(), a.run())}>
                {a.label}
              </button>
            ))}
            <button
              className="btn primary"
              onClick={() => {
                audio.click();
                onExit();
              }}
            >
              Continue
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const Ovr = ({ v }: { v: number }) => <em className={`sub-ovr ${v >= 85 ? 'gold' : v >= 70 ? 'silver' : v < 45 ? 'poor' : 'bronze'}`}>{v}</em>;
const RatingLine = ({ r }: { r: import('../data/players').Ratings }) => (
  <small className="sub-stats">
    {RATING_KEYS.map((k) => (
      <i key={k} className={r[k] >= 85 ? 'hi' : r[k] < 45 ? 'lo' : ''}>
        {RATING_LABEL[k]} {Math.round(r[k])}
      </i>
    ))}
  </small>
);

/** Pick a tired player, then a replacement from the bench. Every player shows OVR and ratings. */
function SubsPanel({ engine }: { engine: MatchEngine }) {
  const [sel, setSel] = useState<number | null>(null);
  const [, force] = useState(0);
  const sq = engine.squad();
  return (
    <div style={{ textAlign: 'left', marginBottom: 12 }}>
      <div className="muted italic" style={{ fontSize: 12, marginBottom: 6 }}>{sel ? `Replace #${sel} with…` : 'Tap a player to take off'}</div>
      {sel === null ? (
        <div className="subs-grid">
          {sq.field.map((f) => (
            <button key={f.num} className="sub-row" disabled={f.off} onClick={() => setSel(f.num)}>
              <b>{f.num}</b>
              <span>
                {f.name}
                <RatingLine r={f.r} />
              </span>
              <Ovr v={f.ovr} />
              <i className="stam" style={{ width: `${Math.round(f.stamina * 100)}%`, background: f.stamina < 0.4 ? '#ff3d5e' : f.stamina < 0.7 ? '#ffb020' : '#7dff3a' }} />
            </button>
          ))}
        </div>
      ) : (
        <div className="subs-grid">
          {sq.bench.length === 0 && <div className="muted">No replacements left.</div>}
          {sq.bench.map((b) => (
            <button
              key={b.idx}
              className="sub-row"
              onClick={() => {
                engine.substitute(sel, b.idx);
                setSel(null);
                force((x) => x + 1);
              }}
            >
              <b>{posInfo(b.pos)?.short ?? b.pos}</b>
              <span>
                {b.name}
                <RatingLine r={b.r} />
              </span>
              <Ovr v={b.ovr} />
            </button>
          ))}
          <button className="btn ghost" onClick={() => setSel(null)}>
            Back
          </button>
        </div>
      )}
    </div>
  );
}

function StatsTable({ st, user, cpu, potm = false, sp = null }: { st: import('../game/types').MatchStats; user: string; cpu: string; potm?: boolean; sp?: MatchSponsors | null }) {
  const rows: [string, [number, number], string?][] = [
    ['Possession', st.possession, '%'],
    ['Territory', st.territory, '%'],
    ['Tackles made', st.tackles],
    ['Tackles missed', st.missed],
    ['Metres gained', st.metres],
    ['Line breaks', st.lineBreaks],
    ['Turnovers won', st.turnovers],
    ['Penalties conceded', st.penalties],
  ];
  return (
    <div className="stats-table">
      {sp && (
        <div className="stats-powered">
          Powered by <BrandLogo sponsor={sp.stats} height={12} />
        </div>
      )}
      <div className="stats-head">
        <b>{user}</b>
        <span />
        <b>{cpu}</b>
      </div>
      {rows.map(([label, [a, b], unit], i) => {
        const t = a + b || 1;
        return (
          <div key={label} className="stats-row" style={{ '--i': i } as React.CSSProperties}>
            <b>{a}{unit}</b>
            <div>
              <small>{label}</small>
              <div className="stats-bar">
                <i style={{ width: `${(a / t) * 100}%` }} />
              </div>
            </div>
            <b>{b}{unit}</b>
          </div>
        );
      })}
      {potm && st.potm && (
        <div className="potm">
          <small>PLAYER OF THE MATCH</small>
          {sp && (
            <span className="potm-sponsor">
              presented by <BrandLogo sponsor={sp.potm} height={14} />
            </span>
          )}
          <b>{st.potm.name}</b> <span>({st.potm.team})</span>
          {st.potm.line && <div className="muted">{st.potm.line}</div>}
        </div>
      )}
    </div>
  );
}

/** Update Day: active power-ups, ON FIRE, the Chaos modifier, golden try */
function FunHud({ f }: { f: NonNullable<HudState['fun']> }) {
  const m = modifierInfo(f.mod as Modifier | undefined);
  return (
    <div className="fun-hud">
      {m && (
        <span className="fun-chip mod">
          {m.icon} {m.name}
        </span>
      )}
      {f.golden && <span className="fun-chip gold">🏆 GOLDEN TRY</span>}
      {f.fire && <span className="fun-chip fire">🔥 ON FIRE</span>}
      {f.oppFire && <span className="fun-chip opp">🔥 THEY'RE ON FIRE</span>}
      {f.powers.map((p) => (
        <span key={p} className="fun-chip pw">
          {p}
        </span>
      ))}
    </div>
  );
}

/** Chaos: a slot-machine reveal of this match's modifier before kick-off. */
function ChaosSlot({ mod, onDone }: { mod: string; onDone: () => void }) {
  const [i, setI] = useState(0);
  const [stopped, setStopped] = useState(false);
  useEffect(() => {
    let n = 0;
    const iv = setInterval(() => {
      n++;
      setI((x) => x + 1);
      audio.click();
      if (n > 16) {
        clearInterval(iv);
        setStopped(true);
        audio.slam(0);
        setTimeout(onDone, 1500);
      }
    }, 90);
    return () => clearInterval(iv);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const m = stopped ? modifierInfo(mod as Modifier)! : MODIFIERS[i % MODIFIERS.length];
  return (
    <div className="chaos-slot" onPointerDown={() => stopped && onDone()}>
      <small>CHAOS MODIFIER</small>
      <div className={`chaos-reel ${stopped ? 'stop' : ''}`}>
        <span className="chaos-icon">{m.icon}</span>
        <b>{m.name}</b>
      </div>
      {stopped && <p>{m.desc}</p>}
    </div>
  );
}
