// Réglages : objectif quotidien, fournisseur d'IA, sauvegarde / restauration JSON, installation, données.
import { h, icon, btn, openSheet, confirmDialog, toast, download, pickFiles, clear } from './dom.js';
import { state, setGoal, reload, loadDemo, removeDemo, today } from '../js/state.js';
import { db, exportAll, importAll, validateBackup, saveSetting, requestPersistence, STORES } from '../js/database.js';
import { getProvider, errText } from '../js/ai-service.js';
import { sectionTitle } from './components.js';
import { canInstall, promptInstall, isStandalone, isIOS, applyUpdate, updateWaiting } from './pwa.js';
import { go, refresh } from './nav.js';

export const APP_VERSION = '1.0.5';

export async function downloadBackup({ includeSecrets = false, silent = false } = {}) {
  const data = await exportAll({ includeSecrets });
  download(`racines-sauvegarde-${today()}.json`, JSON.stringify(data), 'application/json');
  await saveSetting('lastBackup', new Date().toISOString());
  state.settings.lastBackup = new Date().toISOString();
  if (!silent) toast('Sauvegarde téléchargée. Gardez-la en lieu sûr (Drive, mail…).');
}

const LABELS = { exercises: 'exercices', documents: 'documents', attempts: 'tentatives', chapters: 'chapitres', knowhow: 'savoir-faire', sessions: 'sessions', settings: 'réglages' };

async function restoreFlow() {
  const [file] = await pickFiles({ accept: '.json,application/json' });
  if (!file) return;
  let obj;
  try { obj = JSON.parse(await file.text()); } catch { toast('Ce fichier n’est pas un JSON valide.'); return; }
  const v = validateBackup(obj);
  if (!v.ok) { toast(v.error, { duration: 6000 }); return; }
  const summary = Object.entries(v.counts).filter(([k, n]) => n && k !== 'settings' && k !== 'sessions').map(([k, n]) => `${n} ${LABELS[k]}`).join(' · ') || 'vide';
  const run = async (mode) => {
    try {
      if (mode === 'replace') await downloadBackup({ silent: true });
      await importAll(obj, mode);
      await reload();
      s.close();
      toast(mode === 'replace' ? 'Données restaurées (sauvegarde de sécurité de l’état précédent téléchargée).' : 'Sauvegarde fusionnée avec vos données.', { duration: 6000 });
      go('#/home'); refresh();
    } catch (e) { toast(`Échec de la restauration : ${e.message}`, { duration: 6000 }); }
  };
  const s = openSheet({
    title: 'Restaurer une sauvegarde',
    body: h('div', null,
      h('p', null, h('b', null, file.name)), h('p', { class: 'muted' }, `Contenu : ${summary}.`), obj.exportedAt ? h('p', { class: 'muted small' }, `Créée le ${new Date(obj.exportedAt).toLocaleString('fr-FR')}`) : null,
      h('div', { class: 'choice' }, h('b', null, 'Fusionner (recommandé)'), h('p', { class: 'muted small' }, 'Ajoute le contenu de la sauvegarde à vos données ; rien n’est supprimé.')),
      h('div', { class: 'choice' }, h('b', null, 'Remplacer tout'), h('p', { class: 'muted small' }, 'Vos données actuelles sont remplacées. Une sauvegarde de sécurité de l’état actuel est téléchargée d’abord.'))),
    actions: [btn('Remplacer tout', { cls: 'btn-danger-ghost', id: 'restore-replace', onClick: () => run('replace') }), btn('Fusionner', { cls: 'btn-primary', id: 'restore-merge', onClick: () => run('merge') })],
  });
}

