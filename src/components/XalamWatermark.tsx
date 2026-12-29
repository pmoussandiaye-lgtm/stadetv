import React from 'react';
import {
  getWatermarkPositionClasses,
  type ChannelWatermarkConfig,
  type WatermarkSize,
} from '../utils/channelBranding';

interface XalamWatermarkProps {
  config: ChannelWatermarkConfig;
  hasTopBar?: boolean;
  hasBottomControls?: boolean;
  compact?: boolean;
}

export const XalamBrandMark: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 88 80"
    className={className}
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <polygon points="4,8 22,8 44,40 22,72 4,72 26,40" fill="#F5F4F0" />
    <polygon points="50,8 68,8 46,40 68,72 50,72 28,40" fill="#E53E22" />
    <polygon points="38,28 58,40 38,52" fill="#F5F4F0" />
    <circle cx="76" cy="14" r="5" fill="#FF5A36" />
  </svg>
);

const DEFAULT_TRANSPARENT_LOGO_SRC = '/xalam-logo-transparent.png';

const IMAGE_HEIGHT_BY_SIZE: Record<WatermarkSize, string> = {
  sm: 'h-6 max-w-[112px]',
  md: 'h-8 sm:h-9 max-w-[152px]',
  lg: 'h-11 sm:h-12 max-w-[196px]',
};

const COMPACT_IMAGE_HEIGHT = 'h-5 max-w-[92px]';

export const XalamWatermark: React.FC<XalamWatermarkProps> = ({
  config,
  hasTopBar = true,
  hasBottomControls = true,
  compact = false,
}) => {
  const [imgFailed, setImgFailed] = React.useState(false);

  React.useEffect(() => {
    setImgFailed(false);
  }, [config.customLogoDataUrl]);

  if (!config.enabled) return null;

  const posClass = getWatermarkPositionClasses(config.position, {
    hasTopBar,
    hasBottomControls,
    compact,
  });

  const logoSrc = config.customLogoDataUrl || DEFAULT_TRANSPARENT_LOGO_SRC;
  const isCustom = Boolean(config.customLogoDataUrl);

  return (
    <div
      data-testid="xalam-channel-watermark"
      data-position={config.position}
      data-transparent="true"
      aria-hidden="true"
      className={`pointer-events-none select-none absolute z-20 transition-all duration-200 ${posClass}`}
      style={{ opacity: config.opacity }}
    >
      {!imgFailed ? (
        <img
          src={logoSrc}
          alt={isCustom ? 'Logo Xalam personnalisé' : 'Logo Xalam Pro transparent'}
          onError={() => setImgFailed(true)}
          className={`${compact ? COMPACT_IMAGE_HEIGHT : IMAGE_HEIGHT_BY_SIZE[config.size]} w-auto object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]`}
        />
      ) : (
        <div className="inline-flex items-center gap-1.5 drop-shadow-[0_2px_6px_rgba(0,0,0,0.92)]">
          <XalamBrandMark className={compact ? 'w-4 h-4' : 'w-6 h-6'} />
          <span
            className={`font-display font-bold uppercase tracking-wider leading-none text-white flex items-baseline gap-1 ${
              compact ? 'text-xs' : 'text-sm sm:text-base'
            }`}
          >
            <span>XALAM</span>
            <span className="text-[#FF5A36] text-[0.72em]">PRO</span>
          </span>
        </div>
      )}
    </div>
  );
};
