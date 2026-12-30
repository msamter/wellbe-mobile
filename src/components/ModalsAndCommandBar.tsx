import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  Check,
  ChevronDown,
  ChevronUp,
  Command,
  Copy,
  Download,
  FileText,
  Info,
  LifeBuoy,
  Plus,
  Printer,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  User,
  Watch,
  Wind,
  X,
} from 'lucide-react';
import {
  AppTab,
  ContextTag,
  DailyBiometrics,
  EmotionDef,
  MoodEntry,
  NudgeWindow,
  ResetProtocol,
  RoutineStepItem,
  ScheduledRoutine,
} from '../types/wellbe';
import { EMOTIONS_16, RESET_PROTOCOLS, toLocalDateKey } from '../data/wellbeData';
import { AffectiveGlyph } from './AffectiveGlyphs';
import { CompactEmotionMatrix } from './CompactEmotionMatrix';
import {
  buildTherapistSummaryText,
  computeAnalytics,
  downloadFile,
} from '../utils/analytics';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { cancelActiveDragScroll, useDragToScroll } from '../hooks/useDragToScroll';
import { useAccessibility } from '../context/AccessibilityContext';
import { safeCopyText, safePrint } from '../utils/browser';
import { loadAccountState } from '../utils/accountStorage';
import type { SettingsTabId } from './SettingsModal';
import { ExpressiveIconButton } from './ExpressiveControls';

/* ==========================================================================
   1. Instant Check-In Overlay (Capsule + Triggered — Portal Single-Layer Motion)
   ========================================================================== */
const INSTANT_SELECTION_RESET_MS = 5000;
const INSTANT_CONFIRM_BEAT_MS = 460;

interface QuickCheckInSheetProps {
  open: boolean;
  activeEmotionId?: string | null;
  selectedEmotionIds?: string[];
  onClearSelection?: () => void;
  onMountedChange?: (mounted: boolean) => void;
  onClose: () => void;
  onSubmit: (emotion: EmotionDef, tags: ContextTag[], note: string) => void;
}

type OverlayMotionPhase = 'entering' | 'open' | 'exiting';

