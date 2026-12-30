import { useCallback, useEffect, useRef, useState } from 'react';
import { AppTab } from '../types/wellbe';

const TOP_REVEAL_ZONE_PX = 24;
const HIDE_THRESHOLD_PX = 8;
const SHOW_THRESHOLD_PX = 4;

function getDocumentScrollY(): number {
  if (typeof window === 'undefined') return 0;
  const scrollingEl = document.scrollingElement;
  const raw =
    window.scrollY ||
    scrollingEl?.scrollTop ||
    document.documentElement?.scrollTop ||
    document.body?.scrollTop ||
    0;
  return Number.isFinite(raw) ? Math.max(0, raw) : 0;
}

function getDocumentMaxScrollY(): number {
  if (typeof window === 'undefined') return 0;
  const scrollingEl = document.scrollingElement || document.documentElement;
  const scrollHeight = scrollingEl ? scrollingEl.scrollHeight : 0;
  const viewportHeight = window.innerHeight || document.documentElement?.clientHeight || 0;
  return Math.max(0, scrollHeight - viewportHeight);
}

export interface UseScrollChromeVisibilityOptions {
  activeTab: AppTab;
  forceVisible: boolean;
}

/**
 * Shared scroll-aware chrome visibility controller for TopUtilityBar & ExpandingCapsuleDock.
 * Uses directional watermark hysteresis instead of single-frame deltas so smooth/slow
 * upward scrolls on 60Hz/120Hz tablets, touchscreens, trackpads, and drag-scroll always
 * reveal both navbars reliably and in sync.
 */
const CHROME_REVEAL_EVENT = 'wellbe:reveal-chrome';

export function useScrollChromeVisibility({
  activeTab,
  forceVisible,
}: UseScrollChromeVisibilityOptions) {
  const [scrollVisible, setScrollVisible] = useState(true);
  const visibleRef = useRef(true);
  const watermarkYRef = useRef(0);

  const commitVisible = useCallback((next: boolean, currentY: number) => {
    watermarkYRef.current = currentY;
    if (visibleRef.current !== next) {
      visibleRef.current = next;
      setScrollVisible(next);
    }
  }, []);

  const reveal = useCallback(() => {
    commitVisible(true, getDocumentScrollY());
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(CHROME_REVEAL_EVENT));
    }
  }, [commitVisible]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onSyncReveal = () => {
      commitVisible(true, getDocumentScrollY());
    };
    window.addEventListener(CHROME_REVEAL_EVENT, onSyncReveal);
    return () => window.removeEventListener(CHROME_REVEAL_EVENT, onSyncReveal);
  }, [commitVisible]);

  // Always reveal chrome on tab switch or when overlays / Coach lock visibility
  useEffect(() => {
    commitVisible(true, getDocumentScrollY());
  }, [activeTab, forceVisible, commitVisible]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (forceVisible) {
      reveal();
      return;
    }

    const initialY = getDocumentScrollY();
    watermarkYRef.current = initialY;
    if (initialY <= TOP_REVEAL_ZONE_PX || getDocumentMaxScrollY() <= 4) {
      commitVisible(true, initialY);
    }

    let rafId: number | null = null;

    const evaluateScroll = () => {
      rafId = null;
      const currentY = getDocumentScrollY();
      const maxScrollY = getDocumentMaxScrollY();

      // Always keep navbars visible near the top or when the page doesn't overflow
      if (currentY <= TOP_REVEAL_ZONE_PX || maxScrollY <= 4) {
        commitVisible(true, currentY);
        return;
      }

      if (visibleRef.current) {
        // Track highest (smallest Y) watermark while visible; hide after downward travel
        if (currentY < watermarkYRef.current) {
          watermarkYRef.current = currentY;
        } else if (currentY - watermarkYRef.current >= HIDE_THRESHOLD_PX) {
          commitVisible(false, currentY);
        }
      } else {
        // Track deepest (largest Y) watermark while hidden; reveal reliably on any upward travel
        if (currentY > watermarkYRef.current) {
          watermarkYRef.current = currentY;
        } else if (watermarkYRef.current - currentY >= SHOW_THRESHOLD_PX) {
          commitVisible(true, currentY);
        }
      }
    };

    const scheduleEvaluate = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(evaluateScroll);
    };

    const onScroll = (e: Event) => {
      const target = e.target;
      if (
        target !== window &&
        target !== document &&
        target !== document.documentElement &&
        target !== document.body
      ) {
        return;
      }
      scheduleEvaluate();
    };

    const onViewportChange = () => {
      const currentY = getDocumentScrollY();
      if (currentY <= TOP_REVEAL_ZONE_PX || getDocumentMaxScrollY() <= 4) {
        commitVisible(true, currentY);
      } else {
        scheduleEvaluate();
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true, capture: true });
    window.addEventListener('resize', onViewportChange, { passive: true });
    window.addEventListener('orientationchange', onViewportChange, { passive: true });
    const vv = window.visualViewport;
    vv?.addEventListener('resize', onViewportChange);

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      window.removeEventListener('scroll', onScroll, { capture: true });
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('orientationchange', onViewportChange);
      vv?.removeEventListener('resize', onViewportChange);
    };
  }, [activeTab, forceVisible, commitVisible, reveal]);

  return {
    isVisible: scrollVisible || forceVisible,
    reveal,
  };
}
