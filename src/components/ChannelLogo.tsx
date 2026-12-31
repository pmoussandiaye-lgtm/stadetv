import React, { useEffect, useState } from 'react';
import type { SportsChannel } from '../types/iptv';

/** Channel logo, or its initials when there is none or it does not load. */
export const ChannelLogo: React.FC<{ channel: SportsChannel; className?: string }> = ({ channel, className = '' }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [channel.logoUrl]);
  return (
    <span aria-hidden="true" className={`inline-flex items-center justify-center shrink-0 overflow-hidden ${className}`}>
      {channel.logoUrl && !failed ? (
        <img
          src={channel.logoUrl}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="max-w-full max-h-full object-contain"
        />
      ) : (
        <span className="font-display font-bold tracking-wide text-[#FF5A36]">{(channel.shortCode || channel.name).slice(0, 4)}</span>
      )}
    </span>
  );
};
