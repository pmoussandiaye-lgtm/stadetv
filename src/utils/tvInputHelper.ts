/**
 * Helpers for Fire TV / Android TV remote text entry.
 * Safely identifies editable text fields, resolves human-readable field labels,
 * and updates React controlled <input> / <textarea> elements reliably.
 */

export type TvEditableElement = HTMLInputElement | HTMLTextAreaElement;

export type TvInputKind = 'text' | 'url' | 'password' | 'number' | 'search' | 'email';

const NON_TEXT_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'range',
  'color',
  'file',
  'hidden',
  'image',
  'date',
  'time',
]);

export function isEditableTextElement(el: unknown): el is TvEditableElement {
  if (!el || typeof el !== 'object') return false;
  const node = el as HTMLElement;
  const tag = (node.tagName || '').toUpperCase();
  if (tag === 'TEXTAREA') {
    const ta = node as HTMLTextAreaElement;
    return !ta.disabled && !ta.readOnly;
  }
  if (tag === 'INPUT') {
    const input = node as HTMLInputElement;
    if (input.disabled || input.readOnly) return false;
    const type = (input.type || 'text').toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(type);
  }
  return false;
}

export function resolveTvInputKind(el: TvEditableElement): TvInputKind {
  if (el.tagName.toUpperCase() === 'TEXTAREA') return 'text';
  const input = el as HTMLInputElement;
  const type = (input.type || 'text').toLowerCase();
  if (type === 'password') return 'password';
  if (type === 'url') return 'url';
  if (type === 'number' || type === 'tel' || input.inputMode === 'numeric') return 'number';
  if (type === 'search') return 'search';
  if (type === 'email') return 'email';
  const placeholder = (input.placeholder || '').toLowerCase();
  if (placeholder.includes('http://') || placeholder.includes('https://') || placeholder.includes('serveur')) {
    return 'url';
  }
  return 'text';
}

export function resolveTvInputLabel(el: TvEditableElement): string {
  const ariaLabel = el.getAttribute('aria-label')?.trim();
  if (ariaLabel) return ariaLabel;

  if (el.id && typeof document !== 'undefined') {
    try {
      const labelEl = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      const txt = labelEl?.textContent?.trim();
      if (txt) return txt;
    } catch {
      // Ignore invalid selector edge cases
    }
  }

  const wrappingLabel = el.closest?.('label');
  if (wrappingLabel) {
    const txt = wrappingLabel.textContent?.trim();
    if (txt) return txt;
  }

  const placeholder = el.getAttribute('placeholder')?.trim();
  if (placeholder) return placeholder;

  return 'Saisie texte TV';
}

/**
 * Updates a React-controlled <input> or <textarea> element value using the native
 * prototype setter so React's internal value tracker detects the change immediately.
 */
export function applyValueToReactInput(el: TvEditableElement, nextValue: string): void {
  const proto =
    el.tagName.toUpperCase() === 'TEXTAREA'
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor && typeof descriptor.set === 'function') {
    descriptor.set.call(el, nextValue);
  } else {
    el.value = nextValue;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

export interface TvKeyboardRows {
  shortcuts: string[];
  rows: string[][];
}

export function getTvKeyboardLayout(
  mode: 'abc' | 'ABC' | '123',
  kind: TvInputKind
): TvKeyboardRows {
  const shortcuts =
    kind === 'url'
      ? ['http://', 'https://', ':8080', '.com', '.net', '.tv', '/', '.', ':']
      : kind === 'email'
        ? ['@gmail.com', '@', '.', '_', '-', 'fr', 'com']
        : kind === 'number'
          ? []
          : ['http://', ':8080', '.', '-', '_', '@', '/'];

  if (kind === 'number') {
    return {
      shortcuts: [],
      rows: [
        ['1', '2', '3'],
        ['4', '5', '6'],
        ['7', '8', '9'],
        ['0', '.', ':'],
      ],
    };
  }

  if (mode === '123') {
    return {
      shortcuts,
      rows: [
        ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
        ['-', '/', ':', ';', '(', ')', '@', '&', '"', '?'],
        ['.', ',', '!', '_', '+', '=', '#', '%', '*', '~'],
      ],
    };
  }

  const lowerRows = [
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
    ['a', 'z', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
    ['q', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'm'],
    ['w', 'x', 'c', 'v', 'b', 'n', '.', '-', '_', '/'],
  ];

  if (mode === 'ABC') {
    return {
      shortcuts,
      rows: lowerRows.map((row) => row.map((k) => k.toUpperCase())),
    };
  }

  return {
    shortcuts,
    rows: lowerRows,
  };
}
