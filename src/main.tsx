import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import '@fontsource/barlow-condensed/800-italic.css';
import '@fontsource/barlow-condensed/900-italic.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource-variable/archivo/wdth.css';
import '@fontsource-variable/manrope';
import '@fontsource-variable/unbounded';
import '@fontsource/saira-condensed/700.css';
import '@fontsource/saira-condensed/800.css';
import '@fontsource/saira-condensed/900.css';
import './styles.css';
import './theme.css';
import './menu.css';
import './screens.css';
import './hud.css';
import './theme-s2.css';
import './ui/logo.css';
import { applyTheme } from './brand';
import { installTapFeedback } from './ui/tap';
import { installTilt } from './ui/tilt';

applyTheme();
installTapFeedback();
installTilt();

if (import.meta.env.DEV && new URLSearchParams(location.search).has('animsheet')) {
  void import('./game/view/animSheet').then((m) => m.runAnimSheet(document.getElementById('root')!));
} else createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// Block iOS pinch-zoom and double-tap zoom gestures in the game.
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());