export const QuickCheckInSheet: React.FC<QuickCheckInSheetProps> = React.memo(
  ({
    open,
    activeEmotionId = null,
    selectedEmotionIds,
    onClearSelection,
    onMountedChange,
    onClose,
    onSubmit,
  }) => {
  const a11y = useAccessibility();
  const cardRef = useRef<HTMLDivElement>(null);
  const phaseTimerRef = useRef<number | null>(null);
  const closeDelayTimerRef = useRef<number | null>(null);
  const selectionResetTimerRef = useRef<number | null>(null);
  const loggedThisOpenRef = useRef(false);
  const onMountedChangeRef = useRef(onMountedChange);
  onMountedChangeRef.current = onMountedChange;
  const onClearSelectionRef = useRef(onClearSelection);
  onClearSelectionRef.current = onClearSelection;

  const [mounted, setMounted] = useState(open);
  const mountedRef = useRef(mounted);
  mountedRef.current = mounted;
  const [justTappedEmotionId, setJustTappedEmotionId] = useState<string | null>(null);
  const [sheetGlowBurstId, setSheetGlowBurstId] = useState(0);

  const [phase, setPhase] = useState<OverlayMotionPhase>(() =>
    open ? (a11y.reduceMotion ? 'open' : 'entering') : 'open'
  );
  const phaseRef = useRef<OverlayMotionPhase>(phase);
  phaseRef.current = phase;

  const clearCloseDelayTimer = useCallback(() => {
    if (closeDelayTimerRef.current !== null) {
      window.clearTimeout(closeDelayTimerRef.current);
      closeDelayTimerRef.current = null;
    }
  }, []);

  const handleRequestClose = useCallback(() => {
    clearCloseDelayTimer();
    onClose();
  }, [clearCloseDelayTimer, onClose]);

  // Notify parent synchronously across mount/unmount so fixed top navbar never drops beneath exiting scrim
  useEffect(() => {
    onMountedChangeRef.current?.(mounted);
  }, [mounted]);

  useEffect(() => {
    return () => {
      clearCloseDelayTimer();
      onMountedChangeRef.current?.(false);
    };
  }, [clearCloseDelayTimer]);

  // Focus trap stays active only while open (immediately releases on close so + can be re-tapped)
  useFocusTrap(cardRef, handleRequestClose, mounted && open);

  // Safe mount / unmount staging with rapid-toggle interruption & fallback cleanup timer
  useEffect(() => {
    if (phaseTimerRef.current !== null) {
      window.clearTimeout(phaseTimerRef.current);
      phaseTimerRef.current = null;
    }
    clearCloseDelayTimer();

    cancelActiveDragScroll();
    const reduced = a11y.reduceMotion;

    if (open) {
      loggedThisOpenRef.current = false;
      setJustTappedEmotionId(null);
      setSheetGlowBurstId((n) => n + 1);
      mountedRef.current = true;
      setMounted(true);
      if (reduced) {
        setPhase('open');
      } else {
        setPhase('entering');
        phaseTimerRef.current = window.setTimeout(() => {
          setPhase('open');
          phaseTimerRef.current = null;
        }, 220);
      }
    } else if (mountedRef.current) {
      if (reduced) {
        mountedRef.current = false;
        setMounted(false);
        setJustTappedEmotionId(null);
        setPhase('open');
      } else {
        setPhase('exiting');
        phaseTimerRef.current = window.setTimeout(() => {
          mountedRef.current = false;
          setMounted(false);
          setJustTappedEmotionId(null);
          setPhase('open');
          phaseTimerRef.current = null;
        }, 180);
      }
    }

    return () => {
      if (phaseTimerRef.current !== null) {
        window.clearTimeout(phaseTimerRef.current);
        phaseTimerRef.current = null;
      }
    };
  }, [open, a11y.reduceMotion, clearCloseDelayTimer]);

  const handleCardAnimationEnd = useCallback(
    (e: React.AnimationEvent<HTMLDivElement>) => {
      if (e.target !== cardRef.current) return;
      if (phaseTimerRef.current !== null) {
        window.clearTimeout(phaseTimerRef.current);
        phaseTimerRef.current = null;
      }
      if (phaseRef.current === 'entering') {
        setPhase('open');
      } else if (phaseRef.current === 'exiting') {
        mountedRef.current = false;
        setMounted(false);
        setJustTappedEmotionId(null);
        setPhase('open');
      }
    },
    []
  );

  const clearSelectionResetTimer = useCallback(() => {
    if (selectionResetTimerRef.current !== null) {
      window.clearTimeout(selectionResetTimerRef.current);
      selectionResetTimerRef.current = null;
    }
  }, []);

  const handleSelectEmotion = useCallback(
    (emotion: EmotionDef) => {
      if (phaseRef.current === 'exiting' || loggedThisOpenRef.current) return;
      clearSelectionResetTimer();
      clearCloseDelayTimer();
      loggedThisOpenRef.current = true;
      setJustTappedEmotionId(emotion.id);
      setSheetGlowBurstId((n) => n + 1);
      // Immediate 1-tap logging with safe empty defaults for optional drivers & note
      onSubmit(emotion, [], '');
      if (a11y.reduceMotion) {
        onClose();
        return;
      }
      // Hold briefly so the tapped tile completes its M3 Expressive morph, color wave, border pulse, glow halo & quadrant choreography
      closeDelayTimerRef.current = window.setTimeout(() => {
        closeDelayTimerRef.current = null;
        onClose();
      }, INSTANT_CONFIRM_BEAT_MS);
    },
    [clearSelectionResetTimer, clearCloseDelayTimer, onSubmit, onClose, a11y.reduceMotion]
  );

  const effectiveSelectedIds = useMemo(
    () => (justTappedEmotionId ? [justTappedEmotionId] : selectedEmotionIds),
    [justTappedEmotionId, selectedEmotionIds]
  );

  const effectiveSelectedKey = (effectiveSelectedIds ?? []).join(',');

  // Reset any active selected emotion highlight inside Instant Check-In after 5000ms
  // and cancel cleanly on new selection, sheet close, or unmount.
  useEffect(() => {
    clearSelectionResetTimer();
    if (!open || !effectiveSelectedKey || loggedThisOpenRef.current) return;
    selectionResetTimerRef.current = window.setTimeout(() => {
      selectionResetTimerRef.current = null;
      setJustTappedEmotionId(null);
      onClearSelectionRef.current?.();
    }, INSTANT_SELECTION_RESET_MS);
    return clearSelectionResetTimer;
  }, [open, effectiveSelectedKey, clearSelectionResetTimer]);

  if (!mounted || typeof document === 'undefined') return null;

  const isExiting = phase === 'exiting';

  return createPortal(
    <div
      data-phase={phase}
      style={{
        zIndex: 'var(--z-sheet)',
        paddingTop: 'calc(var(--top-bar-height, 56px) + env(safe-area-inset-top, 0px))',
      }}
      className={`wb-quick-checkin-scrim fixed inset-0 flex h-screen [@supports(height:100dvh)]:h-[100dvh] items-stretch justify-center overflow-hidden p-0 ${
        isExiting ? 'pointer-events-none' : ''
      }`}
      onClick={() => {
        if (!isExiting) handleRequestClose();
      }}
    >
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-checkin-title"
        tabIndex={-1}
        data-phase={phase}
        onAnimationEnd={handleCardAnimationEnd}
        onClick={(e) => e.stopPropagation()}
        className={`wb-quick-checkin-card flex h-full min-h-0 w-full flex-col overflow-hidden border-t border-[var(--border-hairline)] focus:outline-none ${
          isExiting ? 'pointer-events-none' : ''
        }`}
      >
        <div className="mx-auto flex h-full min-h-0 w-full max-w-4xl flex-1 flex-col overflow-visible px-3.5 sm:px-6 lg:px-8">
          {/* Header anchored directly beneath Fixed Top Navbar with M3 Expressive close control */}
          <div className="shrink-0 border-b border-[var(--border-hairline)] py-2.5 sm:py-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 flex-1 flex-col justify-center">
                <h2
                  id="quick-checkin-title"
                  className="text-lg font-semibold leading-tight tracking-tight text-[var(--ink-primary)] sm:text-2xl"
                >
                  Instant Check-In
                </h2>
                <p className="mt-0.5 text-xs font-normal leading-snug text-[var(--ink-muted)] sm:text-sm">
                  {a11y.plainLanguage
                    ? 'Tap how you feel right now to save it immediately.'
                    : 'Tap any emotion to log immediately.'}
                </p>
              </div>
              <ExpressiveIconButton
                variant="standard"
                size={44}
                ariaLabel="Close Instant Check-In"
                data-no-drag-scroll="true"
                onClick={() => {
                  if (!isExiting) handleRequestClose();
                }}
                className="text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </ExpressiveIconButton>
            </div>
          </div>

          {/* Full-Viewport Equal-Height 2x8 Emotion Grid (zero scroll on tall screens; smooth scroll on short landscape viewports) */}
          <div
            className="hide-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto pt-2.5 sm:pt-3"
            style={{
              paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)',
            }}
          >
            <CompactEmotionMatrix
              selectedEmotions={effectiveSelectedIds}
              activeEmotion={activeEmotionId}
              onSelectEmotion={handleSelectEmotion}
              fitViewport
              layoutMode="sheet"
              patternAssist={a11y.patternAssist}
              reduceMotion={a11y.reduceMotion}
              animateEntrance={open && !isExiting}
              glowActive={Boolean(effectiveSelectedIds && effectiveSelectedIds.length > 0)}
              glowBurstId={sheetGlowBurstId}
              syncFocusKey={open}
              ariaLabel="Instant check-in 16 emotions"
            />
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
});
QuickCheckInSheet.displayName = 'QuickCheckInSheet';

