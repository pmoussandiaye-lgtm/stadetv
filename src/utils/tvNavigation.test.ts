import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findNextSpatialCandidate,
  isTvSelectKey,
  resolveTvKeyDirection,
  type SpatialCandidate,
} from './tvNavigation';

function box(id: string, left: number, top: number, width: number, height: number): SpatialCandidate {
  return {
    id,
    rect: { left, top, right: left + width, bottom: top + height },
  };
}

test('Spatial D-pad navigates Cast TV modal between header Fermer, tabs, main action, and footer Fermer', () => {
  const headerClose = box('header-close', 920, 70, 90, 32);
  const tabTv = box('tab-tv', 380, 124, 320, 44);
  const tabPhone = box('tab-phone', 700, 124, 320, 44);
  const startBtn = box('start-tv', 580, 360, 240, 44);
  const footerClose = box('footer-close', 920, 740, 90, 36);
  const all = [headerClose, tabTv, tabPhone, startBtn, footerClose];
  const others = (id: string) => all.filter((c) => c.id !== id);

  // Start button -> Up reaches Tab TV, Down reaches Footer Fermer
  assert.equal(findNextSpatialCandidate(startBtn.rect, others('start-tv'), 'up'), 'tab-tv');
  assert.equal(findNextSpatialCandidate(startBtn.rect, others('start-tv'), 'down'), 'footer-close');

  // Tabs -> Left/Right switches tabs, Up reaches top-right Fermer, Down reaches Start button
  assert.equal(findNextSpatialCandidate(tabTv.rect, others('tab-tv'), 'right'), 'tab-phone');
  assert.equal(findNextSpatialCandidate(tabPhone.rect, others('tab-phone'), 'left'), 'tab-tv');
  assert.equal(findNextSpatialCandidate(tabTv.rect, others('tab-tv'), 'up'), 'header-close');
  assert.equal(findNextSpatialCandidate(tabPhone.rect, others('tab-phone'), 'up'), 'header-close');
  assert.equal(findNextSpatialCandidate(tabTv.rect, others('tab-tv'), 'down'), 'start-tv');

  // Header Fermer -> Down reaches Tab Phone (right below it)
  assert.equal(findNextSpatialCandidate(headerClose.rect, others('header-close'), 'down'), 'tab-phone');

  // Footer Fermer -> Up returns to Start button
  assert.equal(findNextSpatialCandidate(footerClose.rect, others('footer-close'), 'up'), 'start-tv');
});

test('Spatial D-pad navigates horizontal Settings tab bar and enters settings cards cleanly', () => {
  const closeTop = box('close-top', 1020, 70, 90, 40);
  const tab1 = box('tab-player', 300, 150, 110, 34);
  const tab2 = box('tab-theme', 430, 150, 70, 34);
  const tab3 = box('tab-apk', 520, 150, 130, 34);
  const opt1 = box('opt-fast', 300, 220, 140, 68);
  const opt2 = box('opt-balanced', 460, 220, 140, 68);
  const opt3 = box('opt-stable', 620, 220, 140, 68);
  const all = [closeTop, tab1, tab2, tab3, opt1, opt2, opt3];
  const others = (id: string) => all.filter((c) => c.id !== id);

  assert.equal(findNextSpatialCandidate(tab1.rect, others('tab-player'), 'right'), 'tab-theme');
  assert.equal(findNextSpatialCandidate(tab2.rect, others('tab-theme'), 'right'), 'tab-apk');
  assert.equal(findNextSpatialCandidate(tab3.rect, others('tab-apk'), 'left'), 'tab-theme');
  assert.equal(findNextSpatialCandidate(tab1.rect, others('tab-player'), 'down'), 'opt-fast');
  assert.equal(findNextSpatialCandidate(opt1.rect, others('opt-fast'), 'right'), 'opt-balanced');
  assert.equal(findNextSpatialCandidate(opt2.rect, others('opt-balanced'), 'right'), 'opt-stable');
  assert.equal(findNextSpatialCandidate(opt1.rect, others('opt-fast'), 'up'), 'tab-player');
  assert.equal(findNextSpatialCandidate(tab2.rect, others('tab-theme'), 'up'), 'close-top');
});

test('Spatial D-pad navigates Watch Together fullscreen top and bottom control bars', () => {
  const copyBtn = box('copy', 920, 12, 120, 40);
  const whatsappBtn = box('whatsapp', 1050, 12, 95, 40);
  const changeBtn = box('change', 1155, 12, 95, 40);
  const quitBtn = box('quit', 1260, 12, 95, 40);
  const playBtn = box('play', 16, 845, 95, 40);
  const back15Btn = box('back15', 120, 845, 75, 40);
  const fwd15Btn = box('fwd15', 205, 845, 75, 40);
  const muteBtn = box('mute', 360, 845, 80, 40);
  const all = [copyBtn, whatsappBtn, changeBtn, quitBtn, playBtn, back15Btn, fwd15Btn, muteBtn];
  const others = (id: string) => all.filter((c) => c.id !== id);

  assert.equal(findNextSpatialCandidate(playBtn.rect, others('play'), 'right'), 'back15');
  assert.equal(findNextSpatialCandidate(back15Btn.rect, others('back15'), 'right'), 'fwd15');
  assert.equal(findNextSpatialCandidate(fwd15Btn.rect, others('fwd15'), 'right'), 'mute');
  assert.equal(findNextSpatialCandidate(playBtn.rect, others('play'), 'up'), 'copy');
  assert.equal(findNextSpatialCandidate(copyBtn.rect, others('copy'), 'right'), 'whatsapp');
  assert.equal(findNextSpatialCandidate(changeBtn.rect, others('change'), 'right'), 'quit');
  assert.equal(findNextSpatialCandidate(quitBtn.rect, others('quit'), 'down'), 'mute');
});

