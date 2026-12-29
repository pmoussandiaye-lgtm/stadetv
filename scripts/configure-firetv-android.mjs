import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const rootDir = process.cwd();
const androidDir = path.join(rootDir, 'android');
const appMainDir = path.join(androidDir, 'app', 'src', 'main');
const manifestPath = path.join(appMainDir, 'AndroidManifest.xml');

// 0. If STADETV_SERVER_URL is set (e.g., published AI Studio / Cloud Run URL), point Capacitor to it
const remoteServerUrl = process.env.STADETV_SERVER_URL?.trim();
if (remoteServerUrl) {
  const capConfigPath = path.join(rootDir, 'capacitor.config.json');
  const capConfig = JSON.parse(fs.readFileSync(capConfigPath, 'utf8'));
  capConfig.server = {
    url: remoteServerUrl,
    cleartext: true,
    allowNavigation: ['*'],
  };
  fs.writeFileSync(capConfigPath, `${JSON.stringify(capConfig, null, 2)}\n`, 'utf8');
  console.log(`✓ Capacitor configuré vers le serveur publié : ${remoteServerUrl}`);
}

if (!fs.existsSync(manifestPath)) {
  console.error('AndroidManifest.xml introuvable. Exécutez d’abord "npx cap add android".');
  process.exit(1);
}

// 1. Patch AndroidManifest.xml for Amazon Fire TV & Android TV (Leanback + IPTV Cleartext)
let manifest = fs.readFileSync(manifestPath, 'utf8');

if (!manifest.includes('android.software.leanback')) {
  manifest = manifest.replace(
    /<application\b/,
    `    <uses-feature android:name="android.software.leanback" android:required="false" />\n` +
      `    <uses-feature android:name="android.hardware.touchscreen" android:required="false" />\n\n    <application`
  );
}

if (!manifest.includes('android:banner=')) {
  manifest = manifest.replace(
    /<application\b/,
    '<application android:banner="@drawable/tv_banner"'
  );
}

if (!manifest.includes('android:usesCleartextTraffic=')) {
  manifest = manifest.replace(
    /<application\b/,
    '<application android:usesCleartextTraffic="true"'
  );
}

if (!manifest.includes('android.intent.category.LEANBACK_LAUNCHER')) {
  manifest = manifest.replace(
    /<category android:name="android\.intent\.category\.LAUNCHER"\s*\/>/,
    `<category android:name="android.intent.category.LAUNCHER" />\n                <category android:name="android.intent.category.LEANBACK_LAUNCHER" />`
  );
}

fs.writeFileSync(manifestPath, manifest, 'utf8');
console.log('✓ AndroidManifest.xml configuré pour Fire TV / Android TV (Leanback + Cleartext).');

