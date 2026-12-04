// Installation PWA (Android : invite native ; iOS : aide manuelle) et mises à jour du service worker.
let deferred = null;
const listeners = new Set();
const notify = () => listeners.forEach((f) => f());

export function initPWA() {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; notify(); });
  window.addEventListener('appinstalled', () => { deferred = null; notify(); });
}
export const onPWAChange = (f) => { listeners.add(f); return () => listeners.delete(f); };
export const canInstall = () => !!deferred;
export const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
export async function promptInstall() {
  if (!deferred) return 'unavailable';
  deferred.prompt();
  const { outcome } = await deferred.userChoice;
  deferred = null; notify();
  return outcome;
}

/* ---- Service worker ---- */
let waiting = null;
export async function registerSW({ onUpdate } = {}) {
  if (!('serviceWorker' in navigator)) return null;
  try {
    const reg = await navigator.serviceWorker.register('service-worker.js');
    const check = (w) => { if (w && navigator.serviceWorker.controller) { waiting = w; onUpdate?.(w); } };
    if (reg.waiting) check(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed') check(w); });
    });
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloading) return; reloading = true; location.reload(); });
    return reg;
  } catch (e) { console.warn('Service worker indisponible', e); return null; }
}
export const applyUpdate = () => waiting?.postMessage('SKIP_WAITING');
export const updateWaiting = () => !!waiting;
