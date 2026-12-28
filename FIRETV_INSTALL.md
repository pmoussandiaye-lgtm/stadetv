# Installer StadeTV Pro sur Amazon Fire TV (APK automatique via GitHub)

Ce projet inclut la configuration **Capacitor Android TV / Fire TV** (`capacitor.config.json`, `scripts/configure-firetv-android.mjs`, `public/tv-banner.png`) et un workflow **GitHub Actions** (`.github/workflows/build-firetv-apk.yml`) qui compile automatiquement un fichier `.apk` prêt à installer.

## Étape 1 — Synchroniser avec GitHub
1. Cliquez sur le bouton **GitHub** dans AI Studio pour envoyer le projet vers votre dépôt GitHub.
2. Dès que le code arrive sur la branche `main`, GitHub lance automatiquement le workflow **Build Fire TV & Android APK**.

### Conseil important pour M3U / Xtream / Proxy de flux
Pour que le serveur proxy (`/api/proxy`, import M3U et Xtream Codes) fonctionne également dans l’APK sur votre Fire TV :
- Publiez d’abord l’application dans AI Studio pour obtenir son URL publique (`https://...`).
- Dans GitHub : ouvrez l’onglet **Actions → Build Fire TV & Android APK → Run workflow**, collez votre URL publique dans le champ **`server_url`** (ou créez une variable de dépôt `STADETV_SERVER_URL` dans *Settings → Secrets and variables → Actions → Variables*), puis lancez le build.

## Étape 2 — Télécharger l’APK
1. Sur GitHub, ouvrez l’onglet **Actions** et cliquez sur la dernière exécution verte de **Build Fire TV & Android APK**.
2. En bas de la page, dans **Artifacts**, téléchargez **StadeTV-Pro-FireTV-APK** et extrayez `StadeTV-Pro-FireTV.apk`.

## Étape 3 — Installer sur Amazon Fire TV
1. Sur la Fire TV, ouvrez **Paramètres → Ma Fire TV → Options pour les développeurs** *(si le menu n’apparaît pas, cliquez 7 fois sur le nom de votre appareil dans « À propos »)*.
2. Activez **Installer des applications inconnues** pour l’application **Downloader** (gratuite sur l’Appstore Amazon) ou **Send Files to TV**.
3. Transférez `StadeTV-Pro-FireTV.apk` sur la Fire TV et sélectionnez **Installer**.
4. **StadeTV Pro** apparaît directement dans vos applications Fire TV avec sa bannière dédiée, la lecture vidéo automatique, l’écran maintenu allumé et le mode TV activé automatiquement.
