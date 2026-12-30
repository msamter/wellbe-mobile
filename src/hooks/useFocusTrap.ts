import { RefObject, useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]:not([tabindex="-1"])',
  'button:not([disabled]):not([tabindex="-1"])',
  'textarea:not([disabled]):not([tabindex="-1"])',
  'input:not([disabled]):not([type="hidden"]):not([tabindex="-1"])',
  'select:not([disabled]):not([tabindex="-1"])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

// Reference-counted background scroll lock & LIFO active dialog stack
let scrollLockCount = 0;
let savedBodyOverflow = '';
let savedHtmlOverflow = '';
const modalStack: symbol[] = [];

// Tracks the most recent non-modal focused element so setting `inert` on <main>
// or loading lazy <Suspense> modals never loses the true invoking trigger.
let lastNonModalFocus: HTMLElement | null = null;
let focusTrackerCount = 0;

function handleDocumentFocusIn(e: FocusEvent): void {
  const target = e.target;
  if (!(target instanceof HTMLElement)) return;
  if (target === document.body || target === document.documentElement) return;
  if (target.closest('[aria-modal="true"]')) return;
  lastNonModalFocus = target;
}

function retainFocusTracker(): void {
  if (typeof document === 'undefined') return;
  if (focusTrackerCount === 0) {
    document.addEventListener('focusin', handleDocumentFocusIn, true);
  }
  focusTrackerCount += 1;
}

function releaseFocusTracker(): void {
  if (typeof document === 'undefined') return;
  focusTrackerCount = Math.max(0, focusTrackerCount - 1);
  if (focusTrackerCount === 0) {
    document.removeEventListener('focusin', handleDocumentFocusIn, true);
  }
}

function acquireScrollLock(): void {
  if (scrollLockCount === 0) {
    savedBodyOverflow = document.body.style.overflow;
    savedHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
  }
  scrollLockCount += 1;
}

function releaseScrollLock(): void {
  scrollLockCount = Math.max(0, scrollLockCount - 1);
  if (scrollLockCount === 0) {
    document.body.style.overflow = savedBodyOverflow;
    document.documentElement.style.overflow = savedHtmlOverflow;
  }
}

function isElementFocusable(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  if (el === document.body || el === document.documentElement) return false;
  if (el.matches(':disabled')) return false;
  if (el.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  return el.getClientRects().length > 0;
}

/**
 * WCAG 2.2 Dialog Focus Trap:
 * - Reference-counted scroll lock (never leaves body/html permanently locked across stacked or rapid modal transitions)
 * - LIFO modal stack so Escape & Tab trapping apply only to the topmost dialog
 * - Saves previously focused trigger element (surviving React `inert` commits) and restores focus on close
 */
export function useFocusTrap(
  containerRef: RefObject<HTMLElement | null>,
  onClose: () => void,
  active = true
): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    retainFocusTracker();
    return releaseFocusTracker;
  }, []);

  useEffect(() => {
    if (!active) return;

    const modalId = Symbol('wellbe-modal');
    modalStack.push(modalId);
    acquireScrollLock();

    const activeEl =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previouslyFocused =
      activeEl && activeEl !== document.body && activeEl !== document.documentElement
        ? activeEl
        : lastNonModalFocus;

    // Focus initial focusable element (or the dialog container itself) without scrolling background
    const raf = window.requestAnimationFrame(() => {
      const container = containerRef.current;
      if (!container) return;
      const autoFocused = container.querySelector<HTMLElement>('[data-autofocus="true"]');
      if (autoFocused && isElementFocusable(autoFocused)) {
        autoFocused.focus({ preventScroll: true });
        return;
      }
      const focusables = Array.from(
        container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter(isElementFocusable);
      if (focusables.length > 0) {
        focusables[0].focus({ preventScroll: true });
      } else {
        container.focus({ preventScroll: true });
      }
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      // Only handle keyboard trapping for the topmost modal on the stack
      if (modalStack[modalStack.length - 1] !== modalId) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (e.key !== 'Tab') return;
      const container = containerRef.current;
      if (!container) return;

      const focusables = Array.from(
        container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter(isElementFocusable);

      if (focusables.length === 0) {
        e.preventDefault();
        container.focus({ preventScroll: true });
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (e.shiftKey) {
        if (document.activeElement === first || !container.contains(document.activeElement)) {
          e.preventDefault();
          last.focus({ preventScroll: true });
        }
      } else {
        if (document.activeElement === last || !container.contains(document.activeElement)) {
          e.preventDefault();
          first.focus({ preventScroll: true });
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener('keydown', handleKeyDown, true);
      const idx = modalStack.lastIndexOf(modalId);
      if (idx !== -1) modalStack.splice(idx, 1);
      releaseScrollLock();

      const tryRestoreFocus = () => {
        if (previouslyFocused && isElementFocusable(previouslyFocused)) {
          previouslyFocused.focus({ preventScroll: true });
          return true;
        }
        const main = document.getElementById('main-content');
        if (main && !main.inert && !main.hasAttribute('inert')) {
          main.focus({ preventScroll: true });
          return true;
        }
        return false;
      };

      // Defer retry by one frame if <main> is still clearing its `inert` attribute in the same commit
      if (!tryRestoreFocus()) {
        window.requestAnimationFrame(() => {
          if (modalStack.length === 0 || (previouslyFocused && isElementFocusable(previouslyFocused))) {
            tryRestoreFocus();
          }
        });
      }
    };
  }, [containerRef, active]);
}
