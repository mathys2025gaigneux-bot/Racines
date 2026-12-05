// Navigation minimale par hash (le bouton « retour » d'Android fonctionne naturellement).
let refreshFn = () => {};
export const setRefresh = (f) => { refreshFn = f; };
export const refresh = () => refreshFn();
export const go = (hash) => { if (location.hash === hash) refreshFn(); else location.hash = hash; };
export const back = () => { if (history.length > 1) history.back(); else location.hash = '#/home'; };
