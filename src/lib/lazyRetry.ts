import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

const RELOAD_GUARD_KEY = 'dm-chunk-reload-at';
const RELOAD_COOLDOWN_MS = 15000;

/** Checks whether an error/rejection was caused by a stale/MIME-mismatched module script load. */
export function isModuleScriptLoadError(reason: unknown): boolean {
  const message =
    reason instanceof Error
      ? reason.message
      : typeof reason === 'string'
      ? reason
      : typeof reason === 'object' && reason !== null && 'message' in reason
      ? String((reason as { message: unknown }).message)
      : '';

  const lower = message.toLowerCase();
  return (
    lower.includes('failed to fetch dynamically imported module') ||
    lower.includes('importing a module script failed') ||
    lower.includes('expected a javascript-or-wasm module script') ||
    lower.includes('mime type of "text/html"') ||
    lower.includes('error loading dynamically imported module') ||
    lower.includes('unable to preload css')
  );
}

/** Updates stale Service Workers and performs a single cooldown-guarded reload cleanly. */
export function recoverFromModuleScriptError(): boolean {
  try {
    const lastAttempt = Number(window.sessionStorage.getItem(RELOAD_GUARD_KEY) || '0');
    if (lastAttempt && Date.now() - lastAttempt < RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
  } catch {
    // Proceed cleanly even if sessionStorage is restricted
  }

  const doReload = () => window.location.reload();

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) =>
        Promise.all(
          registrations.map((reg) =>
            import.meta.env.DEV ? reg.unregister() : reg.update().catch(() => {})
          )
        )
      )
      .catch(() => {})
      .finally(doReload);
  } else {
    doReload();
  }

  return true;
}

/**
 * Wraps React.lazy dynamic imports to automatically recover once from stale-chunk / text/html
 * MIME errors after a new deployment or SW cache rotation.
 */
export function lazyRetry<T extends ComponentType<any>>(
  componentImport: () => Promise<{ default: T }>
): LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      const component = await componentImport();
      try {
        window.sessionStorage.removeItem(RELOAD_GUARD_KEY);
      } catch {
        // Ignore storage errors
      }
      return component;
    } catch (error) {
      if (isModuleScriptLoadError(error) && recoverFromModuleScriptError()) {
        return new Promise<{ default: T }>(() => {});
      }
      throw error;
    }
  });
}
