import React, { useEffect, useState } from 'react';

export const TvClock: React.FC<{ withDate?: boolean }> = ({ withDate = false }) => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <span className="shrink-0 text-right leading-tight whitespace-nowrap" data-testid="tv-clock">
      <span className="font-mono-num text-lg font-semibold text-[#F3F2EE]">
        {now.toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit', hour12: false }).replace(' h ', ':')}
      </span>
      {withDate && (
        <span className="block text-xs text-[#9BA0AB]">
          {now.toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long' })}
        </span>
      )}
    </span>
  );
};
