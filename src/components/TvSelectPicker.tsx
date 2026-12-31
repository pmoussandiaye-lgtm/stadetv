import React, { useEffect, useRef } from 'react';
import { Check } from 'lucide-react';
import { useGrowingCount, useTvLocalDialog } from '../utils/tvLocalDialog';

/** Full-screen list for a <select>: a TV remote cannot open the browser's own drop-down. */
export const TvSelectPicker: React.FC<{ target: HTMLSelectElement; onClose: () => void }> = ({ target, onClose }) => {
  const options = Array.from(target.options).filter((o) => !o.disabled);
  const selected = options.findIndex((o) => o.value === target.value);
  const [count, reach] = useGrowingCount(options.length, 'picker', 80, selected + 40);
  const selectedRef = useRef<HTMLButtonElement | null>(null);
  useTvLocalDialog(true, onClose);
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: 'center' });
  }, []);

  const choose = (value: string) => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(target, value);
    target.dispatchEvent(new Event('change', { bubbles: true }));
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-label={target.getAttribute('aria-label') || 'Choisir'}
      data-local-dialog="true"
      className="fixed inset-0 z-[90] bg-black/80 flex items-center justify-center p-[5vh]"
    >
      <div data-tv-column className="w-full max-w-xl max-h-full overflow-y-auto thin-scrollbar bg-[#12151B] text-[#F3F2EE] p-2">
        {options.slice(0, count).map((o, idx) => (
          <button
            key={`${o.value}-${idx}`}
            ref={idx === selected ? selectedRef : undefined}
            type="button"
            data-tv-autofocus={idx === selected ? 'true' : undefined}
            onFocus={() => reach(idx)}
            onClick={() => choose(o.value)}
            className="w-full min-h-[48px] px-4 text-left text-base flex items-center justify-between gap-3 hover:bg-[#1E232C]"
          >
            <span className="truncate">{o.label}</span>
            {idx === selected && <Check className="w-5 h-5 text-[#FF5A36] shrink-0" />}
          </button>
        ))}
      </div>
    </div>
  );
};
