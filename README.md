# RACINES 🌳

Application de révision des TD de maths de PCSI : cartes d'exercices, 3 exercices par jour choisis intelligemment, chrono, notes de 1 à 5, maîtrise par chapitre, forêt de progression, savoir-faire, statistiques. PWA installable sur Android, fonctionne hors-ligne, données dans IndexedDB.

## 1. Héberger sur GitHub Pages (gratuit)

1. Créez un dépôt GitHub (ex. `racines`), public.
2. Déposez-y **tout le contenu de ce dossier** (le fichier `index.html` doit être à la racine du dépôt). Sur le site GitHub : *Add file → Upload files*, glissez tous les fichiers et dossiers, *Commit*.
3. *Settings → Pages → Build and deployment* : Source **Deploy from a branch**, branche `main`, dossier `/ (root)`, *Save*.
4. Après ~1 minute, l'appli est sur `https://VOTRE-PSEUDO.github.io/racines/`.

Mise à jour : remplacez les fichiers, puis dans `service-worker.js` incrémentez `VERSION` (ex. `racines-v1.0.2`). L'appli affichera « Mettre à jour » ; **vos données ne sont jamais touchées**.

## 2. Installer sur Android

1. Ouvrez l'adresse GitHub Pages dans **Chrome**.
2. Menu ⋮ → **Installer l'application** (ou le bouton « Installer » dans *Réglages*).
3. RACINES apparaît sur l'écran d'accueil et s'ouvre en plein écran, même sans réseau.
4. Dans *Réglages*, activez le **stockage persistant** pour que le navigateur ne purge jamais vos données.

## 3. Configurer l'IA (analyse des TD)

Les révisions marchent sans IA. L'IA ne sert qu'à importer des PDF/images. Réglages → Intelligence artificielle : RACINES reconnaît tout seul le mode selon l'URL.

**Option A — Direct (le plus simple, ex. OpenRouter)** : URL `https://openrouter.ai/api/v1`, votre clé API (`sk-or-…`), modèle (ex. `openrouter/free`), puis *Tester la connexion*. La clé reste uniquement dans le stockage de votre téléphone (jamais dans le code publié) ; ne cochez pas « Inclure le jeton » dans les sauvegardes si vous partagez le fichier. Les modèles gratuits lisent mal les images : en « Automatique », le texte du PDF est envoyé (formules à vérifier dans l'écran de prévisualisation). Avec un modèle qui lit les images, choisissez « Pages en images ».

**Option B — Passerelle sécurisée (Cloudflare Worker)** : la clé reste côté serveur.
1. Compte gratuit sur <https://dash.cloudflare.com> → *Workers & Pages → Create Worker* (`racines-ia`), *Edit code*, collez `backend/worker.js`, *Deploy*.
2. *Settings → Variables and Secrets* : `API_KEY` (secret), `ACCESS_TOKEN` (secret, mot de passe long), `PROVIDER` (`anthropic`, `openai` ou `gemini`), `MODEL`, `ALLOWED_ORIGIN` (`https://VOTRE-PSEUDO.github.io`).
3. Dans RACINES : URL du Worker + `ACCESS_TOKEN`, *Tester*.

Fidélité : l'IA recopie les énoncés mot pour mot, signale tout passage douteux, et **rien n'est ajouté sans votre validation** dans l'écran de prévisualisation. Chaque question a aussi une case « Correction » (facultative, masquée pendant l'exercice, consultable après la question et dans le bilan).

## Importer un « pack » d'exercices (.json)

Bibliothèque → Importer → choisir un fichier `.json` (ou le coller dans la case texte) : les exercices arrivent avec chapitre, durée, résultats et corrections déjà remplis, **sans IA**. Exemple : `tests/fixtures/TD08-nombres-complexes.json`. Format : voir `{"racines":"exercise-pack","exercises":[…]}` dans ce fichier.

## 4. Sauvegarde / restauration

*Réglages → Sauvegarder* télécharge un fichier JSON complet (exercices, historique, savoir-faire, paramètres). *Restaurer…* le réimporte (remplacer ou fusionner). Faites une sauvegarde de temps en temps, surtout avant de changer de téléphone. Le jeton IA n'est inclus que si vous cochez l'option.

## 5. Développement et tests

```
npm test            # tests unitaires (moteur de sélection, notes, chrono, parser, passerelle, cache hors-ligne, imports)
npm run test:e2e    # parcours complet dans Chromium : démo, session, chrono, note, sauvegarde/restauration, hors-ligne
npm run serve       # serveur local sur http://localhost:8080
```

Structure : `js/` (moteur, base IndexedDB, stats, IA, forêt), `ui/` (écrans), `backend/` (passerelle IA), `assets/icons/` (icônes 512/192/maskable/favicon), `vendor/` (KaTeX et pdf.js embarqués : aucun CDN).
