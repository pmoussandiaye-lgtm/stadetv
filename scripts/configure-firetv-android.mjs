import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const rootDir = process.cwd();
const androidDir = path.join(rootDir, 'android');
const appDir = path.join(androidDir, 'app');
const appMainDir = path.join(appDir, 'src', 'main');
const manifestPath = path.join(appMainDir, 'AndroidManifest.xml');
const appGradlePath = path.join(appDir, 'build.gradle');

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

// 1. Patch android/app/build.gradle: versionCode/versionName (for in-place TV updates) + Media3 ExoPlayer
if (fs.existsSync(appGradlePath)) {
  let gradle = fs.readFileSync(appGradlePath, 'utf8');
  const rawVersionCode = Number(process.env.XALAM_VERSION_CODE || Math.floor(Date.now() / 60000));
  const versionCode =
    Number.isFinite(rawVersionCode) && rawVersionCode > 1
      ? Math.floor(rawVersionCode)
      : Math.floor(Date.now() / 60000);
  const versionName = (process.env.XALAM_VERSION_NAME || '2.0.0').trim().replace(/"/g, '') || '2.0.0';

  if (/versionCode\s+\d+/.test(gradle)) {
    gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
  }
  if (/versionName\s+"[^"]*"/.test(gradle)) {
    gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);
  }

  if (!gradle.includes('androidx.media3:media3-exoplayer')) {
    gradle = gradle.replace(
      /dependencies\s*\{/,
      `dependencies {\n` +
        `    implementation "androidx.media3:media3-exoplayer:1.4.1"\n` +
        `    implementation "androidx.media3:media3-exoplayer-hls:1.4.1"\n` +
        `    implementation "androidx.media3:media3-exoplayer-dash:1.4.1"\n` +
        `    implementation "androidx.media3:media3-exoplayer-rtsp:1.4.1"\n` +
        `    implementation "androidx.media3:media3-ui:1.4.1"`
    );
  }
  fs.writeFileSync(appGradlePath, gradle, 'utf8');
  console.log(
    `✓ android/app/build.gradle configuré (v${versionName}, versionCode ${versionCode}, Media3 ExoPlayer).`
  );
}

// 2. Patch AndroidManifest.xml for Amazon Fire TV & Android TV (Leanback + Cleartext + DVR + Media3 Activity)
let manifest = fs.readFileSync(manifestPath, 'utf8');

const requiredPermissions = [
  `<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />`,
  `<uses-permission android:name="android.permission.FOREGROUND_SERVICE_DATA_SYNC" />`,
  `<uses-permission android:name="android.permission.WAKE_LOCK" />`,
  `<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />`,
  `<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />`,
  `<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />`,
  `<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="29" />`,
];

for (const perm of requiredPermissions) {
  const nameMatch = perm.match(/android:name="([^"]+)"/);
  if (nameMatch && !manifest.includes(nameMatch[1])) {
    manifest = manifest.replace(/<application\b/, `    ${perm}\n\n    <application`);
  }
}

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

if (!manifest.includes('android:requestLegacyExternalStorage=')) {
  manifest = manifest.replace(
    /<application\b/,
    '<application android:requestLegacyExternalStorage="true"'
  );
}

if (!manifest.includes('android:windowSoftInputMode=')) {
  manifest = manifest.replace(
    /<activity\b([^>]*android:name="[^"]*MainActivity"[^>]*)/,
    '<activity$1 android:windowSoftInputMode="adjustResize"'
  );
}

if (!manifest.includes('android.intent.category.LEANBACK_LAUNCHER')) {
  manifest = manifest.replace(
    /<category android:name="android\.intent\.category\.LAUNCHER"\s*\/>/,
    `<category android:name="android.intent.category.LAUNCHER" />\n                <category android:name="android.intent.category.LEANBACK_LAUNCHER" />`
  );
}

if (!manifest.includes('android.intent.action.SEND')) {
  manifest = manifest.replace(
    /<\/intent-filter>/,
    `</intent-filter>\n            <intent-filter>\n                <action android:name="android.intent.action.SEND" />\n                <category android:name="android.intent.category.DEFAULT" />\n                <data android:mimeType="text/plain" />\n            </intent-filter>`
  );
}

if (!manifest.includes('XalamNativePlayerActivity')) {
  manifest = manifest.replace(
    /<\/application>/,
    `        <activity\n` +
      `            android:name=".XalamNativePlayerActivity"\n` +
      `            android:exported="false"\n` +
      `            android:configChanges="orientation|screenSize|screenLayout|keyboardHidden|smallestScreenSize"\n` +
      `            android:screenOrientation="sensorLandscape"\n` +
      `            android:theme="@style/Theme.AppCompat.NoActionBar" />\n\n` +
        `        <service\n` +
      `            android:name=".XalamDvrService"\n` +
      `            android:exported="false"\n` +
      `            android:foregroundServiceType="dataSync" />\n\n` +
      `        <provider\n` +
      `            android:name=".XalamUpdateFileProvider"\n` +
      `            android:authorities="\${applicationId}.xalamupdater"\n` +
      `            android:exported="false"\n` +
      `            android:grantUriPermissions="true">\n` +
      `            <meta-data\n` +
      `                android:name="android.support.FILE_PROVIDER_PATHS"\n` +
      `                android:resource="@xml/xalam_update_paths" />\n` +
      `        </provider>\n` +
      `    </application>`
  );
}

// Write FileProvider paths XML restricted strictly to our private OTA APK folder
{
  const xmlDir = path.join(appMainDir, 'res', 'xml');
  fs.mkdirSync(xmlDir, { recursive: true });
  const updatePathsXml = `<?xml version="1.0" encoding="utf-8"?>\n` +
    `<paths>\n` +
    `    <external-files-path name="xalam_updates_ext" path="Download/xalam-updates/" />\n` +
    `    <cache-path name="xalam_updates_cache" path="xalam-updates/" />\n` +
    `</paths>\n`;
  fs.writeFileSync(path.join(xmlDir, 'xalam_update_paths.xml'), updatePathsXml, 'utf8');
}

fs.writeFileSync(manifestPath, manifest, 'utf8');
console.log('✓ AndroidManifest.xml configuré pour Fire TV, ExoPlayer matériel, DVR et mises à jour OTA.');

// 3a. Fallback Fire TV banner generator (320x180)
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

