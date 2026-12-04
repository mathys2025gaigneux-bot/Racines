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

Les révisions marchent sans IA. L'IA ne sert qu'à importer des PDF/images. La clé API ne doit **jamais** être dans l'appli : elle reste dans une petite passerelle gratuite (Cloudflare Workers).

1. Créez un compte gratuit sur <https://dash.cloudflare.com> → *Workers & Pages → Create → Create Worker*, nommez-le `racines-ia`, *Deploy*.
2. *Edit code* : collez le contenu de `backend/worker.js`, *Deploy*.
3. *Settings → Variables and Secrets* :
   - `API_KEY` (secret) : votre clé du fournisseur (Anthropic, OpenAI ou Google Gemini) ;
   - `ACCESS_TOKEN` (secret) : un mot de passe long de votre choix (ex. 30 caractères aléatoires) ;
   - `PROVIDER` : `anthropic`, `openai` ou `gemini` ;
   - `MODEL` : le nom du modèle (ex. `claude-sonnet-4-5`, `gpt-4o`, `gemini-2.0-flash`) — un modèle qui lit les images ;
   - `ALLOWED_ORIGIN` : `https://VOTRE-PSEUDO.github.io` (sans chemin).
4. Dans RACINES → *Réglages → Intelligence artificielle* : collez l'URL du Worker (`https://racines-ia.xxx.workers.dev`) et l'`ACCESS_TOKEN`, puis **Tester**.

Changer de modèle ou de fournisseur = modifier `PROVIDER`/`MODEL`/`API_KEY` dans Cloudflare, sans toucher à l'appli. (Autre fournisseur compatible OpenAI : `PROVIDER=openai` + `API_BASE`.)

Fidélité : l'IA recopie les énoncés mot pour mot, signale tout passage douteux, et **rien n'est ajouté sans votre validation** dans l'écran de prévisualisation. Sans passerelle, un import local (texte balisé) reste possible.

## 4. Sauvegarde / restauration

*Réglages → Sauvegarder* télécharge un fichier JSON complet (exercices, historique, savoir-faire, paramètres). *Restaurer…* le réimporte (remplacer ou fusionner). Faites une sauvegarde de temps en temps, surtout avant de changer de téléphone. Le jeton IA n'est inclus que si vous cochez l'option.

## 5. Développement et tests

```
npm test            # tests unitaires (moteur de sélection, notes, chrono, parser, passerelle, cache hors-ligne, imports)
npm run test:e2e    # parcours complet dans Chromium : démo, session, chrono, note, sauvegarde/restauration, hors-ligne
npm run serve       # serveur local sur http://localhost:8080
```

Structure : `js/` (moteur, base IndexedDB, stats, IA, forêt), `ui/` (écrans), `backend/` (passerelle IA), `assets/icons/` (icônes 512/192/maskable/favicon), `vendor/` (KaTeX et pdf.js embarqués : aucun CDN).
