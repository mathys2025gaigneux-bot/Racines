// Statistiques : tuiles, évolution quotidienne et hebdomadaire, calendrier, chapitres qui progressent / reculent, historique.
import { h, icon, btn, clear, openSheet } from './dom.js';
import { state, today, chapterNames, streak, getExercise } from '../js/state.js';
import { overall, dailySeries, weeklySeries, perChapter, calendarGrid, chapterMomentum } from '../js/statistics.js';
import { lineChart, barChart, sparkline, heatmap } from '../js/charts.js';
import { fmtDay, fmtDuration, fmtMinutes } from '../js/util.js';
import { scoreBadge, sectionTitle, emptyState, trendIcon } from './components.js';
import { go } from './nav.js';

const MODE = { daily: 'Session du jour', extra: 'Supplémentaire', series: 'Série', rework: 'À retravailler' };

const tile = (label, value, sub, id) => h('div', { class: 'stat-tile', id }, h('small', null, label), h('b', null, value), sub ? h('small', { class: 'muted' }, sub) : null);
const card = (title, ...kids) => h('section', { class: 'chart-card card-stone' }, h('h3', null, title), ...kids);
const svgBox = (html, cls = '') => { const d = h('div', { class: `svg-box ${cls}` }); d.innerHTML = html; return d; };