// 3. Copy Fire TV 320x180 banner & Xalam Pro launcher icons
{
  const customBannerSrc = path.join(rootDir, 'public', 'tv-banner.png');
  const tvBanner = fs.existsSync(customBannerSrc)
    ? fs.readFileSync(customBannerSrc)
    : buildTvBannerPng();
  for (const folder of ['drawable', 'drawable-xhdpi']) {
    const destDir = path.join(appMainDir, 'res', folder);
    fs.mkdirSync(destDir, { recursive: true });
    fs.writeFileSync(path.join(destDir, 'tv_banner.png'), tvBanner);
  }
  console.log('✓ Bannière Fire TV Xalam Pro (320×180) copiée dans res/drawable/tv_banner.png.');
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

// 4. Write Native Java classes: XalamNativePlayerActivity, XalamDvrService, XalamNativeBridge, and patched MainActivity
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
  const javaPkgDir = path.dirname(mainActivityPath);
  const pkgLine =
    fs
      .readFileSync(mainActivityPath, 'utf8')
      .split('\n')
      .find((line) => line.trim().startsWith('package ')) || 'package com.stadetv.pro;';

  // 4a. XalamNativePlayerActivity.java (Hardware Media3 ExoPlayer)
  const exoActivityJava = `${pkgLine}

import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;
import androidx.annotation.OptIn;
import androidx.appcompat.app.AppCompatActivity;
import androidx.media3.common.C;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.TrackSelectionParameters;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.PlayerView;
import java.io.File;

@OptIn(markerClass = UnstableApi.class)
public class XalamNativePlayerActivity extends AppCompatActivity {
    public static final String EXTRA_URL = "xalam_url";
    public static final String EXTRA_TITLE = "xalam_title";
    public static final String EXTRA_BUFFER = "xalam_buffer";
    public static final String EXTRA_AUDIO_LANG = "xalam_audio_lang";
    public static final String EXTRA_HW_DECODE = "xalam_hw_decode";
    public static final String EXTRA_USER_AGENT = "xalam_user_agent";

    private static final int MAX_RETRIES = 5;

    private ExoPlayer player;
    private PlayerView playerView;
    private int retries = 0;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);

        String url = getIntent().getStringExtra(EXTRA_URL);
        String title = getIntent().getStringExtra(EXTRA_TITLE);
        String bufferPreset = getIntent().getStringExtra(EXTRA_BUFFER);
        String audioLang = getIntent().getStringExtra(EXTRA_AUDIO_LANG);
        boolean hwDecode = getIntent().getBooleanExtra(EXTRA_HW_DECODE, true);
        String userAgent = getIntent().getStringExtra(EXTRA_USER_AGENT);
        if (userAgent == null || userAgent.trim().isEmpty()) {
            userAgent = "IPTVSmartersPro";
        }

        if (url == null || url.trim().isEmpty()) {
            finish();
            return;
        }

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);

        playerView = new PlayerView(this);
        playerView.setLayoutParams(new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));
        playerView.setKeepScreenOn(true);
        playerView.setUseController(true);
        playerView.setControllerAutoShow(true);
        playerView.setControllerShowTimeoutMs(4000);
        playerView.setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING);
        root.addView(playerView);

        // Channel name, shown and hidden together with the controls
        TextView badge = new TextView(this);
        badge.setText(title != null ? title : "");
        badge.setTextColor(Color.argb(215, 255, 255, 255));
        badge.setTextSize(13f);
        badge.setShadowLayer(4f, 0f, 2f, Color.BLACK);
        FrameLayout.LayoutParams badgeLp = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.TOP | Gravity.END
        );
        badgeLp.setMargins(24, 24, 32, 0);
        root.addView(badge, badgeLp);
        playerView.setControllerVisibilityListener(
            (PlayerView.ControllerVisibilityListener) visibility -> badge.setVisibility(visibility)
        );

        setContentView(root);

        int minBufferMs = 15000;
        int maxBufferMs = 35000;
        int playbackMs = 2000;
        if ("fast".equals(bufferPreset)) {
            minBufferMs = 5000;
            maxBufferMs = 15000;
            playbackMs = 1000;
        } else if ("stable".equals(bufferPreset)) {
            minBufferMs = 30000;
            maxBufferMs = 75000;
            playbackMs = 4000;
        }

        DefaultLoadControl loadControl = new DefaultLoadControl.Builder()
            .setBufferDurationsMs(minBufferMs, maxBufferMs, playbackMs, playbackMs * 2)
            .build();

        DefaultRenderersFactory renderersFactory = new DefaultRenderersFactory(this)
            .setEnableDecoderFallback(true)
            .setExtensionRendererMode(
                hwDecode
                    ? DefaultRenderersFactory.EXTENSION_RENDERER_MODE_ON
                    : DefaultRenderersFactory.EXTENSION_RENDERER_MODE_PREFER
            );

        DefaultHttpDataSource.Factory httpFactory = new DefaultHttpDataSource.Factory()
            .setUserAgent(userAgent)
            .setAllowCrossProtocolRedirects(true)
            .setConnectTimeoutMs(15000)
            .setReadTimeoutMs(25000);
        DefaultDataSource.Factory dataSourceFactory = new DefaultDataSource.Factory(this, httpFactory);

        player = new ExoPlayer.Builder(this, renderersFactory)
            .setMediaSourceFactory(new DefaultMediaSourceFactory(dataSourceFactory))
            .setLoadControl(loadControl)
            .setAudioAttributes(
                new AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build(),
                true
            )
            .build();

        // A live stream often drops for a second: reconnect a few times before giving up
        player.addListener(new Player.Listener() {
            @Override
            public void onPlaybackStateChanged(int state) {
                if (state == Player.STATE_READY) retries = 0;
            }

            @Override
            public void onPlayerError(PlaybackException error) {
                if (player == null || isFinishing()) return;
                if (retries < MAX_RETRIES) {
                    retries++;
                    playerView.postDelayed(() -> {
                        if (player == null) return;
                        if (error.errorCode == PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW) {
                            player.seekToDefaultPosition();
                        }
                        player.prepare();
                        player.play();
                    }, 1000L * retries);
                    return;
                }
                Toast.makeText(
                    XalamNativePlayerActivity.this,
                    "Cette chaîne ne répond pas. Essayez-en une autre.",
                    Toast.LENGTH_LONG
                ).show();
                finish();
            }
        });

        if (audioLang != null && !audioLang.isEmpty() && !"auto".equals(audioLang)) {
            TrackSelectionParameters params = player.getTrackSelectionParameters()
                .buildUpon()
                .setPreferredAudioLanguage(audioLang)
                .build();
            player.setTrackSelectionParameters(params);
        }

        playerView.setPlayer(player);

        Uri uri = url.startsWith("/") ? Uri.fromFile(new File(url)) : Uri.parse(url);
        MediaItem mediaItem = MediaItem.fromUri(uri);
        player.setMediaItem(mediaItem);
        player.prepare();
        player.setPlayWhenReady(true);
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event.getKeyCode() == KeyEvent.KEYCODE_BACK && event.getAction() == KeyEvent.ACTION_UP) {
            finish();
            return true;
        }
        // The remote always reaches the player controls, even right after opening
        return (playerView != null && playerView.dispatchKeyEvent(event)) || super.dispatchKeyEvent(event);
    }

    @Override
    protected void onStop() {
        super.onStop();
        // Home button: leave the subscription's only screen free
        finish();
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        if (player != null) {
            player.release();
            player = null;
        }
    }
}
`;
  fs.writeFileSync(path.join(javaPkgDir, 'XalamNativePlayerActivity.java'), exoActivityJava, 'utf8');

  // 4b. XalamDvrService.java (Foreground DVR Recorder to Internal / USB / Mounted NAS)
  const dvrServiceJava = `${pkgLine}

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Environment;
import android.os.IBinder;
import android.os.PowerManager;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONArray;
import org.json.JSONObject;

public class XalamDvrService extends Service {
    public static final String ACTION_START = "com.xalam.dvr.START";
    public static final String ACTION_STOP = "com.xalam.dvr.STOP";
    public static final String EXTRA_URL = "url";
    public static final String EXTRA_CHANNEL = "channel";
    public static final String EXTRA_TARGET = "target";
    public static final String EXTRA_CUSTOM_PATH = "custom_path";
    public static final String EXTRA_MAX_MINUTES = "max_minutes";

    private static final String CHANNEL_ID = "xalam_dvr_channel";
    private static final int NOTIF_ID = 4207;

    private static final AtomicBoolean isRecording = new AtomicBoolean(false);
    private static volatile String activeChannel = "";
    private static volatile String activeFilePath = "";
    private static volatile String activeTarget = "internal";
    private static volatile long bytesWritten = 0L;
    private static volatile long startedAtMs = 0L;
    private static volatile String lastError = "";

    private Thread workerThread;
    private PowerManager.WakeLock wakeLock;

    public static JSONObject getStatusJson() {
        JSONObject obj = new JSONObject();
        try {
            obj.put("recording", isRecording.get());
            obj.put("channelName", activeChannel);
            obj.put("filePath", activeFilePath);
            obj.put("bytesWritten", bytesWritten);
            long elapsed = isRecording.get() && startedAtMs > 0
                ? Math.max(0L, (System.currentTimeMillis() - startedAtMs) / 1000L)
                : 0L;
            obj.put("elapsedSec", elapsed);
            obj.put("storageTarget", activeTarget);
            if (lastError != null && !lastError.isEmpty()) {
                obj.put("error", lastError);
            }
        } catch (Exception ignored) {}
        return obj;
    }

    public static List<String> discoverUsbDirs(Context ctx) {
        List<String> dirs = new ArrayList<>();
        try {
            File[] extDirs = ctx.getExternalFilesDirs(Environment.DIRECTORY_MOVIES);
            if (extDirs != null) {
                for (int i = 1; i < extDirs.length; i++) {
                    if (extDirs[i] != null && extDirs[i].canWrite()) {
                        dirs.add(new File(extDirs[i], "XalamProDVR").getAbsolutePath());
                    }
                }
            }
            File storageRoot = new File("/storage");
            File[] mounts = storageRoot.listFiles();
            if (mounts != null) {
                for (File m : mounts) {
                    String n = m.getName();
                    if (!"emulated".equals(n) && !"self".equals(n) && m.isDirectory() && m.canWrite()) {
                        String candidate = new File(m, "XalamProDVR").getAbsolutePath();
                        if (!dirs.contains(candidate)) dirs.add(candidate);
                    }
                }
            }
        } catch (Exception ignored) {}
        return dirs;
    }

    public static File resolveDvrDirectory(Context ctx, String target, String customPath) {
        if (customPath != null && !customPath.trim().isEmpty() && customPath.trim().startsWith("/")) {
            File custom = new File(customPath.trim());
            if (custom.exists() || custom.mkdirs()) return custom;
        }
        if ("usb".equals(target)) {
            List<String> usbDirs = discoverUsbDirs(ctx);
            if (!usbDirs.isEmpty()) {
                File usb = new File(usbDirs.get(0));
                if (usb.exists() || usb.mkdirs()) return usb;
            }
        }
        File base = ctx.getExternalFilesDir(Environment.DIRECTORY_MOVIES);
        if (base == null) base = ctx.getFilesDir();
        File out = new File(base, "XalamProDVR");
        if (!out.exists()) out.mkdirs();
        return out;
    }

    public static JSONArray listRecordings(Context ctx) {
        JSONArray arr = new JSONArray();
        List<File> folders = new ArrayList<>();
        folders.add(resolveDvrDirectory(ctx, "internal", ""));
        for (String usb : discoverUsbDirs(ctx)) {
            folders.add(new File(usb));
        }
        Set<String> seen = new LinkedHashSet<>();
        for (File dir : folders) {
            if (dir == null || !dir.isDirectory()) continue;
            File[] files = dir.listFiles();
            if (files == null) continue;
            for (File f : files) {
                if (!f.isFile()) continue;
                String lower = f.getName().toLowerCase(Locale.US);
                if (!lower.endsWith(".ts") && !lower.endsWith(".mp4") && !lower.endsWith(".mkv")) continue;
                if (!seen.add(f.getAbsolutePath())) continue;
                try {
                    JSONObject item = new JSONObject();
                    item.put("name", f.getName());
                    item.put("filePath", f.getAbsolutePath());
                    item.put("sizeBytes", f.length());
                    item.put("modifiedAt", f.lastModified());
                    item.put("storageTarget", f.getAbsolutePath().contains("/emulated/") ? "internal" : "usb");
                    arr.put(item);
                } catch (Exception ignored) {}
            }
        }
        return arr;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || ACTION_STOP.equals(intent.getAction())) {
            stopRecordingInternal();
            stopSelf();
            return START_NOT_STICKY;
        }

        String url = intent.getStringExtra(EXTRA_URL);
        String channel = intent.getStringExtra(EXTRA_CHANNEL);
        String target = intent.getStringExtra(EXTRA_TARGET);
        String customPath = intent.getStringExtra(EXTRA_CUSTOM_PATH);
        int maxMinutes = intent.getIntExtra(EXTRA_MAX_MINUTES, 120);

        if (url == null || url.trim().isEmpty()) {
            lastError = "URL de flux manquante pour le DVR.";
            stopSelf();
            return START_NOT_STICKY;
        }

        stopRecordingInternal();
        startForegroundNotif(channel != null ? channel : "Xalam Pro DVR");

        File dir = resolveDvrDirectory(this, target != null ? target : "internal", customPath);
        String safeName = (channel != null ? channel : "XalamTV").replaceAll("[^a-zA-Z0-9_-]", "_");
        if (safeName.length() > 32) safeName = safeName.substring(0, 32);
        String stamp = new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date());
        File outFile = new File(dir, "XalamDVR_" + safeName + "_" + stamp + ".ts");

        activeChannel = channel != null ? channel : "Chaîne TV";
        activeFilePath = outFile.getAbsolutePath();
        activeTarget = target != null ? target : "internal";
        bytesWritten = 0L;
        startedAtMs = System.currentTimeMillis();
        lastError = "";
        isRecording.set(true);

        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "XalamPro::DvrWakeLock");
                wakeLock.acquire(Math.max(15, maxMinutes) * 60L * 1000L);
            }
        } catch (Exception ignored) {}

        final long maxDurationMs = Math.max(15, Math.min(360, maxMinutes)) * 60L * 1000L;
        workerThread = new Thread(() -> runRecorder(url, outFile, maxDurationMs), "XalamDvrWorker");
        workerThread.start();
        return START_STICKY;
    }

    private void startForegroundNotif(String channelName) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID,
                "Enregistrement DVR Xalam Pro",
                NotificationManager.IMPORTANCE_LOW
            );
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) nm.createNotificationChannel(ch);
        }
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, CHANNEL_ID)
            : new Notification.Builder(this);
        Notification notif = builder
            .setContentTitle("Xalam Pro DVR · Enregistrement en cours")
            .setContentText(channelName)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setOngoing(true)
            .build();
        startForeground(NOTIF_ID, notif);
    }

    private void runRecorder(String streamUrl, File outFile, long maxDurationMs) {
        try (FileOutputStream fos = new FileOutputStream(outFile)) {
            if (streamUrl.toLowerCase(Locale.US).contains(".m3u8")) {
                recordHlsLoop(streamUrl, fos, maxDurationMs);
            } else {
                recordDirectStream(streamUrl, fos, maxDurationMs);
            }
        } catch (Exception e) {
            if (isRecording.get()) {
                lastError = "Interruption DVR : " + e.getMessage();
            }
        } finally {
            isRecording.set(false);
            releaseWakeLock();
            stopForeground(true);
            stopSelf();
        }
    }

    private void recordDirectStream(String streamUrl, FileOutputStream fos, long maxDurationMs) throws Exception {
        HttpURLConnection conn = openHttp(streamUrl);
        byte[] buf = new byte[16384];
        try (InputStream is = conn.getInputStream()) {
            int n;
            while (isRecording.get() && (System.currentTimeMillis() - startedAtMs) < maxDurationMs && (n = is.read(buf)) != -1) {
                fos.write(buf, 0, n);
                bytesWritten += n;
            }
        } finally {
            conn.disconnect();
        }
    }

    private void recordHlsLoop(String playlistUrl, FileOutputStream fos, long maxDurationMs) throws Exception {
        String mediaPlaylistUrl = resolveVariantPlaylist(playlistUrl);
        LinkedHashSet<String> downloaded = new LinkedHashSet<>();
        byte[] buf = new byte[16384];

        while (isRecording.get() && (System.currentTimeMillis() - startedAtMs) < maxDurationMs) {
            List<String> segments = fetchHlsSegments(mediaPlaylistUrl);
            int fetchedNow = 0;
            for (String segUrl : segments) {
                if (!isRecording.get()) break;
                if (downloaded.contains(segUrl)) continue;
                try {
                    HttpURLConnection c = openHttp(segUrl);
                    try (InputStream is = c.getInputStream()) {
                        int n;
                        while (isRecording.get() && (n = is.read(buf)) != -1) {
                            fos.write(buf, 0, n);
                            bytesWritten += n;
                        }
                    } finally {
                        c.disconnect();
                    }
                    downloaded.add(segUrl);
                    fetchedNow++;
                    if (downloaded.size() > 400) {
                        downloaded.remove(downloaded.iterator().next());
                    }
                } catch (Exception ignored) {}
            }
            try {
                Thread.sleep(fetchedNow > 0 ? 1500L : 2500L);
            } catch (InterruptedException ie) {
                break;
            }
        }
    }

    private String resolveVariantPlaylist(String urlStr) {
        try {
            HttpURLConnection c = openHttp(urlStr);
            try (BufferedReader br = new BufferedReader(new InputStreamReader(c.getInputStream()))) {
                String line;
                String bestUrl = null;
                boolean nextIsVariant = false;
                while ((line = br.readLine()) != null) {
                    line = line.trim();
                    if (line.startsWith("#EXT-X-STREAM-INF")) {
                        nextIsVariant = true;
                    } else if (nextIsVariant && !line.isEmpty() && !line.startsWith("#")) {
                        bestUrl = new URL(new URL(urlStr), line).toString();
                        nextIsVariant = false;
                    }
                }
                if (bestUrl != null) return bestUrl;
            } finally {
                c.disconnect();
            }
        } catch (Exception ignored) {}
        return urlStr;
    }

    private List<String> fetchHlsSegments(String playlistUrl) {
        List<String> list = new ArrayList<>();
        try {
            HttpURLConnection c = openHttp(playlistUrl);
            try (BufferedReader br = new BufferedReader(new InputStreamReader(c.getInputStream()))) {
                String line;
                while ((line = br.readLine()) != null) {
                    line = line.trim();
                    if (line.isEmpty() || line.startsWith("#")) continue;
                    list.add(new URL(new URL(playlistUrl), line).toString());
                }
            } finally {
                c.disconnect();
            }
        } catch (Exception ignored) {}
        return list;
    }

    private HttpURLConnection openHttp(String targetUrl) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(targetUrl).openConnection();
        conn.setConnectTimeout(12000);
        conn.setReadTimeout(15000);
        conn.setInstanceFollowRedirects(true);
        conn.setRequestProperty("User-Agent", "IPTVSmartersPro");
        return conn;
    }

    private void stopRecordingInternal() {
        isRecording.set(false);
        if (workerThread != null) {
            workerThread.interrupt();
            workerThread = null;
        }
        releaseWakeLock();
    }

    private void releaseWakeLock() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Exception ignored) {}
        wakeLock = null;
    }

    @Override
    public void onDestroy() {
        stopRecordingInternal();
        super.onDestroy();
    }
}
`;
  fs.writeFileSync(path.join(javaPkgDir, 'XalamDvrService.java'), dvrServiceJava, 'utf8');

  // 4b-bis. XalamUpdateFileProvider.java (dedicated FileProvider subclass to avoid collision with Capacitor)
  const updateFileProviderJava = `${pkgLine}

import androidx.core.content.FileProvider;

public class XalamUpdateFileProvider extends FileProvider {
}
`;
  fs.writeFileSync(path.join(javaPkgDir, 'XalamUpdateFileProvider.java'), updateFileProviderJava, 'utf8');

  // 4b-ter. XalamAppUpdater.java (In-place Fire TV / Android TV OTA APK downloader, SHA-256 verifier & installer)
  const appUpdaterJava = `${pkgLine}

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.Settings;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;

public class XalamAppUpdater {
    private static final Set<String> ALLOWED_HOSTS = new HashSet<>(Arrays.asList(
        "github.com",
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com",
        "github-releases.githubusercontent.com"
    ));

    private static final AtomicBoolean busy = new AtomicBoolean(false);
    private static volatile String state = "idle";
    private static volatile int progress = 0;
    private static volatile long bytesDownloaded = 0L;
    private static volatile long totalBytes = 0L;
    private static volatile String targetVersionName = "";
    private static volatile String lastError = "";
    private static volatile String downloadedApkPath = "";

    public static JSONObject getAppVersionJson(Context ctx) {
        JSONObject obj = new JSONObject();
        try {
            PackageManager pm = ctx.getPackageManager();
            PackageInfo info = pm.getPackageInfo(ctx.getPackageName(), 0);
            long versionCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? info.getLongVersionCode()
                : info.versionCode;
            obj.put("appId", ctx.getPackageName());
            obj.put("versionCode", versionCode);
            obj.put("versionName", info.versionName != null ? info.versionName : "2.0.0");
        } catch (Exception e) {
            try {
                obj.put("appId", ctx.getPackageName());
                obj.put("versionCode", 1);
                obj.put("versionName", "2.0.0");
            } catch (Exception ignored) {}
        }
        return obj;
    }

    public static boolean canInstallPackages(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true;
        try {
            return ctx.getPackageManager().canRequestPackageInstalls();
        } catch (Exception e) {
            return false;
        }
    }

    public static boolean openInstallPermissionSettings(Context ctx) {
        try {
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                intent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + ctx.getPackageName())
                );
            } else {
                intent = new Intent(Settings.ACTION_SECURITY_SETTINGS);
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(intent);
            return true;
        } catch (Exception e) {
            try {
                Intent fallback = new Intent(Settings.ACTION_SECURITY_SETTINGS);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(fallback);
                return true;
            } catch (Exception ignored) {
                return false;
            }
        }
    }

    public static JSONObject getStatusJson() {
        JSONObject obj = new JSONObject();
        try {
            obj.put("state", state);
            obj.put("progress", progress);
            obj.put("bytesDownloaded", bytesDownloaded);
            obj.put("totalBytes", totalBytes);
            obj.put("versionName", targetVersionName);
            if (lastError != null && !lastError.isEmpty()) {
                obj.put("error", lastError);
            }
        } catch (Exception ignored) {}
        return obj;
    }

    private static boolean isAllowedGithubHttpsUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) return false;
        try {
            URL u = new URL(rawUrl.trim());
            if (!"https".equalsIgnoreCase(u.getProtocol())) return false;
            String host = u.getHost() != null ? u.getHost().toLowerCase(Locale.US) : "";
            return ALLOWED_HOSTS.contains(host);
        } catch (Exception e) {
            return false;
        }
    }

    private static File resolveUpdateFile(Context ctx) {
        File extDownloads = ctx.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        File baseDir = extDownloads != null
            ? new File(extDownloads, "xalam-updates")
            : new File(ctx.getCacheDir(), "xalam-updates");
        if (!baseDir.exists()) baseDir.mkdirs();
        return new File(baseDir, "Xalam-Pro-Update.apk");
    }

    public static JSONObject startDownloadAndInstall(
        Context ctx,
        String apkUrl,
        String expectedSha256,
        String versionName
    ) {
        if (!isAllowedGithubHttpsUrl(apkUrl)) {
            state = "error";
            lastError = "Lien de mise à jour refusé : seuls les APK HTTPS provenant de GitHub sont autorisés.";
            return getStatusJson();
        }
        if (!busy.compareAndSet(false, true)) {
            return getStatusJson();
        }

        final Context appCtx = ctx.getApplicationContext();
        targetVersionName = versionName != null ? versionName : "";
        state = "downloading";
        progress = 0;
        bytesDownloaded = 0L;
        totalBytes = 0L;
        lastError = "";
        downloadedApkPath = "";

        new Thread(() -> {
            File outFile = resolveUpdateFile(appCtx);
            try {
                HttpURLConnection conn = openValidatedGithubConnection(apkUrl);
                int code = conn.getResponseCode();
                if (code < 200 || code >= 300) {
                    throw new Exception("GitHub a répondu avec le code HTTP " + code);
                }

                long contentLength = conn.getContentLengthLong();
                totalBytes = Math.max(0L, contentLength);
                MessageDigest digest = MessageDigest.getInstance("SHA-256");

                if (outFile.exists()) outFile.delete();
                byte[] buf = new byte[32768];
                try (InputStream is = conn.getInputStream(); FileOutputStream fos = new FileOutputStream(outFile)) {
                    int n;
                    while ((n = is.read(buf)) != -1) {
                        fos.write(buf, 0, n);
                        digest.update(buf, 0, n);
                        bytesDownloaded += n;
                        if (totalBytes > 0L) {
                            progress = (int) Math.min(99L, (bytesDownloaded * 100L) / totalBytes);
                        }
                    }
                    fos.flush();
                } finally {
                    conn.disconnect();
                }

                if (bytesDownloaded < 100_000L) {
                    outFile.delete();
                    throw new Exception("Fichier APK téléchargé incomplet.");
                }

                state = "verifying";
                progress = 100;

                if (expectedSha256 != null && expectedSha256.trim().length() == 64) {
                    byte[] hashBytes = digest.digest();
                    StringBuilder hex = new StringBuilder(64);
                    for (byte b : hashBytes) {
                        hex.append(String.format(Locale.US, "%02x", b));
                    }
                    if (!hex.toString().equalsIgnoreCase(expectedSha256.trim())) {
                        outFile.delete();
                        throw new Exception("Vérification SHA-256 échouée : fichier corrompu.");
                    }
                }

                downloadedApkPath = outFile.getAbsolutePath();

                if (!canInstallPackages(appCtx)) {
                    state = "permission_required";
                    openInstallPermissionSettings(appCtx);
                } else {
                    state = "installing";
                    if (!launchInstaller(appCtx, outFile)) {
                        state = "error";
                        lastError = "Impossible d'ouvrir l'installateur Android TV.";
                    }
                }
            } catch (Exception e) {
                state = "error";
                lastError = e.getMessage() != null ? e.getMessage() : "Échec du téléchargement de la mise à jour.";
            } finally {
                busy.set(false);
            }
        }, "XalamAppUpdaterWorker").start();

        return getStatusJson();
    }

    public static JSONObject installDownloadedApk(Context ctx) {
        Context appCtx = ctx.getApplicationContext();
        File apkFile = downloadedApkPath != null && !downloadedApkPath.isEmpty()
            ? new File(downloadedApkPath)
            : resolveUpdateFile(appCtx);
        if (!apkFile.exists() || apkFile.length() < 100_000L) {
            state = "error";
            lastError = "Aucun APK téléchargé trouvé. Relancez le téléchargement.";
            return getStatusJson();
        }
        if (!canInstallPackages(appCtx)) {
            state = "permission_required";
            openInstallPermissionSettings(appCtx);
            return getStatusJson();
        }
        state = "installing";
        lastError = "";
        if (!launchInstaller(appCtx, apkFile)) {
            state = "error";
            lastError = "Impossible d'ouvrir l'installateur Android TV.";
        }
        return getStatusJson();
    }

    private static HttpURLConnection openValidatedGithubConnection(String startUrl) throws Exception {
        String current = startUrl;
        for (int hops = 0; hops < 6; hops++) {
            if (!isAllowedGithubHttpsUrl(current)) {
                throw new Exception("Redirection bloquée hors de GitHub.");
            }
            HttpURLConnection conn = (HttpURLConnection) new URL(current).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            conn.setRequestProperty("User-Agent", "XalamPro-TV-Updater/2.0");
            int status = conn.getResponseCode();
            if (status == HttpURLConnection.HTTP_MOVED_PERM ||
                status == HttpURLConnection.HTTP_MOVED_TEMP ||
                status == HttpURLConnection.HTTP_SEE_OTHER ||
                status == 307 || status == 308) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.trim().isEmpty()) {
                    throw new Exception("Redirection GitHub vide.");
                }
                current = new URL(new URL(current), location).toString();
                continue;
            }
            return conn;
        }
        throw new Exception("Trop de redirections lors du téléchargement GitHub.");
    }

    private static boolean launchInstaller(Context ctx, File apkFile) {
        try {
            Uri contentUri = XalamUpdateFileProvider.getUriForFile(
                ctx,
                ctx.getPackageName() + ".xalamupdater",
                apkFile
            );
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(contentUri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(intent);
            return true;
        } catch (Exception e) {
            return false;
        }
    }
}
`;
  fs.writeFileSync(path.join(javaPkgDir, 'XalamAppUpdater.java'), appUpdaterJava, 'utf8');

  // 4c. XalamNativeBridge.java (WebView JavascriptInterface -> window.XalamAndroidNative)
  const nativeBridgeJava = `${pkgLine}

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.text.InputType;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.EditText;
import android.widget.LinearLayout;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.GZIPInputStream;
import org.json.JSONArray;
import org.json.JSONObject;

public class XalamNativeBridge {
    private final Activity activity;
    private final Context context;
    private final WebView webView;
    private final ExecutorService httpPool = Executors.newFixedThreadPool(4);
    private final ConcurrentHashMap<String, String> httpResults = new ConcurrentHashMap<>();

    public XalamNativeBridge(Activity activity, WebView webView) {
        this.activity = activity;
        this.context = activity;
        this.webView = webView;
    }

    @JavascriptInterface
    public String getCapabilitiesJson() {
        JSONObject obj = new JSONObject();
        try {
            obj.put("isApk", true);
            obj.put("exoPlayer", true);
            obj.put("hardwareDecode", true);
            obj.put("dvrInternal", true);
            obj.put("dvrUsb", true);
            obj.put("dvrNas", true);
            obj.put("externalPlayer", true);
            obj.put("inAppUpdater", true);
            obj.put("androidApi", Build.VERSION.SDK_INT);
            JSONObject ver = XalamAppUpdater.getAppVersionJson(context);
            obj.put("versionCode", ver.optLong("versionCode", 1L));
            obj.put("versionName", ver.optString("versionName", "2.0.0"));
            JSONArray usbArr = new JSONArray();
            List<String> usbs = XalamDvrService.discoverUsbDirs(context);
            for (String p : usbs) usbArr.put(p);
            obj.put("usbPaths", usbArr);
        } catch (Exception ignored) {}
        return obj.toString();
    }

    @JavascriptInterface
    public String getAppVersionJson() {
        return XalamAppUpdater.getAppVersionJson(context).toString();
    }

    @JavascriptInterface
    public boolean canInstallApkUpdates() {
        return XalamAppUpdater.canInstallPackages(context);
    }

    @JavascriptInterface
    public boolean openInstallPermissionSettings() {
        return XalamAppUpdater.openInstallPermissionSettings(context);
    }

    @JavascriptInterface
    public String startApkUpdate(String apkUrl, String expectedSha256, String versionName) {
        return XalamAppUpdater.startDownloadAndInstall(context, apkUrl, expectedSha256, versionName).toString();
    }

    @JavascriptInterface
    public String getApkUpdateStatusJson() {
        return XalamAppUpdater.getStatusJson().toString();
    }

    @JavascriptInterface
    public String installDownloadedApk() {
        return XalamAppUpdater.installDownloadedApk(context).toString();
    }

    private String executeXtreamHttp(String method, String targetUrl, String formBody, String userAgent) {
        JSONObject out = new JSONObject();
        try {
            if (targetUrl == null || (!targetUrl.startsWith("http://") && !targetUrl.startsWith("https://"))) {
                out.put("status", 0);
                out.put("body", "");
                out.put("error", "URL HTTP/HTTPS invalide");
                return out.toString();
            }
            String ua = (userAgent != null && !userAgent.trim().isEmpty())
                ? userAgent.trim()
                : "IPTVSmartersPro";
            String currentUrl = targetUrl.trim();
            String currentMethod = "POST".equalsIgnoreCase(method) ? "POST" : "GET";
            HttpURLConnection conn = null;
            int status = 0;

            for (int hop = 0; hop < 6; hop++) {
                conn = (HttpURLConnection) new URL(currentUrl).openConnection();
                conn.setRequestMethod(currentMethod);
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(12000);
                conn.setReadTimeout(45000);
                conn.setRequestProperty("User-Agent", ua);
                conn.setRequestProperty("Accept", "*/*");
                conn.setRequestProperty("Accept-Encoding", "gzip");
                if ("POST".equals(currentMethod) && formBody != null) {
                    byte[] payload = formBody.getBytes(StandardCharsets.UTF_8);
                    conn.setDoOutput(true);
                    conn.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
                    conn.setFixedLengthStreamingMode(payload.length);
                    try (OutputStream os = conn.getOutputStream()) {
                        os.write(payload);
                    }
                }
                status = conn.getResponseCode();
                if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                    String loc = conn.getHeaderField("Location");
                    conn.disconnect();
                    if (loc == null || loc.trim().isEmpty()) break;
                    currentUrl = new URL(new URL(currentUrl), loc.trim()).toString();
                    if (status == 301 || status == 302 || status == 303) {
                        currentMethod = "GET";
                    }
                    continue;
                }
                break;
            }

            String body = "";
            if (conn != null) {
                InputStream rawStream = null;
                InputStream decodedStream = null;
                try {
                    rawStream = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
                    if (rawStream != null) {
                        String encoding = conn.getContentEncoding();
                        decodedStream = (encoding != null && encoding.toLowerCase().contains("gzip"))
                            ? new GZIPInputStream(rawStream)
                            : rawStream;
                        ByteArrayOutputStream baos = new ByteArrayOutputStream();
                        byte[] buf = new byte[16384];
                        int total = 0;
                        int maxBytes = 24 * 1024 * 1024;
                        int n;
                        while ((n = decodedStream.read(buf)) != -1) {
                            total += n;
                            if (total > maxBytes) throw new java.io.IOException("Liste trop volumineuse");
                            baos.write(buf, 0, n);
                        }
                        body = baos.toString("UTF-8");
                    }
                } finally {
                    try { if (decodedStream != null) decodedStream.close(); } catch (Exception ignored) {}
                    try { if (rawStream != null && rawStream != decodedStream) rawStream.close(); } catch (Exception ignored) {}
                    conn.disconnect();
                }
            }

            out.put("status", status);
            out.put("body", body);
            out.put("finalUrl", currentUrl);
            return out.toString();
        } catch (Exception e) {
            try {
                out.put("status", 0);
                out.put("body", "");
                out.put("error", e.getMessage() != null ? e.getMessage() : "Erreur réseau");
            } catch (Exception ignored) {}
            return out.toString();
        }
    }

    @JavascriptInterface
    public String xtreamHttpGet(String targetUrl, String userAgent) {
        return executeXtreamHttp("GET", targetUrl, null, userAgent);
    }

    @JavascriptInterface
    public String xtreamHttpPost(String targetUrl, String formBody, String userAgent) {
        return executeXtreamHttp("POST", targetUrl, formBody, userAgent);
    }

    /** Same request in the background; the page collects the answer with xtreamHttpTake. */
    @JavascriptInterface
    public boolean xtreamHttpStart(String id, String method, String targetUrl, String formBody, String userAgent) {
        if (id == null || id.isEmpty()) return false;
        try {
            httpPool.execute(() -> {
                String result;
                try {
                    result = executeXtreamHttp(method, targetUrl, formBody, userAgent);
                } catch (Throwable t) {
                    // Includes running out of memory on a 1 GB stick
                    result = "{\\"status\\":0,\\"body\\":\\"\\",\\"error\\":\\"Liste trop volumineuse\\"}";
                }
                httpResults.put(id, result);
            });
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public String xtreamHttpTake(String id) {
        String result = id != null ? httpResults.remove(id) : null;
        return result != null ? result : "";
    }

    @JavascriptInterface
    public boolean setImmersiveFullscreen(final boolean enabled) {
        if (activity == null) return false;
        activity.runOnUiThread(() -> {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    WindowInsetsController controller = activity.getWindow().getInsetsController();
                    if (controller != null) {
                        if (enabled) {
                            controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                            controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                        } else {
                            controller.show(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                        }
                    }
                } else {
                    View decor = activity.getWindow().getDecorView();
                    if (enabled) {
                        decor.setSystemUiVisibility(
                            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                                | View.SYSTEM_UI_FLAG_FULLSCREEN
                                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        );
                    } else {
                        decor.setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
                    }
                }
            } catch (Exception ignored) {}
        });
        return true;
    }

    @JavascriptInterface
    public boolean openExoPlayer(
        String url,
        String title,
        String bufferPreset,
        String preferredAudioLang,
        boolean hardwareDecode
    ) {
        return openExoPlayerWithUa(url, title, bufferPreset, preferredAudioLang, hardwareDecode, "IPTVSmartersPro");
    }

    @JavascriptInterface
    public boolean openExoPlayerWithUa(
        String url,
        String title,
        String bufferPreset,
        String preferredAudioLang,
        boolean hardwareDecode,
        String userAgent
    ) {
        try {
            Intent intent = new Intent(context, XalamNativePlayerActivity.class);
            intent.putExtra(XalamNativePlayerActivity.EXTRA_URL, url);
            intent.putExtra(XalamNativePlayerActivity.EXTRA_TITLE, title);
            intent.putExtra(XalamNativePlayerActivity.EXTRA_BUFFER, bufferPreset);
            intent.putExtra(XalamNativePlayerActivity.EXTRA_AUDIO_LANG, preferredAudioLang);
            intent.putExtra(XalamNativePlayerActivity.EXTRA_HW_DECODE, hardwareDecode);
            intent.putExtra(XalamNativePlayerActivity.EXTRA_USER_AGENT, userAgent);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean openExternalPlayer(String url, String title) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(Uri.parse(url), "video/*");
            intent.putExtra("title", title);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            Intent chooser = Intent.createChooser(intent, "Ouvrir avec un lecteur externe");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(chooser);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public String startDvrRecording(
        String url,
        String channelName,
        String storageTarget,
        String customPath,
        int maxMinutes
    ) {
        try {
            Intent intent = new Intent(context, XalamDvrService.class);
            intent.setAction(XalamDvrService.ACTION_START);
            intent.putExtra(XalamDvrService.EXTRA_URL, url);
            intent.putExtra(XalamDvrService.EXTRA_CHANNEL, channelName);
            intent.putExtra(XalamDvrService.EXTRA_TARGET, storageTarget);
            intent.putExtra(XalamDvrService.EXTRA_CUSTOM_PATH, customPath);
            intent.putExtra(XalamDvrService.EXTRA_MAX_MINUTES, maxMinutes);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent);
            } else {
                context.startService(intent);
            }
            JSONObject resp = XalamDvrService.getStatusJson();
            resp.put("ok", true);
            resp.put("recording", true);
            return resp.toString();
        } catch (Exception e) {
            JSONObject err = new JSONObject();
            try {
                err.put("ok", false);
                err.put("error", e.getMessage());
            } catch (Exception ignored) {}
            return err.toString();
        }
    }

    @JavascriptInterface
    public String stopDvrRecording() {
        try {
            Intent intent = new Intent(context, XalamDvrService.class);
            intent.setAction(XalamDvrService.ACTION_STOP);
            context.startService(intent);
        } catch (Exception ignored) {}
        return XalamDvrService.getStatusJson().toString();
    }

    @JavascriptInterface
    public String getDvrStatusJson() {
        return XalamDvrService.getStatusJson().toString();
    }

    @JavascriptInterface
    public String listDvrRecordingsJson() {
        return XalamDvrService.listRecordings(context).toString();
    }

    @JavascriptInterface
    public boolean playLocalRecording(String filePath, String title) {
        return openExoPlayer(filePath, title, "balanced", "auto", true);
    }

    @JavascriptInterface
    public boolean deleteRecording(String filePath) {
        try {
            // Only our own recordings, whatever the page asks for
            File f = new File(filePath).getCanonicalFile();
            return f.isFile() && f.getName().startsWith("XalamDVR_") && f.getName().endsWith(".ts") && f.delete();
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean showSoftKeyboard(final float normX, final float normY) {
        if (activity == null || webView == null) return false;
        activity.runOnUiThread(() -> {
            try {
                webView.setFocusable(true);
                webView.setFocusableInTouchMode(true);
                webView.requestFocus();
                float px = Math.max(4f, Math.min(webView.getWidth() - 4f, webView.getWidth() * normX));
                float py = Math.max(4f, Math.min(webView.getHeight() - 4f, webView.getHeight() * normY));
                long now = SystemClock.uptimeMillis();
                MotionEvent down = MotionEvent.obtain(now, now, MotionEvent.ACTION_DOWN, px, py, 0);
                MotionEvent up = MotionEvent.obtain(now, now + 25, MotionEvent.ACTION_UP, px, py, 0);
                webView.dispatchTouchEvent(down);
                webView.dispatchTouchEvent(up);
                down.recycle();
                up.recycle();
                webView.postDelayed(() -> {
                    InputMethodManager imm = (InputMethodManager) activity.getSystemService(Context.INPUT_METHOD_SERVICE);
                    if (imm != null) {
                        imm.showSoftInput(webView, InputMethodManager.SHOW_FORCED);
                    }
                }, 70);
            } catch (Exception ignored) {}
        });
        return true;
    }

    @JavascriptInterface
    public boolean openTvTextInput(final String label, final String currentValue, final String inputKind) {
        if (activity == null || webView == null) return false;
        activity.runOnUiThread(() -> {
            try {
                final EditText editText = new EditText(activity);
                editText.setSingleLine(true);
                editText.setTextColor(Color.WHITE);
                editText.setHintTextColor(Color.parseColor("#9699A0"));
                editText.setBackgroundColor(Color.parseColor("#181B22"));
                int pad = (int) (14 * activity.getResources().getDisplayMetrics().density);
                editText.setPadding(pad, pad, pad, pad);

                String safeKind = inputKind != null ? inputKind.toLowerCase() : "text";
                if ("number".equals(safeKind)) {
                    editText.setInputType(InputType.TYPE_CLASS_NUMBER);
                } else if ("url".equals(safeKind)) {
                    editText.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
                } else if ("email".equals(safeKind)) {
                    editText.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
                } else if ("password".equals(safeKind)) {
                    // Visible password mode prevents Fire TV autocorrect/autocaps while staying readable on TV
                    editText.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
                } else {
                    editText.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
                }

                editText.setImeOptions(EditorInfo.IME_ACTION_DONE | EditorInfo.IME_FLAG_NO_EXTRACT_UI);
                String initial = currentValue != null ? currentValue : "";
                editText.setText(initial);
                editText.setSelection(initial.length());

                LinearLayout container = new LinearLayout(activity);
                container.setOrientation(LinearLayout.VERTICAL);
                container.setPadding(pad * 2, pad, pad * 2, pad);
                container.addView(editText);

                String dialogTitle = (label != null && !label.trim().isEmpty()) ? label.trim() : "Saisie télécommande TV";

                final AlertDialog dialog = new AlertDialog.Builder(activity, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                    .setTitle(dialogTitle)
                    .setView(container)
                    .setPositiveButton("Valider", (d, which) -> {
                        String result = editText.getText() != null ? editText.getText().toString() : "";
                        hideIme(editText);
                        deliverNativeInputResult(result);
                    })
                    .setNegativeButton("Annuler", (d, which) -> {
                        hideIme(editText);
                        deliverNativeInputCancel();
                    })
                    .create();

                editText.setOnEditorActionListener((v, actionId, event) -> {
                    if (actionId == EditorInfo.IME_ACTION_DONE || actionId == EditorInfo.IME_ACTION_GO || actionId == EditorInfo.IME_ACTION_SEARCH) {
                        String result = editText.getText() != null ? editText.getText().toString() : "";
                        hideIme(editText);
                        dialog.dismiss();
                        deliverNativeInputResult(result);
                        return true;
                    }
                    return false;
                });

                dialog.setOnCancelListener(d -> {
                    hideIme(editText);
                    deliverNativeInputCancel();
                });

                dialog.setOnShowListener(d -> {
                    editText.requestFocus();
                    editText.postDelayed(() -> {
                        InputMethodManager imm = (InputMethodManager) activity.getSystemService(Context.INPUT_METHOD_SERVICE);
                        if (imm != null) {
                            imm.showSoftInput(editText, InputMethodManager.SHOW_FORCED);
                        }
                    }, 100);
                });

                if (dialog.getWindow() != null) {
                    dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE);
                }
                dialog.show();
            } catch (Exception e) {
                deliverNativeInputCancel();
            }
        });
        return true;
    }

    private void hideIme(EditText editText) {
        try {
            InputMethodManager imm = (InputMethodManager) activity.getSystemService(Context.INPUT_METHOD_SERVICE);
            if (imm != null) {
                imm.hideSoftInputFromWindow(editText.getWindowToken(), 0);
            }
        } catch (Exception ignored) {}
    }

    private void deliverNativeInputResult(final String value) {
        if (webView == null) return;
        final String quoted = JSONObject.quote(value != null ? value : "");
        webView.post(() -> {
            webView.requestFocus();
            webView.evaluateJavascript(
                "(function(){ if (window.__XALAM_NATIVE_INPUT_RESULT__) window.__XALAM_NATIVE_INPUT_RESULT__(" + quoted + "); })()",
                null
            );
        });
    }

    private void deliverNativeInputCancel() {
        if (webView == null) return;
        webView.post(() -> {
            webView.requestFocus();
            webView.evaluateJavascript(
                "(function(){ if (window.__XALAM_NATIVE_INPUT_CANCEL__) window.__XALAM_NATIVE_INPUT_CANCEL__(); })()",
                null
            );
        });
    }
}
`;
  fs.writeFileSync(path.join(javaPkgDir, 'XalamNativeBridge.java'), nativeBridgeJava, 'utf8');

  // 4d. MainActivity.java wired with XalamNativeBridge + Android Share Sheet ("Partager vers Xalam Cast")
  const fireTvMainActivity = `${pkgLine}

import android.content.Intent;
import android.graphics.Rect;
import android.net.Uri;
import android.os.Bundle;
import android.view.KeyCharacterMap;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class MainActivity extends BridgeActivity {
    private boolean nativeBridgeAttached = false;
    private String pendingSharedUrl = null;
    private String pendingSharedTitle = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Empêche la mise en veille de la Fire TV pendant un match en direct
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        extractShareIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        extractShareIntent(intent);
        deliverPendingShareToWebView();
    }

    private void extractShareIntent(Intent intent) {
        if (intent == null) return;
        if (Intent.ACTION_SEND.equals(intent.getAction()) && "text/plain".equals(intent.getType())) {
            String sharedText = intent.getStringExtra(Intent.EXTRA_TEXT);
            String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
            if (sharedText != null && !sharedText.trim().isEmpty()) {
                Matcher m = Pattern.compile("https?://\\\\S+").matcher(sharedText);
                pendingSharedUrl = m.find() ? m.group() : sharedText.trim();
                pendingSharedTitle = subject != null ? subject.trim() : "";
            }
        }
    }

    private void deliverPendingShareToWebView() {
        if (pendingSharedUrl == null || this.bridge == null || this.bridge.getWebView() == null) return;
        final String shareUrl = pendingSharedUrl;
        final String shareTitle = pendingSharedTitle != null ? pendingSharedTitle : "";
        pendingSharedUrl = null;
        pendingSharedTitle = null;
        WebView webView = this.bridge.getWebView();
        webView.postDelayed(() -> {
            String base = webView.getUrl();
            if (base == null || base.isEmpty()) return;
            String cleanBase = base.split("\\\\?")[0];
            String target = cleanBase + "?shareUrl=" + Uri.encode(shareUrl)
                + (shareTitle.isEmpty() ? "" : "&shareTitle=" + Uri.encode(shareTitle));
            webView.loadUrl(target);
        }, 450);
    }

    private boolean isSoftKeyboardVisible() {
        try {
            View decorView = getWindow().getDecorView();
            Rect r = new Rect();
            decorView.getWindowVisibleDisplayFrame(r);
            int screenHeight = decorView.getRootView().getHeight();
            if (screenHeight <= 0) return false;
            int keypadHeight = screenHeight - r.bottom;
            return keypadHeight > screenHeight * 0.15;
        } catch (Exception e) {
            return false;
        }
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
            if (!nativeBridgeAttached) {
                webView.addJavascriptInterface(new XalamNativeBridge(this, webView), "XalamAndroidNative");
                nativeBridgeAttached = true;
            }
            webView.setFocusable(true);
            webView.setFocusableInTouchMode(true);
            webView.requestFocus();
            deliverPendingShareToWebView();
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().requestFocus();
        }
        notifyPage("xalam:app-resume");
    }

    // Home button or native player: stop the sound and free the stream until we come back
    @Override
    public void onPause() {
        notifyPage("xalam:app-pause");
        super.onPause();
    }

    private void notifyPage(String eventName) {
        if (this.bridge == null || this.bridge.getWebView() == null) return;
        this.bridge.getWebView().evaluateJavascript("window.dispatchEvent(new Event('" + eventName + "'))", null);
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        // Ne jamais intercepter la télécommande quand le clavier système Fire TV est ouvert
        if (isSoftKeyboardVisible()) {
            return super.dispatchKeyEvent(event);
        }
        int keyCode = event.getKeyCode();
        if (keyCode == KeyEvent.KEYCODE_BACK && event.getAction() == KeyEvent.ACTION_UP) {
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
        String mappedKey = null;
        if (keyCode == KeyEvent.KEYCODE_DPAD_UP) mappedKey = "ArrowUp";
        else if (keyCode == KeyEvent.KEYCODE_DPAD_DOWN) mappedKey = "ArrowDown";
        else if (keyCode == KeyEvent.KEYCODE_DPAD_LEFT) mappedKey = "ArrowLeft";
        else if (keyCode == KeyEvent.KEYCODE_DPAD_RIGHT) mappedKey = "ArrowRight";
        else if (keyCode == KeyEvent.KEYCODE_DPAD_CENTER) mappedKey = "Select";
        else if (
            (keyCode == KeyEvent.KEYCODE_ENTER || keyCode == KeyEvent.KEYCODE_NUMPAD_ENTER) &&
            event.getDeviceId() != KeyCharacterMap.VIRTUAL_KEYBOARD
        ) {
            mappedKey = "Select";
        }
        if (mappedKey != null && this.bridge != null && this.bridge.getWebView() != null) {
            if (event.getAction() == KeyEvent.ACTION_DOWN) {
                final String jsKey = mappedKey;
                WebView webView = this.bridge.getWebView();
                webView.evaluateJavascript(
                    "(function(){ return window.__XALAM_DPAD__ ? window.__XALAM_DPAD__('" + jsKey + "') : false; })()",
                    null
                );
            }
            return true;
        }
        return super.dispatchKeyEvent(event);
    }
}
`;
  fs.writeFileSync(mainActivityPath, fireTvMainActivity, 'utf8');
  console.log(
    `✓ Classes natives APK générées (ExoPlayer matériel Media3 + Service DVR USB/Interne + Pont JS) dans ${path.relative(rootDir, javaPkgDir)}`
  );
}
