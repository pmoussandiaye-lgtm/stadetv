# Installer et mettre à jour Xalam Pro sur Amazon Fire TV / Android TV (via GitHub)

Ce projet inclut la configuration **Capacitor Android TV / Fire TV** (`capacitor.config.json`, `scripts/configure-firetv-android.mjs`) et le workflow **GitHub Actions** (`.github/workflows/build-firetv-apk.yml`) qui compile un APK Release signé avec une **clé persistante** et un **numéro de version incrémental**, permettant de mettre à jour directement sur la TV **sans jamais désinstaller**.

## Étape 1 — Synchroniser avec GitHub
1. Envoyez le projet sur votre dépôt GitHub (`main`).
2. GitHub Actions compile automatiquement `Xalam-Pro-FireTV.apk` et publie le manifeste `xalam-update.json` sur la Release `latest`.

## Étape 2 — Première installation sur Fire TV
1. Sur votre Fire TV, activez **Paramètres → Ma Fire TV → Options pour les développeurs → Installer des applications inconnues** pour **Downloader** et pour **Xalam Pro**.
2. Dans **Downloader**, saisissez :
   `https://github.com/<votre-utilisateur>/<votre-depot>/releases/latest/download/Xalam-Pro-FireTV.apk`
3. Installez l’APK. *(Si une ancienne version signée avec une ancienne clé était déjà présente, supprimez-la une seule et dernière fois avant cette installation.)*

## Étape 3 — Mises à jour directes sur la TV (sans désinstaller)
À chaque fois que vous partagez une nouvelle version sur GitHub :
1. Attendez ~3 minutes que le workflow GitHub Actions passe au vert.
2. Ouvrez **Xalam Pro** sur la TV : la mise à jour est détectée automatiquement (ou via **Paramètres → APK · DVR & Matériel → Vérifier les mises à jour**).
3. Cliquez sur **Télécharger & Mettre à jour** avec la télécommande : Xalam Pro télécharge l’APK signé depuis GitHub, vérifie son empreinte SHA-256 et lance la mise à jour Android TV par-dessus la version existante en conservant tous vos codes Xtream, favoris et réglages.

> **Optionnel (recommandé pour un archivage permanent de la clé)** : vous pouvez également enregistrer votre propre certificat dans les Secrets GitHub (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`). Sans secrets, le workflow réutilise automatiquement le même keystore persistant entre tous les builds (cache + sauvegarde 90 jours renouvelée à chaque build).
