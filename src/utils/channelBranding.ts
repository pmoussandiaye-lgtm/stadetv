export type WatermarkPosition = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';
export type WatermarkSize = 'sm' | 'md' | 'lg';

export interface ChannelWatermarkConfig {
  enabled: boolean;
  customLogoDataUrl: string | null;
  position: WatermarkPosition;
  size: WatermarkSize;
  opacity: number;
}

export const WATERMARK_STORAGE_KEY = 'xalam_channel_watermark_v1';

export const DEFAULT_WATERMARK_CONFIG: ChannelWatermarkConfig = {
  enabled: true,
  customLogoDataUrl: null,
  position: 'top-right',
  size: 'md',
  opacity: 0.88,
};

const VALID_POSITIONS: ReadonlySet<WatermarkPosition> = new Set([
  'top-right',
  'top-left',
  'bottom-right',
  'bottom-left',
]);

const VALID_SIZES: ReadonlySet<WatermarkSize> = new Set(['sm', 'md', 'lg']);

const MAX_LOGO_DATA_URL_LENGTH = 500_000;
const SAFE_DATA_IMAGE_REGEX =
  /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/i;

export function isSafeLogoDataUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_LOGO_DATA_URL_LENGTH) return false;
  return SAFE_DATA_IMAGE_REGEX.test(trimmed);
}

export function clampWatermarkOpacity(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return DEFAULT_WATERMARK_CONFIG.opacity;
  return Math.max(0.3, Math.min(1, Number(num.toFixed(2))));
}

export function normalizeWatermarkConfig(raw: unknown): ChannelWatermarkConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_WATERMARK_CONFIG };
  }
  const obj = raw as Record<string, unknown>;
  const position = VALID_POSITIONS.has(obj.position as WatermarkPosition)
    ? (obj.position as WatermarkPosition)
    : DEFAULT_WATERMARK_CONFIG.position;
  const size = VALID_SIZES.has(obj.size as WatermarkSize)
    ? (obj.size as WatermarkSize)
    : DEFAULT_WATERMARK_CONFIG.size;
  const customLogoDataUrl =
    typeof obj.customLogoDataUrl === 'string' && isSafeLogoDataUrl(obj.customLogoDataUrl)
      ? obj.customLogoDataUrl.trim()
      : null;

  return {
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : DEFAULT_WATERMARK_CONFIG.enabled,
    customLogoDataUrl,
    position,
    size,
    opacity: clampWatermarkOpacity(obj.opacity),
  };
}

export function getWatermarkPositionClasses(
  position: WatermarkPosition,
  options?: { hasTopBar?: boolean; hasBottomControls?: boolean; compact?: boolean }
): string {
  const hasTopBar = options?.hasTopBar ?? false;
  const hasBottomControls = options?.hasBottomControls ?? false;
  const compact = options?.compact ?? false;

  if (compact) {
    switch (position) {
      case 'top-left':
        return 'top-9 left-2.5';
      case 'bottom-left':
        return 'bottom-2.5 left-2.5';
      case 'bottom-right':
        return 'bottom-2.5 right-2.5';
      case 'top-right':
      default:
        return 'top-9 right-2.5';
    }
  }

  switch (position) {
    case 'top-left':
      return hasTopBar ? 'top-12 left-3.5' : 'top-3 left-3.5';
    case 'bottom-left':
      return hasBottomControls ? 'bottom-20 left-3.5' : 'bottom-4 left-3.5';
    case 'bottom-right':
      return hasBottomControls ? 'bottom-20 right-3.5' : 'bottom-4 right-3.5';
    case 'top-right':
    default:
      return 'top-3 right-3.5';
  }
}

export const WATERMARK_POSITION_LABELS: Record<WatermarkPosition, string> = {
  'top-right': 'Haut droite',
  'top-left': 'Haut gauche',
  'bottom-right': 'Bas droite',
  'bottom-left': 'Bas gauche',
};

export const WATERMARK_SIZE_LABELS: Record<WatermarkSize, string> = {
  sm: 'Petit',
  md: 'Moyen',
  lg: 'Grand',
};
