import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import {
  isModuleScriptLoadError,
  recoverFromModuleScriptError,
} from './lib/lazyRetry';
import './index.css';

// Unregister any leftover localhost dev-dist SW in development so Vite module scripts never collide
if ('serviceWorker' in navigator) {
  if (import.meta.env.DEV) {
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) =>
        Promise.all(registrations.map((reg) => reg.unregister()))
      )
      .catch(() => {});
  } else {
    registerSW({
      immediate: true,
      onOfflineReady() {
        console.log('DM PWA is ready for offline usage.');
      },
    });
  }
}

// Recover automatically when an old tab/SW hits a stale chunk or HTML MIME response
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  recoverFromModuleScriptError();
});

window.addEventListener('unhandledrejection', (event) => {
  if (isModuleScriptLoadError(event.reason)) {
    event.preventDefault();
    recoverFromModuleScriptError();
  }
});

// Suppress external browser extension / Edge telemetry errors & handle module script errors cleanly
window.addEventListener(
  'error',
  (e) => {
    if (
      e.message &&
      (e.message.includes('reportAllChanges') ||
        e.message.includes("reading 'startTime'"))
    ) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (isModuleScriptLoadError(e.error ?? e.message)) {
      e.preventDefault();
      recoverFromModuleScriptError();
    }
  },
  true
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
