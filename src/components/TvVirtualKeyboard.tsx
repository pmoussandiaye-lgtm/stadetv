import React, { useEffect, useRef, useState } from 'react';
import { Check, Delete, Eye, EyeOff, Keyboard, Space, Trash2, X } from 'lucide-react';
import {
  getTvKeyboardLayout,
  type TvInputKind,
} from '../utils/tvInputHelper';

export interface TvVirtualKeyboardProps {
  label: string;
  initialValue: string;
  kind: TvInputKind;
  onChangeLive?: (value: string) => void;
  onConfirm: (value: string) => void;
  onCancel: () => void;
}

/**
 * Built-in D-pad navigable TV on-screen keyboard.
 * Designed for Amazon Fire TV, Android TV, Silk Browser, and Smart TV remotes
 * so users can reliably enter Xtream URLs, logins, passwords, and search queries
 * using only the 4 directional arrows + OK + Back.
 */
export const TvVirtualKeyboard: React.FC<TvVirtualKeyboardProps> = ({
  label,
  initialValue,
  kind,
  onChangeLive,
  onConfirm,
  onCancel,
}) => {
  const [value, setValue] = useState(initialValue);
  const [mode, setMode] = useState<'abc' | 'ABC' | '123'>('abc');
  const [showPassword, setShowPassword] = useState(kind === 'password');
  const firstKeyRef = useRef<HTMLButtonElement | null>(null);

  const layout = getTvKeyboardLayout(mode, kind);

  useEffect(() => {
    window.requestAnimationFrame(() => {
      firstKeyRef.current?.focus({ preventScroll: true });
    });
  }, []);

  const updateValue = (next: string) => {
    setValue(next);
    onChangeLive?.(next);
  };

  const appendText = (chunk: string) => {
    updateValue(value + chunk);
  };

  const handleBackspace = () => {
    if (value.length === 0) return;
    updateValue(value.slice(0, -1));
  };

  const handleClear = () => {
    updateValue('');
  };

  const displayValue =
    kind === 'password' && !showPassword
      ? '•'.repeat(value.length)
      : value;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Clavier TV — ${label}`}
      data-testid="tv-virtual-keyboard"
      className="fixed inset-0 z-[90] flex items-end justify-center bg-black/75 p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="w-full max-w-4xl bg-[#0E1014] border-2 border-[#D9381E] shadow-2xl p-4 sm:p-5 space-y-3 text-[#F3F2EE]">
        {/* Header + Live Preview */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Keyboard className="w-4 h-4 text-[#FF5A36] shrink-0" />
            <span className="text-xs font-semibold uppercase tracking-wider text-[#B6BAC4] truncate">
              {label}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {kind === 'password' && (
              <button
                type="button"
                data-testid="tv-kb-toggle-pass"
                onClick={() => setShowPassword((prev) => !prev)}
                className="px-2.5 h-8 border border-[#2A2D34] bg-[#161920] hover:border-[#D9381E] text-[11px] font-semibold text-[#E5E7EB] inline-flex items-center gap-1.5"
              >
                {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{showPassword ? 'Masquer' : 'Afficher'}</span>
              </button>
            )}
            <button
              type="button"
              data-testid="tv-kb-cancel"
              onClick={onCancel}
              className="px-3 h-8 border border-[#2A2D34] bg-[#161920] hover:border-[#D9381E] text-xs font-semibold text-[#E5E7EB] inline-flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              <span>Annuler</span>
            </button>
          </div>
        </div>

        {/* Live Text Display */}
        <div
          data-testid="tv-kb-preview"
          className="w-full min-h-[46px] px-3.5 py-2.5 bg-[#07080A] border border-[#343844] font-mono-num text-sm sm:text-base text-white flex items-center justify-between gap-2 break-all"
        >
          <span className="min-w-0">
            {displayValue || <span className="text-[#666B77]">Saisissez avec les flèches et OK…</span>}
            <span className="inline-block w-2 h-4 ml-0.5 align-middle bg-[#FF5A36] animate-pulse" />
          </span>
          <span className="text-[11px] text-[#7D828E] shrink-0">{value.length} car.</span>
        </div>

        {/* IPTV Quick Shortcuts Row */}
        {layout.shortcuts.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {layout.shortcuts.map((token) => (
              <button
                key={token}
                type="button"
                data-testid={`tv-kb-shortcut-${token}`}
                onClick={() => appendText(token)}
                className="px-3 h-9 bg-[#1A1D25] border border-[#303440] hover:border-[#FF5A36] text-xs font-mono-num font-semibold text-[#FF8A65]"
              >
                {token}
              </button>
            ))}
          </div>
        )}

        {/* Main Character Grid */}
        <div className="space-y-1.5">
          {layout.rows.map((row, rowIdx) => (
            <div
              key={rowIdx}
              className="grid gap-1.5"
              style={{ gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))` }}
            >
              {row.map((keyChar, colIdx) => {
                const isFirst = rowIdx === (layout.rows.length > 1 ? 1 : 0) && colIdx === 0;
                return (
                  <button
                    key={`${rowIdx}-${keyChar}`}
                    ref={isFirst ? firstKeyRef : undefined}
                    data-tv-autofocus={isFirst ? 'true' : undefined}
                    data-testid={`tv-kb-key-${keyChar}`}
                    type="button"
                    onClick={() => appendText(keyChar)}
                    className="h-11 bg-[#171A21] border border-[#2C303A] hover:border-[#FF5A36] text-sm sm:text-base font-mono-num font-semibold text-[#F3F2EE] flex items-center justify-center transition-colors"
                  >
                    {keyChar}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        {/* Bottom Action Row */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {kind !== 'number' && (
            <>
              <button
                type="button"
                data-testid="tv-kb-mode-case"
                onClick={() => setMode((m) => (m === 'abc' ? 'ABC' : 'abc'))}
                className={`px-3.5 h-11 border text-xs font-bold uppercase ${
                  mode === 'ABC'
                    ? 'border-[#D9381E] bg-[#D9381E]/25 text-white'
                    : 'border-[#2C303A] bg-[#171A21] text-[#D8DBE2]'
                }`}
              >
                {mode === 'ABC' ? 'MAJ ✓' : 'Maj'}
              </button>
              <button
                type="button"
                data-testid="tv-kb-mode-sym"
                onClick={() => setMode((m) => (m === '123' ? 'abc' : '123'))}
                className={`px-3.5 h-11 border text-xs font-bold ${
                  mode === '123'
                    ? 'border-[#D9381E] bg-[#D9381E]/25 text-white'
                    : 'border-[#2C303A] bg-[#171A21] text-[#D8DBE2]'
                }`}
              >
                {mode === '123' ? 'abc' : '123 / #@'}
              </button>
              <button
                type="button"
                data-testid="tv-kb-space"
                onClick={() => appendText(' ')}
                className="flex-1 min-w-[110px] h-11 border border-[#2C303A] bg-[#171A21] text-xs font-semibold text-[#D8DBE2] inline-flex items-center justify-center gap-1.5"
              >
                <Space className="w-3.5 h-3.5" />
                <span>Espace</span>
              </button>
            </>
          )}

          <button
            type="button"
            data-testid="tv-kb-backspace"
            onClick={handleBackspace}
            className="px-4 h-11 border border-[#2C303A] bg-[#1D2028] text-xs font-semibold text-[#F3F2EE] inline-flex items-center gap-1.5"
          >
            <Delete className="w-4 h-4 text-[#FF5A36]" />
            <span>Effacer</span>
          </button>

          <button
            type="button"
            data-testid="tv-kb-clear"
            onClick={handleClear}
            className="px-3.5 h-11 border border-[#2C303A] bg-[#1D2028] text-xs font-semibold text-[#A4A8B2] inline-flex items-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Vider</span>
          </button>

          <button
            type="button"
            data-testid="tv-kb-confirm"
            onClick={() => onConfirm(value)}
            className="px-6 h-11 bg-[#D9381E] hover:bg-[#B82D16] text-white text-sm font-bold inline-flex items-center gap-2 ml-auto"
          >
            <Check className="w-4 h-4" />
            <span>Valider</span>
          </button>
        </div>
      </div>
    </div>
  );
};
