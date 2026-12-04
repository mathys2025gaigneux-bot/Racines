// Point d'entrée : démarrage, routeur par hash, barre d'onglets, service worker.
import { h, icon, clear, toast } from '../ui/dom.js';
import { reload, state, restoreRunOnBoot } from './state.js';
import { requestPersistence } from './database.js';
import { setRefresh } from '../ui/nav.js';
import { renderHome } from '../ui/home.js';
import { renderChapters, renderChapterDetail } from '../ui/chapters.js';
import { renderStats } from '../ui/stats.js';
import { renderLibrary } from '../ui/library.js';
import { renderKnowhow } from '../ui/knowhow.js';
import { renderRework } from '../ui/rework.js';
import { renderSettings } from '../ui/settings.js';
import { openRunUI, onPopState } from '../ui/runner.js';
import { initPWA, registerSW, applyUpdate } from '../ui/pwa.js';

const TABS = [
  { id: 'home', label: 'Accueil', icon: 'home' },
  { id: 'chapters', label: 'Chapitres', icon: 'tree' },
  { id: 'stats', label: 'Stats', icon: 'chart' },
  { id: 'library', label: 'Bibliothèque', icon: 'book' },
  { id: 'knowhow', label: 'Savoir-faire', icon: 'scroll' },
];
const TAB_OF = { home: 'home', rework: 'home', settings: null, chapters: 'chapters', chapter: 'chapters', stats: 'stats', library: 'library', knowhow: 'knowhow' };

const $view = () => document.getElementById('view');
let lastRouteKey = '';
let renderSeq = 0;

function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs] = raw.split('?');
  const parts = path.split('/').filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch { return p; } });
  return { name: parts[0] || 'home', arg: parts.slice(1).join('/'), query: Object.fromEntries(new URLSearchParams(qs || '')) };
}

function drawChrome(route) {
  const top = document.getElementById('topbar');
  clear(top);
  top.append(
    h('a', { class: 'brand', href: '#/home', 'aria-label': 'RACINES — accueil' }, h('img', { src: 'assets/icons/favicon.svg', alt: '', width: '28', height: '28' }), h('span', null, 'RACINES')),
    h('span', { class: 'offline-pill', id: 'offline-pill', hidden: navigator.onLine !== false }, 'Hors-ligne'),
    h('a', { class: 'icon-btn', href: '#/settings', id: 'open-settings', 'aria-label': 'Réglages' }, icon('settings')));
  const bar = document.getElementById('tabbar');
  clear(bar);
  const active = TAB_OF[route.name] ?? null;
  for (const t of TABS) bar.append(h('a', { class: `tab ${t.id === active ? 'on' : ''}`, href: `#/${t.id}`, 'aria-current': t.id === active ? 'page' : null, dataset: { tab: t.id } }, h('span', { class: 'tab-ic' }, icon(t.icon, 23)), h('span', { class: 'tab-lb' }, t.label)));
}

export async function render({ keepScroll = false } = {}) {
  const seq = ++renderSeq;
  const route = parseRoute();
  const key = `${route.name}/${route.arg}`;
  const view = $view();
  const scroll = keepScroll && key === lastRouteKey ? view.scrollTop : 0;
  drawChrome(route);
  const frag = h('div', { class: `page page-${route.name}` });
  try {
    switch (route.name) {
      case 'home': await renderHome(frag); break;
      case 'chapters': renderChapters(frag); break;
      case 'chapter': renderChapterDetail(frag, route.arg); break;
      case 'stats': renderStats(frag); break;
      case 'library': renderLibrary(frag, route.query); break;
      case 'knowhow': renderKnowhow(frag); break;
      case 'rework': renderRework(frag); break;
      case 'settings': renderSettings(frag); break;
      default: location.replace('#/home'); return;
    }
  } catch (e) {
    console.error(e);
    frag.append(h('div', { class: 'empty card' }, h('h2', null, 'Un problème est survenu'), h('p', { class: 'muted' }, e.message || String(e)), h('a', { class: 'btn btn-primary', href: '#/home' }, 'Retour à l’accueil')));
  }
  if (seq !== renderSeq) return;
  view.replaceChildren(frag);
  view.scrollTop = scroll;
  lastRouteKey = key;
  document.title = 'RACINES';
}

function boot() {
  setRefresh(() => render({ keepScroll: true }));
  window.addEventListener('hashchange', () => render());
  window.addEventListener('popstate', () => { onPopState(); });
  window.addEventListener('online', () => { document.getElementById('offline-pill')?.setAttribute('hidden', ''); });
  window.addEventListener('offline', () => { document.getElementById('offline-pill')?.removeAttribute('hidden'); toast('Hors-ligne : vos révisions fonctionnent normalement.'); });
  window.addEventListener('unhandledrejection', (e) => { console.error(e.reason); toast('Une erreur est survenue. Vos données ne sont pas perdues.'); });
}

async function start() {
  boot();
  initPWA();
  try {
    await reload();
    await restoreRunOnBoot();
  } catch (e) {
    console.error(e);
    $view().replaceChildren(h('div', { class: 'empty card' }, h('h2', null, 'Stockage indisponible'), h('p', { class: 'muted' }, 'RACINES a besoin d’IndexedDB (désactivé en navigation privée). ' + (e.message || ''))));
    return;
  }
  await render();
  requestPersistence();
  // Un exercice resté ouvert (appli fermée en cours de route) est repris tel quel.
  if (state.run && Date.now() - (state.run.savedAt || 0) < 12 * 3600 * 1000) openRunUI();
  registerSW({ onUpdate: () => toast('Une nouvelle version est disponible.', { action: applyUpdate, label: 'Mettre à jour', duration: 0 }) });
  window.__racinesReady = true;
}

start();
