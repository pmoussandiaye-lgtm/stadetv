import { useCallback, useEffect, useRef, useState } from 'react';

const CLOSE_EVENT = 'xalam:close-local-dialog';

/** Lets the remote's Back key close a dialog owned by a screen (marked with data-local-dialog). */
export function useTvLocalDialog(open: boolean, onClose: () => void): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const close = () => closeRef.current();
    window.addEventListener(CLOSE_EVENT, close);
    return () => window.removeEventListener(CLOSE_EVENT, close);
  }, [open]);
}

export function closeOpenLocalDialog(): boolean {
  if (!document.querySelector('[data-local-dialog]')) return false;
  window.dispatchEvent(new Event(CLOSE_EVENT));
  return true;
}

/** Long lists are drawn progressively (a Fire TV Stick cannot draw thousands of rows at once). */
export function useGrowingCount(total: number, resetKey: string, step = 80, initial = step): [number, (index: number) => void] {
  const [state, setState] = useState({ key: resetKey, count: Math.max(step, initial) });
  const count = Math.max(state.key === resetKey ? state.count : step, initial);
  const reach = useCallback(
    (index: number) => {
      if (index < count - step / 3 || count >= total) return;
      setState({ key: resetKey, count: count + step });
    },
    [count, total, resetKey, step]
  );
  return [Math.min(count, total), reach];
}