export function renderStats(root) {
  const day = today();
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Statistiques')));
  if (!state.attempts.length) {
    root.append(emptyState({ title: 'Pas encore de données', text: 'Terminez un exercice et notez-vous : vos graphiques, votre calendrier et vos chapitres en progression apparaîtront ici.', actions: [btn('Aller à l’accueil', { cls: 'btn-primary', onClick: () => go('#/home') })] }));
    return;
  }
  const o = overall(state.attempts, day);
  const st = streak();
  const goal = state.sessions[day]?.goal ?? state.settings.goal;
  root.append(h('div', { class: 'tiles', id: 'stat-tiles' },
    tile('Aujourd’hui', `${o.todayCount}`, `objectif ${goal}`, 'st-today'),
    tile('Total', `${o.total}`, 'exercices réalisés', 'st-total'),
    tile('Note moyenne', o.avg.toFixed(2), 'sur 5', 'st-avg'),
    tile('Série', `${st.current} j`, `record ${st.longest} j`, 'st-streak'),
    tile('Temps moyen', fmtMinutes(o.avgSeconds), 'par exercice', 'st-time')));

  // Évolution quotidienne
  let span = 30;
  const dailyBox = h('div');
  const spanSeg = h('div', { class: 'seg small', role: 'group', 'aria-label': 'Période' });
  const drawDaily = () => {
    clear(dailyBox); clear(spanSeg);
    for (const n of [14, 30, 90]) spanSeg.append(h('button', { class: span === n ? 'on' : '', type: 'button', onClick: () => { span = n; drawDaily(); } }, `${n} j`));
    const ser = dailySeries(state.attempts, day, span);
    dailyBox.append(svgBox(lineChart(ser.map((d) => ({ label: fmtDay(d.day), value: d.avg, title: `${fmtDay(d.day, true)} : ${d.count ? d.avg.toFixed(1) + '/5 (' + d.count + ' exo)' : 'aucun exercice'}` })), { labelEvery: span <= 14 ? 3 : span <= 30 ? 6 : 15 })),
      svgBox(barChart(ser.map((d) => ({ label: fmtDay(d.day), value: d.count, title: `${fmtDay(d.day, true)} : ${d.count} exercice(s)` })), { labelEvery: span <= 14 ? 3 : span <= 30 ? 6 : 15 }), 'bars'));
  };
  root.append(card('Évolution quotidienne', spanSeg, h('p', { class: 'muted small' }, 'Note moyenne du jour (haut) et nombre d’exercices (bas).'), dailyBox));
  drawDaily();

  // Hebdomadaire
  const wk = weeklySeries(state.attempts, day, 12);
  root.append(card('Évolution hebdomadaire',
    h('p', { class: 'muted small' }, 'Moyenne et volume par semaine, sur 12 semaines.'),
    svgBox(lineChart(wk.map((w) => ({ label: fmtDay(w.start), value: w.avg, title: `Semaine du ${fmtDay(w.start)} : ${w.avg == null ? 'aucun exercice' : w.avg.toFixed(1) + '/5'} (${w.count} exo)` })), { labelEvery: 3 })),
    svgBox(barChart(wk.map((w) => ({ label: fmtDay(w.start), value: w.count, title: `Semaine du ${fmtDay(w.start)} : ${w.count} exercice(s)` })), { labelEvery: 3 }), 'bars')));

  // Calendrier
  const cols = calendarGrid(state.attempts, state.sessions, state.settings.goal, day, 16);
  const detail = h('div', { class: 'cal-detail muted small', id: 'cal-detail' }, 'Touchez un jour pour voir son détail.');
  const cal = svgBox(heatmap(cols), 'heat');
  cal.addEventListener('click', (e) => {
    const c = e.target.closest?.('[data-day]'); if (!c) return;
    const d = c.dataset.day; const xs = state.attempts.filter((a) => a.day === d);
    clear(detail);
    detail.append(h('b', null, fmtDay(d, true)), xs.length ? h('span', null, ` — ${xs.length} exercice(s), moyenne ${(xs.reduce((s, a) => s + a.score, 0) / xs.length).toFixed(1)}/5`) : ' — aucun exercice');
  });
  root.append(card('Calendrier de progression', cal, h('div', { class: 'legend' }, h('span', null, h('i', { class: 'lg hm0' }), 'Aucun'), h('span', null, h('i', { class: 'lg hm1' }), 'Partiel'), h('span', null, h('i', { class: 'lg hm2' }), 'Objectif atteint'), h('span', null, h('i', { class: 'lg hm3' }), 'Dépassé')), detail));

  // Chapitres
  const rows = perChapter(state.attempts, chapterNames(), day, 8);
  const withMom = rows.map((r) => ({ ...r, mom: chapterMomentum(state.attempts, r.chapter, day) })).filter((r) => r.mom != null);
  const up = withMom.filter((r) => r.mom > 0.3).sort((a, b) => b.mom - a.mom).slice(0, 3);
  const down = withMom.filter((r) => r.mom < -0.3).sort((a, b) => a.mom - b.mom).slice(0, 3);
  root.append(card('Progression et régression',
    h('p', { class: 'muted small' }, 'Moyenne des 14 derniers jours comparée aux 14 précédents.'),
    h('div', { class: 'mom-grid', id: 'momentum' },
      h('div', null, h('h4', { class: 'ok' }, icon('up', 16), 'Progressent'), up.length ? up.map((r) => h('div', { class: 'mom-row' }, h('span', null, r.chapter), h('b', { class: 'ok' }, `+${r.mom.toFixed(1)}`))) : h('p', { class: 'muted small' }, 'Pas encore assez de recul.')),
      h('div', null, h('h4', { class: 'warn' }, icon('down', 16), 'Reculent'), down.length ? down.map((r) => h('div', { class: 'mom-row' }, h('span', null, r.chapter), h('b', { class: 'warn' }, r.mom.toFixed(1)))) : h('p', { class: 'muted small' }, 'Aucun recul détecté.')))));

  const table = h('div', { class: 'ch-table', id: 'chapter-table', role: 'table', 'aria-label': 'Statistiques par chapitre' },
    h('div', { class: 'ch-row head', role: 'row' }, h('span', null, 'Chapitre'), h('span', null, 'Réalisés'), h('span', null, 'Moyenne'), h('span', null, 'Maîtrise'), h('span', null, '8 sem.')));
  for (const r of [...rows].sort((a, b) => b.count - a.count || a.chapter.localeCompare(b.chapter, 'fr'))) {
    const row = h('div', { class: 'ch-row', role: 'row', tabindex: '0', onClick: () => go(`#/chapter/${encodeURIComponent(r.chapter)}`) },
      h('span', { class: 'ch-name' }, r.chapter), h('span', null, String(r.count)), h('span', null, r.count ? r.avg.toFixed(1) : '—'), h('span', null, r.count ? `${Math.round(r.mastery * 100)}%` : '—'), h('span', { class: 'ch-spark' }));
    row.querySelector('.ch-spark').innerHTML = sparkline(r.weekly.map((w) => w.avg));
    table.append(row);
  }
  const sortedCount = [...rows].sort((a, b) => b.count - a.count);
  const most = sortedCount.filter((r) => r.count).slice(0, 3);
  const least = [...rows].sort((a, b) => a.count - b.count).slice(0, 3);
  root.append(card('Par chapitre', table,
    h('div', { class: 'mom-grid' },
      h('div', null, h('h4', null, 'Les plus travaillés'), most.map((r) => h('div', { class: 'mom-row' }, h('span', null, r.chapter), h('b', null, String(r.count))))),
      h('div', null, h('h4', null, 'Les moins travaillés'), least.map((r) => h('div', { class: 'mom-row' }, h('span', null, r.chapter), h('b', null, String(r.count))))))));

  // Historique
  const hist = h('div', { class: 'hist-list', id: 'history' });
  let shown = 15;
  const drawHist = () => {
    clear(hist);
    const list = [...state.attempts].reverse();
    for (const a of list.slice(0, shown)) {
      const e = getExercise(a.exerciseId);
      hist.append(h('div', { class: 'hist-row' }, scoreBadge(a.score), h('div', { class: 'hist-main' }, h('b', null, a.chapter), h('small', { class: 'muted' }, `Exercice ${e?.number ?? '—'} · ${MODE[a.mode] || a.mode}`)), h('div', { class: 'hist-side' }, h('span', null, fmtDay(a.day)), h('small', { class: 'muted' }, fmtDuration(a.seconds)))));
    }
    if (list.length > shown) hist.append(btn(`Afficher plus (${list.length - shown})`, { cls: 'btn-ghost btn-sm', onClick: () => { shown += 30; drawHist(); } }));
  };
  drawHist();
  root.append(sectionTitle('Historique'), hist);
}
