import { useEffect, useState } from 'react';
import { DeviceGate } from './ui/DeviceGate';
import { MainMenu } from './screens/MainMenu';
import { QuickMatch } from './screens/QuickMatch';
import { Championship } from './screens/Championship';
import { WorldCup } from './screens/WorldCup';
import { Challenges } from './screens/Challenges';
import { KickChallenge } from './screens/KickChallenge';
import { ControlsEditor } from './screens/ControlsEditor';
import { Training } from './screens/Training';
import { UTRoot } from './ut/UTRoot';
import { SetPlays } from './screens/SetPlays';
import { Rumble } from './screens/Rumble';
import { Locker } from './screens/Locker';
import { ChristmasHub } from './screens/ChristmasHub';
import { OnlineHub } from './online/Hub';
import { OnlineOverlay } from './online/Overlay';
import { installOnlineHooks } from './online/hooks';
import { setActivity } from './online/api';
import { DebugOverlay } from './ui/DebugOverlay';
import { UnlockToasts } from './ui/UpdateDay';
const DEBUG = (import.meta.env.DEV && new URLSearchParams(location.search).has('debug')) || (() => {
  try {
    return localStorage.getItem('tl-dev-overlay') === '1';
  } catch {
    return false;
  }
})();
installOnlineHooks();
import './online/online.css';
import { Settings } from './screens/Settings';
import { SquadViewer } from './screens/SquadViewer';
import { Stadiums } from './screens/Stadiums';
import { Competition } from './screens/Competition';
import type { CompKind } from './state/comps';
import { loadPlayerAsset } from './game/view/assets';
import { MatchScreen, type MatchOutcome } from './screens/MatchScreen';
import type { EngineResult, MatchConfig } from './game/types';
import { applySettings, getProfile, restoreFromIdb, runDailyCheck } from './state/store';
import { buildMatch, nationTeam, tutorialConfig, tutorialMatchConfig } from './state/teams';
import { finishTutorial } from './state/outcomes';
import { unlockAudio } from './util/audio';

export type Route =
  | { name: 'menu' }
  | { name: 'quick' }
  | { name: 'championship' }
  | { name: 'worldcup' }
  | { name: 'squad'; tab?: string }
  | { name: 'training' }
  | { name: 'tutorial' }
  | { name: 'setplays' }
  | { name: 'rumble' }
  | { name: 'locker' }
  | { name: 'xmas' }
  | { name: 'online'; tab?: import('./online/Hub').OnlineTab; challenge?: string }
  | { name: 'ut'; page?: string }
  | { name: 'challenges' }
  | { name: 'kicking' }
  | { name: 'controls' }
  | { name: 'settings' }
  | { name: 'viewer' }
  | { name: 'stadiums'; start?: string; back: Route }
  | { name: 'comp'; kind: CompKind }
  | {
      name: 'match';
      cfg: MatchConfig;
      back: Route;
      onFinish?: (r: EngineResult) => MatchOutcome;
      onDrillDone?: (score: number, total: number) => MatchOutcome;
      live?: import('./online/live/session').LiveMatch;
    };

export type Go = (r: Route) => void;

/** Dev builds: ?devmatch=ENG starts a match at that team's ground straight away (stadium checks). */
function devRoute(): Route {
  const q0 = new URLSearchParams(location.search);
  const id = import.meta.env.DEV ? q0.get('devmatch') : null;
  if (!id) {
    // a shared challenge link opens straight into the challenge
    const ch = q0.get('challenge');
    if (ch && /^[0-9a-f-]{36}$/i.test(ch)) return { name: 'online', tab: 'challenges', challenge: ch };
    // the tutorial is offered on the menu after the launch intro (never forced)
    if (import.meta.env.DEV && q0.has('tutorial')) return { name: 'tutorial' };
    // dev: ?screen=kicking etc. opens a screen directly (tests)
    const scr = import.meta.env.DEV ? q0.get('screen') : null;
    if (scr && ['kicking', 'training', 'ut', 'online', 'quick', 'championship', 'worldcup', 'setplays', 'challenges', 'controls', 'settings', 'viewer', 'rumble', 'locker', 'xmas'].includes(scr)) return { name: scr } as Route;
    if (scr === 'stadiums') return { name: 'stadiums', back: { name: 'menu' } };
    if (scr && ['six', 'league', 'prem'].includes(scr)) return { name: 'comp', kind: scr as CompKind };
    return { name: 'menu' };
  }
  const q = new URLSearchParams(location.search);
  const opp = q.get('opp') ?? (id === 'NZL' ? 'ENG' : 'NZL');
  const cfg = buildMatch(nationTeam(id), nationTeam(opp), true, getProfile());
  // difficulty tests (scripts/sim): ?diff=hard&half=5&seed=7
  const diff = q.get('diff');
  if (diff) cfg.difficulty = diff as MatchConfig['difficulty'];
  if (q.get('half')) cfg.halfMinutes = Number(q.get('half')) as MatchConfig['halfMinutes'];
  if (q.get('seed')) cfg.seed = Number(q.get('seed'));
  const tod = q.get('tod');
  if (tod === 'afternoon' || tod === 'golden' || tod === 'night') cfg.timeOfDay = tod;
  if (q.get('wx') === 'rain') cfg.weather = 'rain';
  if (q.get('imp')) cfg.importance = Number(q.get('imp'));
  if (q.get('sponsors') === 'off') cfg.realSponsors = false;
  if (q.has('sevens')) Object.assign(cfg, { sevens: true, halfMinutes: 3 });
  // Update Day test switches
  if (q.has('rumble')) Object.assign(cfg, { rumble: true, halfMinutes: 3, rules: 'arcade' });
  if (q.has('blitz')) Object.assign(cfg, { blitz: true, sevens: true, halfMinutes: 0.75, rules: 'arcade' });
  if (q.get('chaos')) cfg.chaos = q.get('chaos')!;
  if (q.has('bighead')) cfg.bigHead = true;
  if (q.has('snow')) cfg.snow = true;
  if (q.get('cel')) cfg.celebration = q.get('cel')!;
  if (q.get('drill')) cfg.drill = q.get('drill') as MatchConfig['drill'];
  const gfx = q.get('gfx');
  if (gfx === 'low' || gfx === 'medium' || gfx === 'high') cfg.quality = gfx;
  return { name: 'match', cfg, back: { name: 'menu' } };
}

