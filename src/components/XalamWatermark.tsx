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

/** Quiet one-color version of the mark, shown over a channel together with the player controls. */
const XalamQuietMark: React.FC<{ className: string }> = ({ className }) => (
  <svg viewBox="0 0 72 80" className={className} fill="#ffffff" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <polygon points="4,8 22,8 44,40 22,72 4,72 26,40" />
    <polygon points="50,8 68,8 46,40 68,72 50,72 28,40" opacity="0.75" />
  </svg>
);

const HEIGHT_BY_SIZE: Record<WatermarkSize, string> = { sm: 'h-5', md: 'h-6', lg: 'h-8' };

export const XalamWatermark: React.FC<XalamWatermarkProps> = ({ config, hasTopBar = true, hasBottomControls = true }) => {
  if (!config.enabled) return null;
  const height = HEIGHT_BY_SIZE[config.size];

  return (
    <div
      data-testid="xalam-channel-watermark"
      data-position={config.position}
      aria-hidden="true"
      className={`pointer-events-none select-none absolute z-20 drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)] ${getWatermarkPositionClasses(
        config.position,
        { hasTopBar, hasBottomControls }
      )}`}
      style={{ opacity: Math.min(config.opacity, 0.5) }}
    >
      {config.customLogoDataUrl ? (
        <img src={config.customLogoDataUrl} alt="" className={`${height} max-w-[120px] w-auto object-contain`} />
      ) : (
        <XalamQuietMark className={`${height} w-auto`} />
      )}
    </div>
  );
};