/* ==========================================================================
   2. Routine Builder Modal (+ New Routine / Edit Routine)
   ========================================================================== */
interface RoutineBuilderModalProps {
  initial?: ScheduledRoutine | null;
  onClose: () => void;
  onSave: (routine: ScheduledRoutine) => void;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function formatTime12(hhmm: string): string {
  if (!/^\d{2}:\d{2}$/.test(hhmm)) return '3:00 PM';
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr || '00'} ${period}`;
}

function summarizeWeekdays(days: string[]): string {
  if (days.length === 7) return 'Daily';
  if (
    days.length === 5 &&
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].every((d) => days.includes(d))
  ) {
    return 'Mon–Fri';
  }
  if (days.length === 2 && days.includes('Sat') && days.includes('Sun')) {
    return 'Weekends';
  }
  return days.join(', ') || 'Unscheduled';
}

export const RoutineBuilderModal: React.FC<RoutineBuilderModalProps> = ({
  initial,
  onClose,
  onSave,
}) => {
  const modalRef = useRef<HTMLFormElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  useFocusTrap(modalRef, onClose, true);
  useDragToScroll(bodyRef, { axis: 'y' });

  const [name, setName] = useState(initial?.name ?? '');
  const [time, setTime] = useState(initial?.time ?? '15:00');
  const [weekdays, setWeekdays] = useState<string[]>(
    initial?.weekdays ?? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']
  );
  const [steps, setSteps] = useState<RoutineStepItem[]>(
    initial?.steps ?? [{ protocolId: 'breathing', durationMin: 2 }]
  );
  const [validationError, setValidationError] = useState('');
  const [validationField, setValidationField] = useState<
    'name' | 'time' | 'weekdays' | 'steps' | null
  >(null);

  const clearValidation = () => {
    if (validationError) setValidationError('');
    if (validationField) setValidationField(null);
  };

  const toggleDay = (d: string) => {
    setWeekdays((prev) => {
      const next = prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d];
      return WEEKDAYS.filter((wd) => next.includes(wd));
    });
    clearValidation();
  };

  const addBlock = (proto: ResetProtocol) => {
    setSteps((prev) => [...prev, { protocolId: proto.id, durationMin: proto.durationMin }]);
    clearValidation();
  };

  const removeStep = (idx: number) => {
    setSteps((prev) => prev.filter((_, i) => i !== idx));
    clearValidation();
  };

  const moveStep = (idx: number, direction: -1 | 1) => {
    setSteps((prev) => {
      const targetIdx = idx + direction;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(targetIdx, 0, item);
      return next;
    });
    clearValidation();
  };

  const adjustStepDuration = (idx: number, delta: number) => {
    setSteps((prev) =>
      prev.map((st, i) =>
        i === idx
          ? { ...st, durationMin: Math.max(1, Math.min(15, st.durationMin + delta)) }
          : st
      )
    );
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim().slice(0, 80);
    if (!trimmedName) {
      setValidationError('Please enter a name for this routine.');
      setValidationField('name');
      document.getElementById('routine-name')?.focus();
      return;
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      setValidationError('Please select a valid scheduled time.');
      setValidationField('time');
      document.getElementById('routine-time')?.focus();
      return;
    }
    if (weekdays.length === 0) {
      setValidationError('Select at least one active weekday.');
      setValidationField('weekdays');
      bodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (steps.length === 0) {
      setValidationError('Add at least one somatic building block to the sequence.');
      setValidationField('steps');
      bodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const sortedWeekdays = WEEKDAYS.filter((wd) => weekdays.includes(wd));

    onSave({
      id: initial?.id ?? `routine-${Date.now()}`,
      name: trimmedName,
      time,
      timeLabel: formatTime12(time),
      weekdays: sortedWeekdays,
      weekdayLabel: summarizeWeekdays(sortedWeekdays),
      steps: steps.map((st) => ({
        ...st,
        durationMin: Math.max(1, Math.min(15, Math.round(st.durationMin || 1))),
      })),
      enabled: initial?.enabled ?? true,
    });
    onClose();
  };

  const totalMin = steps.reduce((s, st) => s + st.durationMin, 0);

  return (
    <div
      style={{ zIndex: 'var(--z-modal)', backgroundColor: 'var(--scrim-bg)' }}
      className="fixed inset-0 flex items-end justify-center p-0 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <form
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="routine-builder-title"
        tabIndex={-1}
        noValidate
        onSubmit={handleSave}
        onClick={(e) => e.stopPropagation()}
        className="wb-surface flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl"
      >
        {/* Pinned Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4 sm:px-6">
          <h2
            id="routine-builder-title"
            className="text-lg font-semibold text-[var(--ink-primary)]"
          >
            {initial ? 'Edit Routine' : 'New Somatic Routine'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close routine builder"
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-[var(--ink-muted)] hover:bg-[var(--surface-hover)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Internally Scrollable Form Body */}
        <div ref={bodyRef} className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
          {validationError && (
            <div
              id="routine-builder-error"
              role="alert"
              className="rounded-xl border border-[var(--q-red-border)] bg-[var(--q-red-bg)] px-3.5 py-2.5 text-xs font-semibold text-[var(--q-red-fg)]"
            >
              {validationError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="routine-name"
                className="block text-xs font-medium text-[var(--ink-muted)]"
              >
                Routine name
              </label>
              <input
                id="routine-name"
                data-autofocus="true"
                type="text"
                maxLength={80}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  clearValidation();
                }}
                aria-invalid={validationField === 'name'}
                aria-describedby={validationField === 'name' ? 'routine-builder-error' : undefined}
                placeholder="e.g., Post-Work Transition"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 text-sm text-[var(--ink-primary)]"
              />
            </div>
            <div>
              <label
                htmlFor="routine-time"
                className="block text-xs font-medium text-[var(--ink-muted)]"
              >
                Time
              </label>
              <input
                id="routine-time"
                type="time"
                value={time}
                onChange={(e) => {
                  setTime(e.target.value);
                  clearValidation();
                }}
                aria-invalid={validationField === 'time'}
                aria-describedby={validationField === 'time' ? 'routine-builder-error' : undefined}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 text-sm text-[var(--ink-primary)] tabular-nums"
              />
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-xs font-medium text-[var(--ink-muted)]">Active weekdays</p>
            <div
              role="group"
              aria-label="Active weekdays"
              className="grid grid-cols-4 gap-1.5 sm:grid-cols-7"
            >
              {WEEKDAYS.map((d) => {
                const active = weekdays.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => toggleDay(d)}
                    aria-pressed={active}
                    className="min-h-[44px] min-w-[44px] rounded-lg px-2 text-xs font-semibold"
                    style={{
                      backgroundColor: active
                        ? 'var(--accent-primary)'
                        : 'var(--surface-subtle)',
                      color: active ? 'var(--accent-primary-ink)' : 'var(--ink-secondary)',
                    }}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--ink-muted)]">
                Sequence steps ({steps.length})
              </span>
              <span className="font-mono-tabular font-semibold text-[var(--ink-primary)]">
                {totalMin} min total
              </span>
            </div>
            {steps.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--border-strong)] p-3 text-xs text-[var(--ink-muted)]">
                Add at least one routine module below.
              </p>
            ) : (
              <div className="space-y-1.5">
                {steps.map((st, idx) => {
                  const proto = RESET_PROTOCOLS.find((p) => p.id === st.protocolId);
                  const stepLabel = proto?.shortTitle ?? st.protocolId;
                  return (
                    <div
                      key={`${st.protocolId}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] py-1.5 pl-3 pr-1.5 text-xs"
                    >
                      <span className="min-w-[9rem] flex-1 truncate font-medium text-[var(--ink-primary)]">
                        {String(idx + 1).padStart(2, '0')}. {stepLabel}
                      </span>
                      <div
                        role="group"
                        aria-label={`Order and duration controls for step ${idx + 1}, ${stepLabel}`}
                        className="ml-auto flex shrink-0 items-center gap-1"
                      >
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveStep(idx, -1)}
                          aria-label={`Move step ${idx + 1} up`}
                          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <ChevronUp className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === steps.length - 1}
                          onClick={() => moveStep(idx, 1)}
                          aria-label={`Move step ${idx + 1} down`}
                          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <ChevronDown className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={st.durationMin <= 1}
                          onClick={() => adjustStepDuration(idx, -1)}
                          aria-label={`Decrease duration for step ${idx + 1}`}
                          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] font-semibold text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          −
                        </button>
                        <span className="font-mono-tabular min-w-[36px] text-center text-xs font-semibold text-[var(--ink-primary)]">
                          {st.durationMin}m
                        </span>
                        <button
                          type="button"
                          disabled={st.durationMin >= 15}
                          onClick={() => adjustStepDuration(idx, 1)}
                          aria-label={`Increase duration for step ${idx + 1}`}
                          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] font-semibold text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          +
                        </button>
                        <button
                          type="button"
                          onClick={() => removeStep(idx)}
                          aria-label={`Remove step ${idx + 1}`}
                          className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg text-[var(--q-red-fg)] hover:bg-[var(--q-red-bg)]"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <p className="mb-2 text-xs font-medium text-[var(--ink-muted)]">
              Add routine module
            </p>
            <div className="flex flex-wrap gap-1.5">
              {RESET_PROTOCOLS.map((proto) => (
                <button
                  key={proto.id}
                  type="button"
                  onClick={() => addBlock(proto)}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-hover)]"
                >
                  <Plus className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  <span>{proto.shortTitle}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Pinned Footer */}
        <div
          className="flex shrink-0 justify-end gap-2 border-t border-[var(--border-hairline)] px-5 py-3.5 sm:px-6"
          style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.875rem)' }}
        >
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl border border-[var(--border-hairline)] px-4 text-xs font-semibold text-[var(--ink-secondary)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="min-h-[44px] rounded-xl px-5 text-xs font-semibold"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-primary-ink)',
            }}
          >
            Save Routine
          </button>
        </div>
      </form>
    </div>
  );
};

