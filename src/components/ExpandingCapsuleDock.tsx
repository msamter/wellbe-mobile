import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { m, useReducedMotion } from 'motion/react';
import {
  BarChart3,
  Layers,
  MessageSquareHeart,
  Plus,
  Sun,
} from 'lucide-react';
import { AppTab } from '../types/wellbe';
import { getM3Spring, m3Shapes } from '../design/m3ExpressiveTokens';

const NotepadIcon: React.FC<{ className?: string; 'aria-hidden'?: boolean }> = ({
  className,
  'aria-hidden': ariaHidden,
}) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden={ariaHidden}
  >
    <rect width="16" height="20" x="4" y="2" rx="2" />
    <path d="M8 7h8" />
    <path d="M8 12h8" />
    <path d="M8 17h5" />
  </svg>
);

export interface CapsuleTabItem {
  id: AppTab;
  label: string;
  plainDescription: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}

export const CAPSULE_NAV_TABS: CapsuleTabItem[] = [
  {
    id: 'today',
    label: 'Today',
    plainDescription: 'Today — Check-in and daily overview',
    icon: Sun,
  },
  {
    id: 'routines',
    label: 'Routines',
    plainDescription: 'Routines — Scheduled calming habits',
    icon: Layers,
  },
  {
    id: 'log',
    label: 'Log',
    plainDescription: 'Log — Past mood entries and notes',
    icon: NotepadIcon,
  },
  {
    id: 'trends',
    label: 'Trends',
    plainDescription: 'Trends — Mood and wearable insights',
    icon: BarChart3,
  },
  {
    id: 'coach',
    label: 'Coach',
    plainDescription: 'Coach — Guided reflection support',
    icon: MessageSquareHeart,
  },
];

interface ExpandingCapsuleDockProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onQuickCheckIn: () => void;
  onPrefetchTab?: (tab: AppTab) => void;
  onPrefetchQuickCheckIn?: () => void;
  locked: boolean;
  plainLanguage: boolean;
  quickCheckInOpen: boolean;
  reduceMotion?: boolean;
  calmMode?: boolean;
}