test('Spatial D-pad navigates WelcomeScreen header buttons, blocks 01 & 02, and promo cards', () => {
  const castBtn = box('cast', 900, 8, 86, 32);
  const watchBtn = box('watch', 994, 8, 96, 32);
  const settingsBtn = box('settings', 1098, 8, 108, 32);
  const themeBtn = box('theme', 1214, 8, 88, 32);
  const openAppBtn = box('open-app', 240, 480, 400, 44);
  const xtreamBtn = box('xtream-connect', 720, 480, 400, 44);
  const promo1 = box('promo-semetrique', 240, 680, 260, 36);
  const all = [castBtn, watchBtn, settingsBtn, themeBtn, openAppBtn, xtreamBtn, promo1];
  const others = (id: string) => all.filter((c) => c.id !== id);

  assert.equal(findNextSpatialCandidate(openAppBtn.rect, others('open-app'), 'up'), 'cast');
  assert.equal(findNextSpatialCandidate(castBtn.rect, others('cast'), 'right'), 'watch');
  assert.equal(findNextSpatialCandidate(watchBtn.rect, others('watch'), 'right'), 'settings');
  assert.equal(findNextSpatialCandidate(settingsBtn.rect, others('settings'), 'right'), 'theme');
  assert.equal(findNextSpatialCandidate(openAppBtn.rect, others('open-app'), 'right'), 'xtream-connect');
  assert.equal(findNextSpatialCandidate(openAppBtn.rect, others('open-app'), 'down'), 'promo-semetrique');
});

test('Spatial D-pad navigates Smarters Pro 2-column Settings sidebar and right option grid cleanly', () => {
  const navPlayer = box('nav-player', 180, 140, 220, 48);
  const navTheme = box('nav-theme', 180, 196, 220, 48);
  const navBackup = box('nav-backup', 180, 520, 220, 48);
  const navClose = box('nav-close', 180, 620, 220, 48);
  const optDark = box('opt-dark', 430, 160, 240, 74);
  const optLight = box('opt-light', 686, 160, 240, 74);
  const all = [navPlayer, navTheme, navBackup, navClose, optDark, optLight];
  const others = (id: string) => all.filter((c) => c.id !== id);

  // Down/Up steps cleanly through sidebar
  assert.equal(findNextSpatialCandidate(navPlayer.rect, others('nav-player'), 'down'), 'nav-theme');
  assert.equal(findNextSpatialCandidate(navTheme.rect, others('nav-theme'), 'up'), 'nav-player');

  // Right from sidebar enters right panel (even from lower sidebar item when panel is shorter)
  assert.equal(findNextSpatialCandidate(navTheme.rect, others('nav-theme'), 'right'), 'opt-dark');
  assert.equal(findNextSpatialCandidate(navBackup.rect, others('nav-backup'), 'right'), 'opt-dark');

  // Left from right panel returns to sidebar
  assert.equal(findNextSpatialCandidate(optLight.rect, others('opt-light'), 'left'), 'opt-dark');
  assert.equal(findNextSpatialCandidate(optDark.rect, others('opt-dark'), 'left'), 'nav-theme');
});

test('TV remote key resolvers cover Fire TV, Android TV, Silk, Tizen, WebOS, and standard browsers', () => {
  assert.equal(resolveTvKeyDirection('ArrowUp'), 'up');
  assert.equal(resolveTvKeyDirection('ArrowDown'), 'down');
  assert.equal(resolveTvKeyDirection('ArrowLeft'), 'left');
  assert.equal(resolveTvKeyDirection('ArrowRight'), 'right');
  assert.equal(resolveTvKeyDirection('Up'), 'up');
  assert.equal(resolveTvKeyDirection('Down'), 'down');
  assert.equal(resolveTvKeyDirection('Left'), 'left');
  assert.equal(resolveTvKeyDirection('Right'), 'right');
  assert.equal(resolveTvKeyDirection('Unidentified', 19), 'up');
  assert.equal(resolveTvKeyDirection('Unidentified', 20), 'down');
  assert.equal(resolveTvKeyDirection('Unidentified', 21), 'left');
  assert.equal(resolveTvKeyDirection('Unidentified', 22), 'right');
  assert.equal(resolveTvKeyDirection('Unidentified', 38), 'up');
  assert.equal(resolveTvKeyDirection('Unidentified', 40), 'down');
  assert.equal(resolveTvKeyDirection('Enter', 13), null);

  assert.equal(isTvSelectKey('Select'), true);
  assert.equal(isTvSelectKey('OK'), true);
  assert.equal(isTvSelectKey('Accept'), true);
  assert.equal(isTvSelectKey('Unidentified', 23), true);
  assert.equal(isTvSelectKey('Unidentified', 66), true);
  assert.equal(isTvSelectKey('Unidentified', 160), true);
  assert.equal(isTvSelectKey('Unidentified', 13), true);
  assert.equal(isTvSelectKey('Enter', 13), false);
});

