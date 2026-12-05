// Couche IndexedDB de RACINES. Toutes les données de l'utilisateur vivent ici (aucun serveur).
// Les montées de version sont strictement ADDITIVES : on ne supprime ni ne vide jamais un store existant.

// Nom propre à l'appli : sur GitHub Pages, tous vos sites partagent la même origine (pseudo.github.io) et donc le même espace IndexedDB.
export const DB_NAME = 'racines-pcsi';
export const DB_VERSION = 1;

export const STORES = {
  exercises: { keyPath: 'id', indexes: [['chapter', 'chapter'], ['docId', 'docId']] },
  documents: { keyPath: 'id' },
  attempts: { keyPath: 'id', indexes: [['exerciseId', 'exerciseId'], ['day', 'day']] },
  chapters: { keyPath: 'name' },
  knowhow: { keyPath: 'id', indexes: [['chapter', 'chapter']] },
  settings: { keyPath: 'key' },
  sessions: { keyPath: 'day' },
};

let dbPromise = null;

function openAt(version) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, version);
    req.onupgradeneeded = () => {
      const db = req.result;
      // Création des stores/index manquants uniquement (jamais de suppression).
      for (const [name, cfg] of Object.entries(STORES)) {
        let store;
        if (!db.objectStoreNames.contains(name)) store = db.createObjectStore(name, { keyPath: cfg.keyPath });
        else store = req.transaction.objectStore(name);
        for (const [idx, path] of cfg.indexes || []) if (!store.indexNames.contains(idx)) store.createIndex(idx, path);
      }
    };
    req.onsuccess = () => { const db = req.result; db.onversionchange = () => db.close(); resolve(db); };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Base de données bloquée par un autre onglet.'));
  });
}

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = (async () => {
    let db = await openAt(DB_VERSION);
    // Auto-réparation : si la base existe déjà dans un état incomplet (ancienne version, autre appli), on monte la version pour recréer les stores manquants.
    if (Object.keys(STORES).some((n) => !db.objectStoreNames.contains(n))) {
      const next = db.version + 1;
      db.close();
      db = await openAt(next);
    }
    return db;
  })();
  dbPromise.catch(() => { dbPromise = null; });
  return dbPromise;
}

function tx(storeNames, mode, fn) {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(storeNames, mode);
        let result;
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error || new Error('Transaction annulée'));
        result = fn(t);
      }),
  );
}

const wrap = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

export const db = {
  getAll: (store) => openDB().then((d) => wrap(d.transaction(store).objectStore(store).getAll())),
  get: (store, key) => openDB().then((d) => wrap(d.transaction(store).objectStore(store).get(key))),
  put: (store, value) => tx([store], 'readwrite', (t) => { t.objectStore(store).put(value); }),
  putMany: (store, values) => tx([store], 'readwrite', (t) => { const s = t.objectStore(store); values.forEach((v) => s.put(v)); }),
  delete: (store, key) => tx([store], 'readwrite', (t) => { t.objectStore(store).delete(key); }),
  deleteMany: (store, keys) => tx([store], 'readwrite', (t) => { const s = t.objectStore(store); keys.forEach((k) => s.delete(k)); }),
  clear: (store) => tx([store], 'readwrite', (t) => { t.objectStore(store).clear(); }),
  /** Plusieurs écritures atomiques sur plusieurs stores : ops = [{store, put|delete}] */
  batch: (ops) => tx([...new Set(ops.map((o) => o.store))], 'readwrite', (t) => {
    for (const o of ops) {
      const s = t.objectStore(o.store);
      if ('put' in o) s.put(o.put);
      else if ('delete' in o) s.delete(o.delete);
    }
  }),
};

/* ---------- Réglages (clé/valeur) ---------- */

export const DEFAULT_SETTINGS = {
  goal: 3,
  gatewayUrl: '',
  aiInput: 'auto',
  gatewayToken: '',
  gatewayModel: '',
  lastBackup: null,
  backupReminderDays: 7,
  demoLoaded: false,
  installHintDismissed: false,
};

export async function loadSettings() {
  const rows = await db.getAll('settings');
  const s = { ...DEFAULT_SETTINGS };
  for (const r of rows) s[r.key] = r.value;
  return s;
}
export const saveSetting = (key, value) => db.put('settings', { key, value });

/* ---------- Sauvegarde / restauration JSON ---------- */

export const BACKUP_FORMAT = 'racines-backup';
export const BACKUP_VERSION = 1;
// L'état technique (exercice en cours) est inclus : une restauration reprend exactement là où l'on s'était arrêté.
const SECRET_SETTINGS = ['gatewayToken'];

export async function exportAll({ includeSecrets = false } = {}) {
  const data = {};
  for (const name of Object.keys(STORES)) data[name] = await db.getAll(name);
  if (!includeSecrets) data.settings = data.settings.filter((s) => !SECRET_SETTINGS.includes(s.key));
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), data };
}

/** Vérifie la structure d'une sauvegarde. Retourne { ok, error, counts }. */
export function validateBackup(obj) {
  if (!obj || typeof obj !== 'object') return { ok: false, error: 'Fichier illisible.' };
  if (obj.format !== BACKUP_FORMAT) return { ok: false, error: 'Ce fichier n’est pas une sauvegarde RACINES.' };
  if (typeof obj.version !== 'number' || obj.version > BACKUP_VERSION) return { ok: false, error: 'Sauvegarde créée par une version plus récente de RACINES.' };
  if (!obj.data || typeof obj.data !== 'object') return { ok: false, error: 'Sauvegarde vide.' };
  const counts = {};
  for (const [name, cfg] of Object.entries(STORES)) {
    const rows = obj.data[name] ?? [];
    if (!Array.isArray(rows)) return { ok: false, error: `Section « ${name} » invalide.` };
    for (const r of rows) if (!r || typeof r !== 'object' || r[cfg.keyPath] == null) return { ok: false, error: `Section « ${name} » : enregistrement sans identifiant.` };
    counts[name] = rows.length;
  }
  return { ok: true, counts };
}

/**
 * Restaure une sauvegarde.
 * mode = 'replace' : remplace tout (réglages sensibles locaux conservés) ; 'merge' : ajoute/écrase par identifiant, ne supprime rien.
 */
export async function importAll(obj, mode = 'replace') {
  const v = validateBackup(obj);
  if (!v.ok) throw new Error(v.error);
  const keepSecrets = (await db.getAll('settings')).filter((s) => SECRET_SETTINGS.includes(s.key));
  const names = Object.keys(STORES);
  await tx(names, 'readwrite', (t) => {
    for (const name of names) {
      const s = t.objectStore(name);
      if (mode === 'replace') s.clear();
      for (const r of obj.data[name] || []) s.put(r);
    }
    if (mode === 'replace') for (const r of keepSecrets) if (!(obj.data.settings || []).some((x) => x.key === r.key)) t.objectStore('settings').put(r);
  });
  return v.counts;
}

export async function requestPersistence() {
  try {
    if (navigator.storage?.persist) return await navigator.storage.persist();
  } catch { /* ignoré */ }
  return false;
}