// 2a. Fire TV banner (320x180) drawn here so the app name stays editable as text
function buildTvBannerPng() {
  const W = 320, H = 180;
  const px = Buffer.alloc((W * 3 + 1) * H);
  const rect = (x, y, w, h, c) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) px.set(c, j * (W * 3 + 1) + 1 + i * 3);
  };
  const FONT = {
    X: [17, 17, 10, 4, 10, 17, 17], A: [14, 17, 17, 31, 17, 17, 17], L: [16, 16, 16, 16, 16, 16, 31],
    M: [17, 27, 21, 21, 17, 17, 17], P: [30, 17, 17, 30, 16, 16, 16], R: [30, 17, 17, 30, 20, 18, 17],
    O: [14, 17, 17, 17, 17, 17, 14],
  };
  const text = (str, x, y, s, c) =>
    [...str].forEach((ch, k) =>
      FONT[ch].forEach((row, j) => {
        for (let i = 0; i < 5; i++) if (row & (16 >> i)) rect(x + (k * 6 + i) * s, y + j * s, s, s, c);
      })
    );
  const RED = [217, 56, 30], WHITE = [243, 242, 238];
  rect(0, 0, W, H, [10, 12, 15]);
  rect(0, 0, 8, H, RED);
  rect(32, 52, 76, 76, RED);
  for (let i = 0; i < 32; i++) rect(56 + i, 71 + Math.floor(i * 0.6), 1, 38 - 2 * Math.floor(i * 0.6), WHITE);
  text('XALAM', 130, 52, 6, WHITE);
  text('PRO', 130, 104, 4, RED);

  const crc = (buf) => {
    let c = ~0;
    for (const b of buf) {
      c ^= b;
      for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    }
    return ~c >>> 0;
  };
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(W, 0);
  head.writeUInt32BE(H, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', zlib.deflateSync(px)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// 2. Copy Fire TV 320x180 banner & Xalam Pro launcher icons
{
  const tvBanner = buildTvBannerPng();
  for (const folder of ['drawable', 'drawable-xhdpi']) {
    const destDir = path.join(appMainDir, 'res', folder);
    fs.mkdirSync(destDir, { recursive: true });
    fs.writeFileSync(path.join(destDir, 'tv_banner.png'), tvBanner);
  }
  console.log('✓ Bannière Fire TV (320×180) copiée dans res/drawable/tv_banner.png.');
}

const icon512Src = path.join(rootDir, 'public', 'pwa-512x512.png');
const icon192Src = path.join(rootDir, 'public', 'pwa-192x192.png');
if (fs.existsSync(icon512Src)) {
  const mipmapTargets = [
    { dir: 'mipmap-mdpi', src: fs.existsSync(icon192Src) ? icon192Src : icon512Src },
    { dir: 'mipmap-hdpi', src: fs.existsSync(icon192Src) ? icon192Src : icon512Src },
    { dir: 'mipmap-xhdpi', src: fs.existsSync(icon192Src) ? icon192Src : icon512Src },
    { dir: 'mipmap-xxhdpi', src: icon512Src },
    { dir: 'mipmap-xxxhdpi', src: icon512Src },
  ];

  for (const target of mipmapTargets) {
    const destDir = path.join(appMainDir, 'res', target.dir);
    if (fs.existsSync(destDir)) {
      fs.copyFileSync(target.src, path.join(destDir, 'ic_launcher.png'));
      fs.copyFileSync(target.src, path.join(destDir, 'ic_launcher_round.png'));
      fs.copyFileSync(target.src, path.join(destDir, 'ic_launcher_foreground.png'));
    }
  }
  console.log('✓ Icônes Xalam Pro copiées dans res/mipmap-*.');
}

// 3. Patch MainActivity.java for Fire TV smooth IPTV autoplay + mixed content + remote focus
const javaRoot = path.join(appMainDir, 'java');
function findMainActivity(dir) {
  if (!fs.existsSync(dir)) return null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findMainActivity(full);
      if (found) return found;
    } else if (entry.name === 'MainActivity.java') {
      return full;
    }
  }
  return null;
}

const mainActivityPath = findMainActivity(javaRoot);
if (mainActivityPath) {
  const pkgLine = fs
    .readFileSync(mainActivityPath, 'utf8')
    .split('\n')
    .find((line) => line.trim().startsWith('package ')) || 'package com.stadetv.pro;';

  const fireTvMainActivity = `${pkgLine}

import android.os.Bundle;
import android.view.KeyEvent;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Empêche la mise en veille de la Fire TV pendant un match en direct
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    @Override
    public void onStart() {
        super.onStart();
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            WebSettings settings = webView.getSettings();
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
            settings.setDomStorageEnabled(true);
            webView.setFocusable(true);
            webView.setFocusableInTouchMode(true);
            webView.requestFocus();
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().requestFocus();
        }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event.getKeyCode() == KeyEvent.KEYCODE_BACK && event.getAction() == KeyEvent.ACTION_UP) {
            if (this.bridge != null && this.bridge.getWebView() != null) {
                WebView webView = this.bridge.getWebView();
                webView.evaluateJavascript(
                    "(function(){ if (window.__STADETV_HANDLE_BACK__) { return window.__STADETV_HANDLE_BACK__() ? '1' : '0'; } return '0'; })()",
                    value -> {
                        if (value == null || !value.contains("1")) {
                            runOnUiThread(MainActivity.super::onBackPressed);
                        }
                    }
                );
                return true;
            }
        }
        return super.dispatchKeyEvent(event);
    }
}
`;
  fs.writeFileSync(mainActivityPath, fireTvMainActivity, 'utf8');
  console.log(`✓ MainActivity.java optimisé pour Fire TV (lecture auto HLS + écran actif + bouton Retour) : ${path.relative(rootDir, mainActivityPath)}`);
}
