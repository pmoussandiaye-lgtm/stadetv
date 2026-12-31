import { findNextSpatialCandidate, type DpadDirection, type SpatialCandidate } from './tvNavigation';

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled]):not([type="hidden"]):not([type="file"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function parseZIndex(el: HTMLElement): number {
  const raw = window.getComputedStyle(el).zIndex;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Returns the topmost visible [role="dialog"] element currently mounted in the DOM,
 * ordered by computed z-index (and DOM order on ties).
 */
export function getTopmostDialog(): HTMLElement | null {
  const dialogs = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).filter((el) => {
    if (!el.isConnected) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  });
  if (dialogs.length === 0) return null;

  let top = dialogs[0];
  let topZ = parseZIndex(top);
  for (let i = 1; i < dialogs.length; i++) {
    const z = parseZIndex(dialogs[i]);
    if (z >= topZ) {
      top = dialogs[i];
      topZ = z;
    }
  }
  return top;
}

/**
 * Collects all visible, enabled, non-sr-only interactive controls inside a container.
 */
export function getFocusableElements(container: ParentNode): HTMLElement[] {
  const nodes = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  return nodes.filter((el) => {
    if (!el.isConnected) return false;
    if (el.getAttribute('aria-disabled') === 'true') return false;
    if (el.tabIndex < 0) return false;
    if (el.closest('[inert], [aria-hidden="true"]')) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    // Skip zero-sized or sr-only visually hidden inputs
    return rect.width > 2 && rect.height > 2;
  });
}

/**
 * Focuses the most sensible initial interactive control inside a newly opened dialog
 * so Fire TV / Android TV remotes immediately see a bright focus cursor inside the modal.
 */
export function focusInitialDialogElement(dialog: HTMLElement): HTMLElement | null {
  const focusables = getFocusableElements(dialog);
  if (focusables.length === 0) return null;

  const preferred =
    focusables.find((el) => el.dataset.tvAutofocus === 'true') ||
    focusables.find((el) => el.getAttribute('role') === 'tab' && el.getAttribute('aria-selected') === 'true') ||
    focusables.find((el) => el.tagName === 'BUTTON' && el.getAttribute('aria-label') !== 'Fermer' && !el.dataset.testid?.includes('close')) ||
    focusables[0];

  preferred.focus({ preventScroll: true });
  preferred.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  return preferred;
}

/**
 * Determines whether an arrow key pressed on the currently focused element should
 * trigger spatial D-pad movement vs native input caret/slider behavior.
 */
export function shouldAllowSpatialArrow(activeEl: HTMLElement | null, key: string): boolean {
  if (!activeEl) return true;
  if (activeEl.tagName === 'TEXTAREA') return false;
  if (activeEl.tagName === 'SELECT') {
    return key === 'ArrowLeft' || key === 'ArrowRight';
  }
  if (activeEl instanceof HTMLInputElement) {
    const type = (activeEl.type || 'text').toLowerCase();
    if (type === 'checkbox' || type === 'radio' || type === 'button' || type === 'submit') {
      return true;
    }
    if (type === 'range') {
      return key === 'ArrowUp' || key === 'ArrowDown';
    }
    // Single-line text / url / password / search / numeric inputs:
    // Up & Down always move focus to the row above/below; Left/Right only exit at caret boundaries.
    if (key === 'ArrowUp' || key === 'ArrowDown') return true;
    const len = activeEl.value.length;
    if (len === 0) return true;
    try {
      const start = activeEl.selectionStart;
      const end = activeEl.selectionEnd;
      if (start === null || end === null) return false;
      if (key === 'ArrowLeft') return start === 0 && end === 0;
      if (key === 'ArrowRight') return start === len && end === len;
    } catch {
      return false;
    }
    return false;
  }
  return true;
}

/**
 * Moves TV focus spatially within `container` in `direction`.
 * If focus is currently outside `container` (e.g. trapped behind an open modal),
 * pulls focus cleanly into `container`'s initial control.
 */
export function moveSpatialFocusInContainer(
  container: HTMLElement,
  direction: DpadDirection
): boolean {
  const focusables = getFocusableElements(container);
  if (focusables.length === 0) return false;

  const activeEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  if (!activeEl || !container.contains(activeEl) || !focusables.includes(activeEl)) {
    return Boolean(focusInitialDialogElement(container));
  }

  const currentRect = activeEl.getBoundingClientRect();
  const candidates: SpatialCandidate<HTMLElement>[] = [];
  for (const el of focusables) {
    if (el === activeEl) continue;
    const r = el.getBoundingClientRect();
    candidates.push({
      id: el,
      rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
    });
  }

  const from = {
    left: currentRect.left,
    top: currentRect.top,
    right: currentRect.right,
    bottom: currentRect.bottom,
  };
  // Up/Down stay inside a scrolling column (list or poster grid) as long as it has a next row
  const column = direction === 'up' || direction === 'down' ? activeEl.closest('[data-tv-column]') : null;
  // Left/Right never leave a horizontal row of cards
  const row = direction === 'left' || direction === 'right' ? activeEl.closest('[data-tv-row]') : null;
  const nextEl = row
    ? findNextSpatialCandidate(from, candidates.filter((c) => row.contains(c.id)), direction)
    :
    (column && findNextSpatialCandidate(from, candidates.filter((c) => column.contains(c.id)), direction)) ||
    findNextSpatialCandidate(from, candidates, direction);

  if (nextEl) {
    nextEl.focus({ preventScroll: true });
    nextEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return true;
  }

  return false;
}
