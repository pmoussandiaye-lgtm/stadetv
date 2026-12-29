import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WATERMARK_CONFIG,
  clampWatermarkOpacity,
  getWatermarkPositionClasses,
  isSafeLogoDataUrl,
  normalizeWatermarkConfig,
} from './channelBranding';

test('isSafeLogoDataUrl accepts valid PNG/WebP/SVG base64 data URLs and rejects unsafe strings', () => {
  assert.equal(isSafeLogoDataUrl('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isSafeLogoDataUrl('data:image/webp;base64,UklGRh4='), true);
  assert.equal(isSafeLogoDataUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='), true);

  assert.equal(isSafeLogoDataUrl('javascript:alert(1)'), false);
  assert.equal(isSafeLogoDataUrl('https://evil.example/logo.png'), false);
  assert.equal(isSafeLogoDataUrl('data:text/html;base64,PHNjcmlwdD4='), false);
  assert.equal(isSafeLogoDataUrl(''), false);
  assert.equal(isSafeLogoDataUrl(null), false);
});

test('normalizeWatermarkConfig falls back safely for malformed or missing input', () => {
  const fromEmpty = normalizeWatermarkConfig(null);
  assert.deepEqual(fromEmpty, DEFAULT_WATERMARK_CONFIG);

  const sanitized = normalizeWatermarkConfig({
    enabled: false,
    position: 'bottom-left',
    size: 'lg',
    opacity: 2.5,
    customLogoDataUrl: 'javascript:evil()',
  });
  assert.equal(sanitized.enabled, false);
  assert.equal(sanitized.position, 'bottom-left');
  assert.equal(sanitized.size, 'lg');
  assert.equal(sanitized.opacity, 1);
  assert.equal(sanitized.customLogoDataUrl, null);
});

test('clampWatermarkOpacity bounds values to [0.3, 1]', () => {
  assert.equal(clampWatermarkOpacity(0.05), 0.3);
  assert.equal(clampWatermarkOpacity(0.75), 0.75);
  assert.equal(clampWatermarkOpacity(1.9), 1);
});

test('getWatermarkPositionClasses avoids overlapping top bar and bottom player controls', () => {
  assert.equal(
    getWatermarkPositionClasses('top-right', { hasTopBar: true, hasBottomControls: true }),
    'top-3 right-3.5'
  );
  assert.equal(
    getWatermarkPositionClasses('top-left', { hasTopBar: true, hasBottomControls: true }),
    'top-12 left-3.5'
  );
  assert.equal(
    getWatermarkPositionClasses('top-left', { hasTopBar: false, hasBottomControls: false }),
    'top-3 left-3.5'
  );
  assert.equal(
    getWatermarkPositionClasses('bottom-right', { hasTopBar: true, hasBottomControls: true }),
    'bottom-20 right-3.5'
  );
  assert.equal(
    getWatermarkPositionClasses('bottom-right', { hasTopBar: false, hasBottomControls: false }),
    'bottom-4 right-3.5'
  );
});