export function App() {
  const [route, setRoute] = useState<Route>(devRoute);

  useEffect(() => {
    applySettings();
    void loadPlayerAsset(); // start downloading the player model straight away
    void restoreFromIdb().then(runDailyCheck);
    // iOS: audio can only start from a user gesture.
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('touchend', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('touchend', unlock);
    };
  }, []);

  // every new match gets a fresh screen (Play again goes straight into the next one)
  const [nonce, setNonce] = useState(0);
  const go: Go = (r) => {
    setNonce((n) => n + 1);
    setRoute(r);
  };
  // friends see what you're doing in their Online lobby
  useEffect(() => {
    const n = route.name;
    setActivity(n === 'match' || n === 'tutorial' ? 'match' : n === 'ut' || n === 'squad' ? 'ut' : n === 'online' ? 'online' : 'menu');
  }, [route.name]);

  let screen: React.ReactNode;
  switch (route.name) {
    case 'menu':
      screen = <MainMenu go={go} />;
      break;
    case 'quick':
      screen = <QuickMatch go={go} />;
      break;
    case 'championship':
      screen = <Championship go={go} />;
      break;
    case 'worldcup':
      screen = <WorldCup go={go} />;
      break;
    case 'squad':
    case 'ut':
      // the old Squad mode grew into Ultimate Team (its cards are migrated on first open)
      screen = <UTRoot key="ut" go={go} page={route.name === 'ut' ? route.page : undefined} />;
      break;
    case 'training':
      screen = <Training go={go} />;
      break;
    case 'rumble':
      screen = <Rumble go={go} />;
      break;
    case 'locker':
      screen = <Locker go={go} />;
      break;
    case 'xmas':
      screen = <ChristmasHub go={go} />;
      break;
    case 'setplays':
      screen = <SetPlays go={go} />;
      break;
    case 'online':
      screen = <OnlineHub key={route.challenge ?? 'hub'} go={go} tab={route.tab} challenge={route.challenge} />;
      break;
    case 'tutorial': {
      const p = getProfile();
      screen = (
        <MatchScreen
          key="tutorial"
          cfg={tutorialConfig(p)}
          onExit={() => go({ name: 'menu' })}
          onTutorialMatch={() => go({ name: 'match', cfg: tutorialMatchConfig(p), back: { name: 'menu' }, onFinish: (r) => finishTutorial(r) })}
        />
      );
      break;
    }
    case 'challenges':
      screen = <Challenges go={go} />;
      break;
    case 'kicking':
      screen = <KickChallenge go={go} />;
      break;
    case 'controls':
      screen = <ControlsEditor go={go} />;
      break;
    case 'settings':
      screen = <Settings go={go} />;
      break;
    case 'stadiums':
      screen = <Stadiums go={go} start={route.start} back={route.back} />;
      break;
    case 'viewer':
      screen = <SquadViewer go={go} />;
      break;
    case 'comp':
      screen = <Competition key={route.kind} go={go} kind={route.kind} />;
      break;
    case 'match':
      screen = <MatchScreen key={nonce} cfg={route.cfg} onFinish={route.onFinish} onDrillDone={route.onDrillDone} live={route.live} onExit={() => go(route.back)} />;
      break;
  }

  return (
    <DeviceGate>
      {screen}
      <OnlineOverlay inMatch={route.name === 'match' || route.name === 'tutorial'} />
      {DEBUG && <DebugOverlay />}
      <UnlockToasts />
    </DeviceGate>
  );
}