export function renderSettings(root) {
  const st = state.settings;
  root.append(h('div', { class: 'page-head' }, h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Retour', onClick: () => go('#/home') }, icon('back')), h('h1', null, 'Réglages')));

  /* Objectif */
  const goalVal = h('b', { id: 'goal-value', class: 'stepper-val' }, String(st.goal));
  const step = async (d) => { await setGoal(st.goal + d); goalVal.textContent = String(state.settings.goal); };
  root.append(h('section', { class: 'set-card card-stone' }, h('h2', null, 'Objectif quotidien'),
    h('div', { class: 'stepper' }, h('button', { class: 'icon-btn', type: 'button', id: 'goal-minus', 'aria-label': 'Diminuer', onClick: () => step(-1) }, icon('down')), goalVal, h('span', { class: 'muted' }, 'exercices / jour'), h('button', { class: 'icon-btn', type: 'button', id: 'goal-plus', 'aria-label': 'Augmenter', onClick: () => step(1) }, icon('plus'))),
    h('p', { class: 'muted small' }, 'Modifier l’objectif ne réinitialise jamais votre historique ni votre série : les jours passés gardent l’objectif qui était le leur.')));

  /* IA */
  const url = h('input', { class: 'input', id: 'ai-url', type: 'url', placeholder: 'https://openrouter.ai/api/v1', value: st.gatewayUrl || '', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
  const token = h('input', { class: 'input', id: 'ai-token', type: 'password', placeholder: 'Clé API (ou jeton de votre passerelle)', value: st.gatewayToken || '', autocomplete: 'off' });
  const model = h('input', { class: 'input', id: 'ai-model', placeholder: 'Ex. openrouter/free, gpt-4o-mini…', value: st.gatewayModel || '', autocomplete: 'off', autocapitalize: 'off' });
  const input = h('select', { class: 'input', id: 'ai-input' }, [['auto', 'Automatique (texte du PDF si possible, sinon images)'], ['text', 'Texte seulement'], ['images', 'Pages en images (modèle qui lit les images)']].map(([v, l]) => h('option', { value: v, selected: (st.aiInput || 'auto') === v || null }, l)));
  const describe = () => { const p = getProvider(state.settings); return !state.settings.gatewayUrl ? 'Non configurée : les révisions fonctionnent, seule l’analyse de nouveaux documents par IA est indisponible (l’analyse locale reste possible).' : p.direct ? `Mode direct (API compatible OpenAI)${p.ready ? '' : ' — il manque la clé ou le modèle'}.` : 'Mode passerelle RACINES.'; };
  const status = h('p', { class: 'muted small', id: 'ai-status' }, describe());
  const saveAI = async () => { for (const [k, el] of [['gatewayUrl', url], ['gatewayToken', token], ['gatewayModel', model], ['aiInput', input]]) { const v = el.value.trim(); await saveSetting(k, v); state.settings[k] = v; } };
  root.append(h('section', { class: 'set-card card-stone' }, h('h2', null, 'Intelligence artificielle'),
    h('p', { class: 'muted small' }, 'Deux façons de brancher l’IA. 1) Direct : collez l’adresse d’un fournisseur compatible OpenAI (ex. https://openrouter.ai/api/v1), votre clé API et un modèle. La clé reste uniquement dans le stockage de cet appareil (jamais dans le code de l’appli). 2) Passerelle sécurisée : l’adresse de votre Worker (dossier « backend ») et son jeton. RACINES reconnaît le mode automatiquement.'),
    h('label', { class: 'field' }, h('span', null, 'URL du fournisseur ou de la passerelle'), url), h('label', { class: 'field' }, h('span', null, 'Clé API / jeton'), token), h('label', { class: 'field' }, h('span', null, 'Modèle'), model),
    h('label', { class: 'field' }, h('span', null, 'Contenu envoyé à l’IA (mode direct)'), input), status,
    h('div', { class: 'row-actions' },
      btn('Enregistrer', { cls: 'btn-ghost', icon: 'check', id: 'ai-save', onClick: async () => { await saveAI(); status.className = 'muted small'; status.textContent = `Enregistré. ${describe()}`; toast('Réglages IA enregistrés.'); } }),
      btn('Tester la connexion', { cls: 'btn-primary', icon: 'sparkle', id: 'ai-test', onClick: async () => {
        await saveAI(); status.className = 'muted small'; status.textContent = 'Test en cours…';
        try { const t = await getProvider(state.settings).ping(); status.textContent = `Connexion réussie (réponse : « ${String(t).slice(0, 40)} »).`; status.className = 'ok small'; }
        catch (err) { status.textContent = errText(err?.message ?? err); status.className = 'warn small'; }
      } }))));

  /* Sauvegarde */
  const last = st.lastBackup ? new Date(st.lastBackup).toLocaleString('fr-FR') : 'jamais';
  const secrets = h('input', { type: 'checkbox', id: 'backup-secrets' });
  root.append(h('section', { class: 'set-card card-stone' }, h('h2', null, 'Sauvegarde et restauration'),
    h('p', { class: 'muted small' }, `Toutes vos données (exercices, notes, statistiques, savoir-faire, réglages, historique) tiennent dans un fichier JSON. Dernière sauvegarde : ${last}.`),
    h('label', { class: 'check' }, secrets, h('span', null, 'Inclure le jeton de la passerelle IA (déconseillé)')),
    h('div', { class: 'row-actions' },
      btn('Sauvegarder', { cls: 'btn-primary', icon: 'download', id: 'backup-export', onClick: () => downloadBackup({ includeSecrets: secrets.checked }).then(refresh) }),
      btn('Restaurer…', { cls: 'btn-ghost', icon: 'upload', id: 'backup-import', onClick: restoreFlow })),
    h('p', { class: 'muted small' }, 'Une mise à jour de l’application ne touche jamais à vos données.')));

  /* Installation / stockage */
  const persistEl = h('p', { class: 'muted small', id: 'persist-status' }, '');
  navigator.storage?.persisted?.().then((p) => { persistEl.textContent = p ? 'Stockage protégé : le navigateur ne purgera pas vos données automatiquement.' : 'Stockage non protégé : sauvegardez régulièrement.'; });
  root.append(h('section', { class: 'set-card card-stone' }, h('h2', null, 'Application'),
    isStandalone() ? h('p', { class: 'ok small' }, 'Installée : RACINES s’exécute comme une application.') : canInstall() ? btn('Installer sur cet appareil', { cls: 'btn-primary', icon: 'download', id: 'settings-install', onClick: async () => { await promptInstall(); refresh(); } }) : h('p', { class: 'muted small' }, isIOS() ? 'Safari : Partager → « Sur l’écran d’accueil ».' : 'Chrome (Android) : menu ⋮ → « Installer l’application » (ou « Ajouter à l’écran d’accueil »).'),
    persistEl,
    btn('Protéger mes données', { cls: 'btn-ghost btn-sm', id: 'persist-btn', onClick: async () => { const ok = await requestPersistence(); toast(ok ? 'Stockage protégé.' : 'Le navigateur n’a pas accordé la protection (installez l’appli).'); refresh(); } }),
    updateWaiting() ? btn('Mettre à jour maintenant', { cls: 'btn-primary', icon: 'refresh', id: 'apply-update', onClick: applyUpdate }) : null,
    h('p', { class: 'muted small' }, `RACINES v${APP_VERSION} · ${navigator.onLine === false ? 'hors-ligne' : 'en ligne'}`)));

  /* Données */
  const hasDemo = state.exercises.some((e) => e.demo);
  root.append(h('section', { class: 'set-card card-stone' }, h('h2', null, 'Données'),
    hasDemo ? btn('Retirer la démo', { cls: 'btn-ghost', icon: 'trash', id: 'settings-remove-demo', onClick: async () => { if (await confirmDialog({ title: 'Retirer la démo ?', message: 'Les exercices de démonstration et leurs notes seront supprimés.', confirmLabel: 'Retirer', danger: true })) { await removeDemo(); refresh(); toast('Démo retirée.'); } } })
      : btn('Charger la démo', { cls: 'btn-ghost', icon: 'sparkle', id: 'settings-load-demo', onClick: async () => { await loadDemo(); refresh(); toast('Démo chargée.'); } }),
    btn('Tout effacer…', { cls: 'btn-danger-ghost', icon: 'trash', id: 'wipe', onClick: wipeFlow }),
    h('p', { class: 'muted small' }, 'Effacer supprime définitivement TOUT le contenu de l’appli sur cet appareil. Faites d’abord une sauvegarde.')));
}

async function wipeFlow() {
  const input = h('input', { class: 'input', id: 'wipe-input', placeholder: 'Tapez EFFACER', autocomplete: 'off' });
  const s = openSheet({
    title: 'Tout effacer ?', body: h('div', { class: 'form' }, h('p', null, 'Exercices, notes, statistiques, savoir-faire et réglages seront supprimés définitivement.'), h('label', { class: 'field' }, h('span', null, 'Pour confirmer, tapez EFFACER'), input)),
    actions: [btn('Sauvegarder d’abord', { cls: 'btn-ghost', onClick: () => downloadBackup() }), btn('Tout effacer', { cls: 'btn-danger', id: 'wipe-ok', onClick: async () => {
      if (input.value.trim().toUpperCase() !== 'EFFACER') { toast('Tapez EFFACER pour confirmer.'); return; }
      for (const name of Object.keys(STORES)) await db.clear(name);
      await reload(); s.close(); go('#/home'); refresh(); toast('Toutes les données ont été effacées.');
    } })],
  });
}