export const ExpandingCapsuleDock: React.FC<ExpandingCapsuleDockProps> = React.memo(
  ({
    activeTab,
    onSelectTab,
    onQuickCheckIn,
    onPrefetchTab,
    onPrefetchQuickCheckIn,
    locked,
    plainLanguage,
    quickCheckInOpen,
    reduceMotion = false,
    calmMode = false,
  }) => {
    const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
    const tabsRowRef = useRef<HTMLDivElement>(null);
    const lastScrollYRef = useRef(0);
    const [pillRect, setPillRect] = useState<{ x: number; width: number } | null>(null);
    const [scrollVisible, setScrollVisible] = useState(true);

    const activeIdx = CAPSULE_NAV_TABS.findIndex((t) => t.id === activeTab);

    const measureActivePill = useCallback(() => {
      const idx = CAPSULE_NAV_TABS.findIndex((t) => t.id === activeTab);
      const activeEl = idx >= 0 ? tabRefs.current[idx] : null;
      if (!activeEl) return;
      const nextX = activeEl.offsetLeft;
      const nextWidth = activeEl.offsetWidth;
      if (nextWidth <= 0) return;
      setPillRect((prev) =>
        prev && prev.x === nextX && prev.width === nextWidth
          ? prev
          : { x: nextX, width: nextWidth }
      );
    }, [activeTab]);

    // Synchronously measure active pill geometry before paint on tab or label changes
    useLayoutEffect(() => {
      measureActivePill();
    }, [measureActivePill, plainLanguage]);

    // Keep sliding pill pixel-aligned on viewport resize, orientation change, or font-scale shifts
    useEffect(() => {
      const el = tabsRowRef.current;
      if (!el || typeof ResizeObserver === 'undefined') return;
      const ro = new ResizeObserver(() => {
        measureActivePill();
      });
      ro.observe(el);
      let cancelled = false;
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        void document.fonts.ready.then(() => {
          if (!cancelled) measureActivePill();
        });
      }
      return () => {
        cancelled = true;
        ro.disconnect();
      };
    }, [measureActivePill]);

    // Always reveal toolbar on tab switch, Coach single-viewport screen, or open quick sheet
    useEffect(() => {
      setScrollVisible(true);
      lastScrollYRef.current = typeof window !== 'undefined' ? window.scrollY : 0;
    }, [activeTab, quickCheckInOpen, locked]);

    // M3 Expressive Scroll-Aware Hide/Show: smoothly springs down past 24px on scroll down, bounces back on scroll up
    useEffect(() => {
      if (typeof window === 'undefined') return;
      if (activeTab === 'coach' || quickCheckInOpen || locked) {
        setScrollVisible(true);
        return;
      }

      lastScrollYRef.current = window.scrollY;
      let rafId: number | null = null;
      let lastVisible = true;

      const updateVisible = (next: boolean) => {
        if (next === lastVisible) return;
        lastVisible = next;
        setScrollVisible(next);
      };

      const onScroll = () => {
        if (rafId !== null) return;
        rafId = window.requestAnimationFrame(() => {
          rafId = null;
          const currentY = Math.max(0, window.scrollY);
          const prevY = lastScrollYRef.current;
          const delta = currentY - prevY;

          if (currentY <= 24) {
            updateVisible(true);
          } else if (delta > 6 && currentY > 24) {
            updateVisible(false);
          } else if (delta < -4) {
            updateVisible(true);
          }
          lastScrollYRef.current = currentY;
        });
      };

      window.addEventListener('scroll', onScroll, { passive: true });
      return () => {
        window.removeEventListener('scroll', onScroll);
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
      };
    }, [activeTab, quickCheckInOpen, locked]);

    const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
      if (locked) return;
      let nextIdx = idx;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % CAPSULE_NAV_TABS.length;
      else if (e.key === 'ArrowLeft')
        nextIdx = (idx - 1 + CAPSULE_NAV_TABS.length) % CAPSULE_NAV_TABS.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = CAPSULE_NAV_TABS.length - 1;
      else return;

      e.preventDefault();
      setScrollVisible(true);
      onSelectTab(CAPSULE_NAV_TABS[nextIdx].id);
      tabRefs.current[nextIdx]?.focus();
    };

    const osReduced = useReducedMotion();
    const effectiveReduceMotion = Boolean(osReduced || reduceMotion);

    const fastSpring = getM3Spring('fastSpatial', {
      reduceMotion: effectiveReduceMotion,
      calmMode,
    });
    const dockSpring = getM3Spring('defaultSpatial', {
      reduceMotion: effectiveReduceMotion,
      calmMode,
    });

    const isVisible = scrollVisible || quickCheckInOpen || activeTab === 'coach';

    return (
      <m.nav
        aria-label="Primary navigation"
        aria-hidden={locked || undefined}
        inert={locked}
        data-locked={locked ? 'true' : 'false'}
        data-visible={isVisible ? 'true' : 'false'}
        data-no-drag-scroll="true"
        onFocus={() => setScrollVisible(true)}
        initial={effectiveReduceMotion ? false : { y: 80, opacity: 0 }}
        animate={{
          y: isVisible ? 0 : 104,
          opacity: isVisible ? (locked ? 0.45 : 1) : 0,
        }}
        transition={dockSpring}
        style={{
          pointerEvents: isVisible && !locked ? 'auto' : 'none',
        }}
        className="wb-capsule-dock-wrap"
      >
        {/* Main M3 Expressive Floating Pill Toolbar */}
        <div className="wb-capsule-dock">
          <div
            ref={tabsRowRef}
            className="wb-capsule-tabs"
            role="tablist"
            aria-label="App sections"
          >
            {pillRect && activeIdx >= 0 && (
              <m.span
                aria-hidden="true"
                className="wb-capsule-active-pill"
                initial={false}
                animate={{
                  x: pillRect.x,
                  width: pillRect.width,
                }}
                transition={fastSpring}
                style={{ borderRadius: 18 }}
              />
            )}
            {CAPSULE_NAV_TABS.map((tab, idx) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              const accessibleName = plainLanguage ? tab.plainDescription : tab.label;

              return (
                <m.button
                  key={tab.id}
                  id={`capsule-tab-${tab.id}`}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-controls={`tabpanel-${tab.id}`}
                  aria-current={isActive ? 'page' : undefined}
                  aria-label={isActive ? undefined : accessibleName}
                  title={isActive ? undefined : accessibleName}
                  tabIndex={locked ? -1 : isActive ? 0 : -1}
                  aria-disabled={locked || undefined}
                  data-active={isActive ? 'true' : 'false'}
                  onClick={() => {
                    if (locked) return;
                    onSelectTab(tab.id);
                  }}
                  onPointerEnter={() => {
                    if (!locked && !isActive) onPrefetchTab?.(tab.id);
                  }}
                  onFocus={() => {
                    if (!locked && !isActive) onPrefetchTab?.(tab.id);
                  }}
                  onTouchStart={() => {
                    if (!locked && !isActive) onPrefetchTab?.(tab.id);
                  }}
                  onKeyDown={(e) => handleKeyDown(e, idx)}
                  whileTap={effectiveReduceMotion || locked ? undefined : { scale: 0.92 }}
                  animate={{
                    // Signature M3 Expressive morph: Pill (999px) when idle -> Squircle (18px) when active
                    borderRadius: isActive ? 18 : 999,
                  }}
                  transition={fastSpring}
                  className="wb-capsule-tab"
                >
                  <Icon className="wb-capsule-tab-icon" aria-hidden={true} />
                  <span
                    className="wb-capsule-label-wrap"
                    aria-hidden={!isActive}
                  >
                    <span className="wb-capsule-label">{tab.label}</span>
                  </span>
                  {!isActive && (
                    <span className="wb-capsule-tooltip" aria-hidden="true">
                      {tab.label}
                    </span>
                  )}
                </m.button>
              );
            })}
          </div>
        </div>

        {/* Adjacent Detached Expressive Action Button (Quick Check-In FAB) */}
        <m.button
          type="button"
          aria-disabled={locked || undefined}
          tabIndex={locked ? -1 : 0}
          data-open={quickCheckInOpen ? 'true' : 'false'}
          onClick={() => {
            if (locked) return;
            onQuickCheckIn();
          }}
          onPointerEnter={() => {
            if (!locked) onPrefetchQuickCheckIn?.();
          }}
          onFocus={() => {
            if (!locked) onPrefetchQuickCheckIn?.();
          }}
          onTouchStart={() => {
            if (!locked) onPrefetchQuickCheckIn?.();
          }}
          whileHover={effectiveReduceMotion || locked ? undefined : { scale: 1.04 }}
          whileTap={
            effectiveReduceMotion || locked
              ? undefined
              : { scale: 0.9, borderRadius: m3Shapes.squircle }
          }
          animate={{
            // Morphs smoothly from 999px pill/orb -> 16px squircle when Quick Check-In is active
            borderRadius: quickCheckInOpen ? m3Shapes.medium : m3Shapes.pill,
          }}
          transition={fastSpring}
          aria-haspopup="dialog"
          aria-expanded={quickCheckInOpen}
          aria-label={
            plainLanguage
              ? 'Quick Check-In — Log how you feel right now'
              : 'Quick Check-In'
          }
          title="Quick Check-In"
          className="wb-capsule-plus-btn"
        >
          <m.span
            aria-hidden="true"
            animate={{ rotate: quickCheckInOpen ? 45 : 0 }}
            transition={fastSpring}
            className="relative z-10 grid place-items-center"
          >
            <Plus className="h-6 w-6 shrink-0" strokeWidth={2.5} aria-hidden="true" />
          </m.span>
        </m.button>
      </m.nav>
    );
  }
);

ExpandingCapsuleDock.displayName = 'ExpandingCapsuleDock';