/* ==========================================================================
   3. Predictive Nudges Manage & Test Modal
   ========================================================================== */
interface NudgesModalProps {
  nudges: NudgeWindow[];
  dndEnabled: boolean;
  onToggleDnd: () => void;
  onToggleWindow: (id: string) => void;
  onTriggerTestNudge: (nudge: NudgeWindow) => void;
  onClose: () => void;
}

export const NudgesModal: React.FC<NudgesModalProps> = ({
  nudges,
  dndEnabled,
  onToggleDnd,
  onToggleWindow,
  onTriggerTestNudge,
  onClose,
}) => {
  const modalRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  useFocusTrap(modalRef, onClose, true);
  useDragToScroll(bodyRef, { axis: 'y' });

  return (
    <div
      style={{ zIndex: 'var(--z-modal)', backgroundColor: 'var(--scrim-bg)' }}
      className="fixed inset-0 flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="nudges-modal-title"
        tabIndex={-1}
        className="wb-surface flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2
              id="nudges-modal-title"
              className="text-lg font-semibold text-[var(--ink-primary)]"
            >
              Predictive Check-In Nudges
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              Low-energy windows detected from your local history
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close nudges modal"
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-[var(--ink-muted)] hover:bg-[var(--surface-hover)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div ref={bodyRef} className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
          <div className="flex items-center justify-between gap-3 rounded-xl bg-[var(--surface-subtle)] p-3.5">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--ink-primary)]">Do Not Disturb</p>
              <p className="text-xs text-[var(--ink-muted)]">
                Pause all predictive check-in prompts
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={dndEnabled}
              aria-label={`${dndEnabled ? 'DND On' : 'DND Off'} — Do Not Disturb all predictive nudges`}
              onClick={onToggleDnd}
              className="min-h-[44px] shrink-0 rounded-xl px-3.5 text-xs font-semibold"
              style={{
                backgroundColor: dndEnabled ? 'var(--q-red-bg)' : 'var(--surface-card)',
                color: dndEnabled ? 'var(--q-red-fg)' : 'var(--ink-primary)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              {dndEnabled ? 'DND On' : 'DND Off'}
            </button>
          </div>

          <div className="space-y-2.5">
            {nudges.map((n) => (
              <div
                key={n.id}
                className="space-y-2.5 rounded-xl border border-[var(--border-hairline)] p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--ink-primary)] tabular-nums">
                      {n.timeLabel} · {n.title}
                    </p>
                    <p className="text-xs text-[var(--ink-muted)]">{n.historicalBasis}</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={n.enabled}
                    aria-label={`${n.enabled ? 'Enabled' : 'Muted'} — ${n.timeLabel} ${n.title}`}
                    onClick={() => onToggleWindow(n.id)}
                    className="min-h-[44px] shrink-0 rounded-xl border border-[var(--border-hairline)] px-3 text-xs font-semibold"
                    style={{
                      backgroundColor: n.enabled
                        ? 'var(--accent-soft)'
                        : 'var(--surface-subtle)',
                      color: n.enabled ? 'var(--accent-primary)' : 'var(--ink-muted)',
                    }}
                  >
                    {n.enabled ? 'Enabled' : 'Muted'}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onTriggerTestNudge(n);
                    onClose();
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[var(--surface-subtle)] px-3.5 text-xs font-semibold text-[var(--accent-primary)] hover:bg-[var(--surface-hover)]"
                >
                  <Bell className="h-3.5 w-3.5" />
                  <span>Send Test Nudge Preview</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ==========================================================================
   4. Therapist Summary Modal (Printable & Copyable Clinical Overview)
   ========================================================================== */
interface TherapistSummaryModalProps {
  entries: MoodEntry[];
  biometrics: DailyBiometrics[];
  rangeDays: 7 | 30;
  todayDateKey?: string;
  deviceName?: string | null;
  wearableSensors?: {
    heartRateHrv: boolean;
    sleep: boolean;
    steps: boolean;
  };
  onClose: () => void;
}

export const TherapistSummaryModal: React.FC<TherapistSummaryModalProps> = ({
  entries,
  biometrics,
  rangeDays,
  todayDateKey,
  deviceName,
  wearableSensors,
  onClose,
}) => {
  const a11y = useAccessibility();
  const modalRef = useRef<HTMLDivElement>(null);
  const summaryPreRef = useRef<HTMLPreElement>(null);
  useFocusTrap(modalRef, onClose, true);
  useDragToScroll(summaryPreRef, { axis: 'y' });

  const [actionStatus, setActionStatus] = useState<
    'idle' | 'copied' | 'copy-failed' | 'print-failed' | 'download-failed'
  >('idle');
  const statusTimerRef = useRef<number | null>(null);
  const analytics = useMemo(
    () =>
      computeAnalytics(entries, biometrics, rangeDays, todayDateKey, {
        sensors: wearableSensors,
      }),
    [entries, biometrics, rangeDays, todayDateKey, wearableSensors]
  );
  const accountDisplayName = loadAccountState().profile.displayName;
  const summaryText = useMemo(
    () =>
      buildTherapistSummaryText(analytics, entries, {
        deviceName,
        displayName: accountDisplayName,
        sensors: wearableSensors,
      }),
    [analytics, entries, deviceName, accountDisplayName, wearableSensors]
  );

  useEffect(() => {
    return () => {
      if (statusTimerRef.current !== null) {
        window.clearTimeout(statusTimerRef.current);
      }
    };
  }, []);

  const showTransientStatus = (
    next: 'copied' | 'copy-failed' | 'print-failed' | 'download-failed'
  ) => {
    setActionStatus(next);
    if (statusTimerRef.current !== null) window.clearTimeout(statusTimerRef.current);
    statusTimerRef.current = window.setTimeout(() => {
      statusTimerRef.current = null;
      setActionStatus('idle');
    }, 2600);
  };

  const handleCopy = async () => {
    const copied = await safeCopyText(summaryText);
    showTransientStatus(copied ? 'copied' : 'copy-failed');
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      style={{ zIndex: 'var(--z-modal)', backgroundColor: 'var(--scrim-bg)' }}
      className="wb-print-root fixed inset-0 flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="therapist-summary-title"
        tabIndex={-1}
        className="wb-surface wb-print-sheet flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl p-5 sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[var(--bio-mint)]">
              {a11y.plainLanguage
                ? 'Ready to Share With Your Doctor or Therapist'
                : 'Structured Clinical Overview · Pattern Insight'}
            </p>
            <h2
              id="therapist-summary-title"
              className="mt-1 text-lg font-semibold text-[var(--ink-primary)]"
            >
              {a11y.plainLanguage
                ? `Care Team Summary (${analytics.rangeDays} Days)`
                : `Therapist Summary (${analytics.rangeDays}D)`}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Therapist Summary"
            className="wb-no-print flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--ink-muted)] hover:bg-[var(--surface-hover)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <pre
          ref={summaryPreRef}
          className="wb-print-scroll mt-4 flex-1 select-text overflow-y-auto whitespace-pre-wrap rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-4 font-mono-tabular text-xs leading-relaxed text-[var(--ink-primary)]"
        >
          {summaryText}
        </pre>

        <div className="wb-no-print mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-4 pb-[env(safe-area-inset-bottom,0px)]">
          <span aria-live="polite" className="text-xs font-medium text-[var(--ink-muted)]">
            {actionStatus === 'copied'
              ? 'Copied clinical summary to clipboard.'
              : actionStatus === 'copy-failed'
                ? 'Clipboard blocked. Use Download TXT instead.'
                : actionStatus === 'print-failed'
                  ? 'Printing is blocked in this preview. Use Download TXT instead.'
                  : actionStatus === 'download-failed'
                    ? 'Download blocked in this preview. Use Copy Summary instead.'
                    : ''}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (!safePrint()) {
                  showTransientStatus('print-failed');
                }
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3.5 text-xs font-semibold text-[var(--ink-primary)]"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const ok = downloadFile(
                  `wellbe-therapist-summary-${toLocalDateKey(new Date())}.txt`,
                  summaryText,
                  'text/plain;charset=utf-8'
                );
                if (!ok) {
                  showTransientStatus('download-failed');
                }
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3.5 text-xs font-semibold text-[var(--ink-primary)]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download TXT</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-primary-ink)',
              }}
            >
              {actionStatus === 'copied' ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{actionStatus === 'copied' ? 'Copied' : 'Copy Summary'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

/* ==========================================================================
   5. Intent-First Command Palette (Cmd/Ctrl + K — Liquid Glass + Keyboard Arrows)
   ========================================================================== */
interface CommandPaletteProps {
  onClose: () => void;
  onNavigateTab: (tab: AppTab) => void;
  onQuickLogEmotion: (emotion: EmotionDef) => void;
  onLaunchProtocol: (protocol: ResetProtocol) => void;
  onLaunchPanicAnchor: () => void;
  onOpenTherapistSummary: () => void;
  onOpenSettingsTab: (tab: SettingsTabId) => void;
  resetDurationMin?: number;
  onSyncWatch?: () => void;
  onSimulateWatchCheckIn?: (emotionId: string, note: string) => void;
  onSimulateStressSpike?: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  onClose,
  onNavigateTab,
  onQuickLogEmotion,
  onLaunchProtocol,
  onLaunchPanicAnchor,
  onOpenTherapistSummary,
  onOpenSettingsTab,
  resetDurationMin,
  onSyncWatch,
  onSimulateWatchCheckIn,
  onSimulateStressSpike,
}) => {
  const paletteRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useFocusTrap(paletteRef, onClose, true);
  useDragToScroll(listRef, { axis: 'y' });

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const q = query.trim().toLowerCase();

  const actions = useMemo(() => {
    const items: Array<{
      id: string;
      group: string;
      label: string;
      detail: string;
      icon: React.ReactNode;
      run: () => void;
    }> = [
      {
        id: 'panic',
        group: 'Routines',
        label: 'Voice Panic Anchor (Routines)',
        detail: 'Immediate voice-guided breathing sanctuary inside Routines',
        icon: <ShieldAlert className="h-4 w-4 text-[var(--q-red-fg)]" />,
        run: () => onLaunchPanicAnchor(),
      },
      ...RESET_PROTOCOLS.filter((p) => p.type !== 'panic').map((p) => {
        const effectiveMin =
          typeof resetDurationMin === 'number' && Number.isFinite(resetDurationMin)
            ? Math.max(1, Math.min(30, Math.round(resetDurationMin)))
            : p.durationMin;
        const effectiveProtocol =
          effectiveMin === p.durationMin
            ? p
            : { ...p, durationMin: effectiveMin, durationLabel: `${effectiveMin} min` };
        return {
          id: `proto-${p.id}`,
          group: 'Routines',
          label: p.type === 'gratitude' ? `${p.title} (Routines)` : p.title,
          detail: `${p.targetState} · ${effectiveProtocol.durationLabel}`,
          icon: <Wind className="h-4 w-4 text-[var(--accent-primary)]" />,
          run: () => onLaunchProtocol(effectiveProtocol),
        };
      }),
      {
        id: 'therapist',
        group: 'Analytics & Watch',
        label: 'Generate Therapist Summary',
        detail: 'Structured clinical overview from local data',
        icon: <FileText className="h-4 w-4 text-[var(--ink-secondary)]" />,
        run: () => onOpenTherapistSummary(),
      },
      ...(onSyncWatch
        ? [
            {
              id: 'watch-sync',
              group: 'Analytics & Watch',
              label: 'Sync Wearable Biometrics',
              detail: 'Refresh live wrist HRV, steps & recovery streams',
              icon: <Watch className="h-4 w-4 text-[var(--bio-mint)]" />,
              run: () => onSyncWatch(),
            },
          ]
        : []),
      ...(onSimulateWatchCheckIn
        ? [
            {
              id: 'watch-checkin',
              group: 'Analytics & Watch',
              label: 'Simulate Watch Check-In',
              detail: 'Log wrist Calm check-in & prepare Phone Handoff',
              icon: <Watch className="h-4 w-4 text-[var(--accent-primary)]" />,
              run: () =>
                onSimulateWatchCheckIn('calm', 'Watch wrist check-in synced on the go.'),
            },
          ]
        : []),
      ...(onSimulateStressSpike
        ? [
            {
              id: 'watch-stress',
              group: 'Analytics & Watch',
              label: 'Simulate Watch Stress Spike',
              detail: 'Update HR, HRV recovery & Burnout Gauge live',
              icon: <ShieldAlert className="h-4 w-4 text-[var(--q-red-fg)]" />,
              run: () => onSimulateStressSpike(),
            },
          ]
        : []),
      {
        id: 'settings-wearables',
        group: 'Settings',
        label: 'Open Settings → Devices (Pixel Watch)',
        detail: 'Sync biometrics or simulate watch check-in',
        icon: <Watch className="h-4 w-4 text-[var(--bio-mint)]" />,
        run: () => onOpenSettingsTab('wearables'),
      },
      {
        id: 'settings-account',
        group: 'Settings',
        label: 'Open Settings → Account, Identity & Billing',
        detail: 'Profile, password, biometrics, subscription & receipts',
        icon: <User className="h-4 w-4 text-[var(--accent-primary)]" />,
        run: () => onOpenSettingsTab('account'),
      },
      {
        id: 'settings-accessibility',
        group: 'Settings',
        label: 'Open Settings → Accessibility',
        detail: 'Themes, Calm Mode, High Contrast & sensory controls',
        icon: <SlidersHorizontal className="h-4 w-4 text-[var(--ink-secondary)]" />,
        run: () => onOpenSettingsTab('accessibility'),
      },
      {
        id: 'settings-support',
        group: 'Settings',
        label: 'Open Settings → Help & Support',
        detail: 'WELLBE+ Coach, NAMI resources & 988 lifeline',
        icon: <LifeBuoy className="h-4 w-4 text-[var(--brand-accent-text)]" />,
        run: () => onOpenSettingsTab('support'),
      },
      {
        id: 'settings-about',
        group: 'Settings',
        label: 'Open Settings → Legal & About',
        detail: 'App version, release notes, privacy policy, terms & defaults',
        icon: <Info className="h-4 w-4 text-[var(--ink-secondary)]" />,
        run: () => onOpenSettingsTab('about'),
      },
      ...(['today', 'routines', 'log', 'trends', 'coach'] as AppTab[]).map((t) => ({
        id: `tab-${t}`,
        group: 'Navigation',
        label: `Go to ${t.charAt(0).toUpperCase() + t.slice(1)}`,
        detail: 'Switch workspace view',
        icon: <Command className="h-4 w-4 text-[var(--ink-muted)]" />,
        run: () => onNavigateTab(t),
      })),
      ...EMOTIONS_16.map((em) => ({
        id: `log-${em.id}`,
        group: 'Instant Log Emotion',
        label: `Log feeling ${em.label}`,
        detail: `${em.quadrantLabel} quadrant`,
        icon: <AffectiveGlyph emotionId={em.id} quadrant={em.quadrant} size={16} />,
        run: () => onQuickLogEmotion(em),
      })),
    ];

    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.detail.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
    );
  }, [
    q,
    resetDurationMin,
    onLaunchPanicAnchor,
    onLaunchProtocol,
    onOpenTherapistSummary,
    onSyncWatch,
    onSimulateWatchCheckIn,
    onSimulateStressSpike,
    onOpenSettingsTab,
    onNavigateTab,
    onQuickLogEmotion,
  ]);

  const safeActiveIdx = Math.min(activeIndex, Math.max(0, actions.length - 1));
  const activeOptionId = actions[safeActiveIdx]
    ? `command-option-${actions[safeActiveIdx].id}`
    : undefined;
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const navModeRef = useRef<'keyboard' | 'pointer'>('keyboard');

  useEffect(() => {
    if (navModeRef.current !== 'keyboard') return;
    const el = optionRefs.current[safeActiveIdx];
    el?.scrollIntoView({ block: 'nearest' });
  }, [safeActiveIdx, actions.length]);

  const handleInputKeyDown = (e: React.KeyboardEvent) => {
    if (actions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      navModeRef.current = 'keyboard';
      setActiveIndex((i) => (i + 1) % actions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      navModeRef.current = 'keyboard';
      setActiveIndex((i) => (i - 1 + actions.length) % actions.length);
    } else if (e.key === 'Home') {
      e.preventDefault();
      navModeRef.current = 'keyboard';
      setActiveIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      navModeRef.current = 'keyboard';
      setActiveIndex(actions.length - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = actions[safeActiveIdx];
      if (target) {
        onClose();
        target.run();
      }
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      style={{ zIndex: 'var(--z-command)', backgroundColor: 'var(--scrim-bg)' }}
      className="fixed inset-0 flex items-start justify-center p-3 pt-[max(calc(env(safe-area-inset-top,0px)+1rem),10dvh)] sm:p-4 sm:pt-[max(calc(env(safe-area-inset-top,0px)+1.5rem),10dvh)]"
      onClick={onClose}
    >
      <div
        ref={paletteRef}
        role="dialog"
        aria-modal="true"
        aria-label="WELLBE+ Command Bar"
        tabIndex={-1}
        className="liquid-glass-strong flex max-h-[78dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center gap-2.5 border-b border-[var(--border-hairline)] px-4 py-2.5 focus-within:ring-2 focus-within:ring-inset focus-within:ring-[var(--focus-ring)]">
          <Search className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" aria-hidden="true" />
          <label htmlFor="command-bar-input" className="sr-only">
            Search commands, emotions, and somatic protocols
          </label>
          <input
            id="command-bar-input"
            data-autofocus="true"
            type="text"
            role="combobox"
            aria-expanded={actions.length > 0}
            aria-controls="command-bar-listbox"
            aria-autocomplete="list"
            aria-activedescendant={activeOptionId}
            value={query}
            onChange={(e) => {
              navModeRef.current = 'keyboard';
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder="Log an emotion, start 4-7-8 breathing, open Therapist Summary…"
            className="min-h-[44px] min-w-0 flex-1 bg-transparent text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command bar"
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg px-2.5 font-mono-tabular text-xs text-[var(--ink-muted)] hover:bg-[var(--surface-hover)]"
          >
            Esc
          </button>
        </div>

        <div
          id="command-bar-listbox"
          ref={listRef}
          role="listbox"
          aria-label="Command results"
          className="flex-1 overflow-y-auto p-2.5"
        >
          {actions.length === 0 ? (
            <p className="p-6 text-center text-xs text-[var(--ink-muted)]">
              No matching actions for &ldquo;{query}&rdquo;
            </p>
          ) : (
            actions.map((item, idx) => {
              const highlighted = idx === safeActiveIdx;
              return (
                <button
                  key={item.id}
                  id={`command-option-${item.id}`}
                  ref={(el) => {
                    optionRefs.current[idx] = el;
                  }}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={highlighted}
                  onMouseEnter={() => {
                    navModeRef.current = 'pointer';
                    setActiveIndex(idx);
                  }}
                  onClick={() => {
                    onClose();
                    item.run();
                  }}
                  className="flex min-h-[46px] w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors"
                  style={{
                    backgroundColor: highlighted ? 'var(--surface-hover)' : 'transparent',
                  }}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="shrink-0">{item.icon}</span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[var(--ink-primary)]">
                        {item.label}
                      </p>
                      <p className="truncate text-xs text-[var(--ink-muted)]">
                        {item.detail}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 text-xs font-medium text-[var(--ink-muted)]">
                    {item.group}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
