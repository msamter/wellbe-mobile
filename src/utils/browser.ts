/**
 * Shared sandboxed-iframe-safe browser capability helpers for WELLBE+.
 *
 * All access to matchMedia, clipboard, and print is feature-checked and guarded
 * in try/catch so restricted preview iframes degrade gracefully without throwing.
 */

export function safeMatchMedia(query: string): MediaQueryList | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return null;
  }
  try {
    return window.matchMedia(query);
  } catch {
    return null;
  }
}

export function safeMediaMatches(query: string): boolean {
  const mq = safeMatchMedia(query);
  return Boolean(mq?.matches);
}

export function safePrefersReducedMotion(): boolean {
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.getAttribute('data-reduce-motion');
    if (attr === 'false') return false;
  }
  return safeMediaMatches('(prefers-reduced-motion: reduce)');
}

export function safeAddMediaListener(
  mq: MediaQueryList | null,
  handler: (e: MediaQueryListEvent) => void
): () => void {
  if (!mq) return () => {};
  try {
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handler);
      return () => {
        try {
          mq.removeEventListener('change', handler);
        } catch {
          // Ignore teardown errors in restricted frames
        }
      };
    }
    if (typeof mq.addListener === 'function') {
      mq.addListener(handler);
      return () => {
        try {
          mq.removeListener(handler);
        } catch {
          // Ignore teardown errors
        }
      };
    }
  } catch {
    // Ignore media query subscription errors
  }
  return () => {};
}

export async function safeCopyText(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand textarea fallback
    }
  }

  if (typeof document === 'undefined' || !document.body) {
    return false;
  }

  const previousFocus =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  let ta: HTMLTextAreaElement | null = null;
  try {
    ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'true');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus({ preventScroll: true });
    ta.select();
    ta.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    if (ta && ta.parentNode) {
      ta.parentNode.removeChild(ta);
    }
    if (previousFocus && previousFocus.isConnected && previousFocus !== document.body) {
      try {
        previousFocus.focus({ preventScroll: true });
      } catch {
        // Ignore focus restoration error
      }
    }
  }
}

export function safePrint(): boolean {
  if (typeof window === 'undefined' || typeof window.print !== 'function') {
    return false;
  }
  try {
    window.print();
    return true;
  } catch {
    return false;
  }
}

export function safeVibrate(pattern: number | number[] = 12): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return false;
  }
  try {
    return Boolean(navigator.vibrate(pattern));
  } catch {
    return false;
  }
}
