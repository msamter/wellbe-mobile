import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from 'motion/react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  FileJson,
  FileSpreadsheet,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Search,
  Trash2,
  Undo2,
  Watch,
  X,
} from 'lucide-react';
import { AppSettings, ContextTag, MoodBucket, MoodEntry } from '../types/wellbe';
import { CONTEXT_TAGS, MOOD_BUCKETS, toLocalDateKey } from '../data/wellbeData';
import { AffectiveGlyph, getQuadrantStyle } from './AffectiveGlyphs';
import { getEmotionPersonalGlow } from './CompactEmotionMatrix';
import { downloadFile, entriesToCsv } from '../utils/analytics';
import {
  useAccessibility,
  useEffectiveReduceMotion,
} from '../context/AccessibilityContext';
import { getM3Spring } from '../design/m3ExpressiveTokens';
import {
  ExpressiveButton,
  ExpressiveChip,
  ExpressiveIconButton,
} from './ExpressiveControls';

interface LogTabProps {
  isActive?: boolean;
  todayDateKey?: string;
  entries: MoodEntry[];
  settings: AppSettings;
  onDeleteEntry: (id: string) => void;
  onUpdateEntry?: (id: string, tags: ContextTag[], note: string) => void;
  onClearAll: () => void;
  onResetDemoData: () => void;
  onOpenQuickCheckIn: () => void;
  onNotify: (title: string, subtitle?: string) => void;
}

const FILTER_OPTIONS: Array<{ id: 'all' | MoodBucket; label: string; shortLabel: string }> = [
  { id: 'all', label: 'All', shortLabel: 'All' },
  ...MOOD_BUCKETS.map((b) => ({ id: b.id, label: b.label, shortLabel: b.shortLabel })),
];

const LONG_NOTE_THRESHOLD = 78;
const INLINE_UNDO_DURATION_MS = 5500;
const LOG_SPOTLIGHT_START_DELAY_MS = 90;
const LOG_SPOTLIGHT_FONT_DELAY_MS = 280;
const LOG_SPOTLIGHT_FONT_FALLBACK_MS = 680;
const LOG_SPOTLIGHT_GLOW_DURATION_MS = 4200;
const LOG_SPOTLIGHT_REDUCED_DURATION_MS = 2400;
const MAX_INITIAL_WAVE_ROWS = 14;
const WAVE_ROW_STEP_SEC = 0.04;

const LOG_TIME_FMT = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: '2-digit',
});
const LOG_TODAY_FMT = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
});
const LOG_DAY_FMT = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
});

interface MoodLogRowProps {
  entry: MoodEntry;
  rowOrderIdx: number;
  waveRunId: number;
  rowRadiusClass?: string;
  showQuadrantLabel: boolean;
  isNoteExpanded: boolean;
  isPendingDelete: boolean;
  isSpotlightActive?: boolean;
  spotlightFontPhase?: 'idle' | 'a' | 'b';
  spotlightFontBreathing?: boolean;
  spotlightRadiusClass?: string;
  onSpotlightFontEnd?: () => void;
  reduceMotion?: boolean;
  calmMode?: boolean;
  readingComfort: boolean;
  plainLanguage: boolean;
  onToggleExpandNote: (id: string) => void;
  onStartPendingDelete: (entry: MoodEntry) => void;
  onUndoPendingDelete: (entry: MoodEntry) => void;
  onPausePendingDelete: (id: string, reason: 'hover' | 'focus') => void;
  onResumePendingDelete: (id: string, reason: 'hover' | 'focus') => void;
  onSaveEdit?: (id: string, tags: ContextTag[], note: string) => void;
}

const MoodLogRow: React.FC<MoodLogRowProps> = React.memo(
  ({
    entry,
    rowOrderIdx,
    waveRunId,
    rowRadiusClass = 'rounded-2xl',
    showQuadrantLabel,
    isNoteExpanded,
    isPendingDelete,
    isSpotlightActive = false,
    spotlightFontPhase = 'idle',
    spotlightFontBreathing = false,
    spotlightRadiusClass = 'rounded-2xl',
    onSpotlightFontEnd,
    reduceMotion = false,
    calmMode = false,
    readingComfort,
    plainLanguage,
    onToggleExpandNote,
    onStartPendingDelete,
    onUndoPendingDelete,
    onPausePendingDelete,
    onResumePendingDelete,
    onSaveEdit,
  }) => {
    const [isEditing, setIsEditing] = useState(false);
    const [draftTags, setDraftTags] = useState<ContextTag[]>(() =>
      entry.tags.filter((t): t is ContextTag =>
        (CONTEXT_TAGS as readonly string[]).includes(t)
      )
    );
    const [draftNote, setDraftNote] = useState(entry.note ?? '');

    useEffect(() => {
      setIsEditing(false);
      setDraftTags(
        entry.tags.filter((t): t is ContextTag =>
          (CONTEXT_TAGS as readonly string[]).includes(t)
        )
      );
      setDraftNote(entry.note ?? '');
    }, [entry.id, entry.tags, entry.note]);

    useEffect(() => {
      if (isPendingDelete) setIsEditing(false);
    }, [isPendingDelete]);

    const qStyle = getQuadrantStyle(entry.quadrant);
    const secondaryQStyle =
      entry.isBlended && entry.secondaryQuadrant
        ? getQuadrantStyle(entry.secondaryQuadrant)
        : null;
    const personalGlow = getEmotionPersonalGlow(entry.emotionId, entry.quadrant);
    const spotlightGlowBg =
      entry.isBlended && entry.secondaryEmotionId && entry.secondaryQuadrant
        ? `linear-gradient(135deg, ${personalGlow} 0%, ${getEmotionPersonalGlow(
            entry.secondaryEmotionId,
            entry.secondaryQuadrant
          )} 100%)`
        : personalGlow;
    const parsedTs = new Date(entry.timestamp);
    const timeStr = Number.isNaN(parsedTs.getTime()) ? '' : LOG_TIME_FMT.format(parsedTs);
    const trimmedNote = entry.note.trim();
    const hasNote = trimmedNote.length > 0;
    const isLongNote = trimmedNote.length > LONG_NOTE_THRESHOLD;
    const cleanTags = entry.tags.filter((t) => t.trim().length > 0);

    const isInInitialWave = rowOrderIdx < MAX_INITIAL_WAVE_ROWS;
    const shouldAnimateWave = isInInitialWave && !reduceMotion;
    const waveDelay = shouldAnimateWave ? rowOrderIdx * WAVE_ROW_STEP_SEC : 0;
    const waveAmplitudeY = calmMode ? 10 : 20;
    const waveStartScale = calmMode ? 0.985 : 0.962;

    const rowWaveSpring = useMemo(
      () =>
        getM3Spring('defaultSpatial', {
          reduceMotion,
          calmMode,
          delay: waveDelay,
        }),
      [reduceMotion, calmMode, waveDelay]
    );

    const rowClassName = `wb-log-row relative flex items-center justify-between gap-2.5 px-3.5 py-2.5 transition-colors hover:bg-[var(--surface-hover)]/45 sm:px-4 sm:py-3 ${
      isSpotlightActive ? `wb-log-latest-spotlight ${spotlightRadiusClass}` : rowRadiusClass
    }`;
    const rowStyle = isSpotlightActive
      ? ({
          '--log-spotlight-border': qStyle.solid,
          '--log-spotlight-glow': spotlightGlowBg,
        } as React.CSSProperties)
      : undefined;

    const handleToggleDraftTag = (tag: ContextTag) => {
      setDraftTags((prev) =>
        prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
      );
    };

    const handleSaveInlineEdit = (e: React.FormEvent) => {
      e.preventDefault();
      onSaveEdit?.(entry.id, draftTags, draftNote.trim());
      setIsEditing(false);
    };

    const rowInteractionProps = isPendingDelete
      ? {
          onMouseEnter: () => onPausePendingDelete(entry.id, 'hover'),
          onMouseLeave: () => onResumePendingDelete(entry.id, 'hover'),
          onFocusCapture: () => onPausePendingDelete(entry.id, 'focus'),
          onBlurCapture: (e: React.FocusEvent<HTMLElement>) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              onResumePendingDelete(entry.id, 'focus');
            }
          },
        }
      : {};

    const rowInner = (
      <>
        {/* Material 3 Expressive Top-to-Bottom Tonal Wave Sheen (sweeps softly across each row in cascade order) */}
        {shouldAnimateWave && (
          <span
            key={`wave-sheen-${waveRunId}`}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
            style={{ borderRadius: 'inherit' }}
          >
            <m.span
              initial={{ x: '-115%', opacity: 0 }}
              animate={{ x: '115%', opacity: [0, calmMode ? 0.12 : 0.22, 0] }}
              transition={{
                duration: calmMode ? 0.62 : 0.56,
                delay: waveDelay + 0.04,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="absolute inset-y-0 left-0 w-3/4"
              style={{
                background: `linear-gradient(90deg, transparent 0%, color-mix(in srgb, ${personalGlow} 42%, transparent) 50%, transparent 100%)`,
              }}
            />
          </span>
        )}

        <div
          className={`relative z-[1] flex min-w-0 flex-1 items-start gap-2.5 transition-opacity duration-150 sm:gap-3 ${
            isPendingDelete ? 'opacity-75' : 'opacity-100'
          }`}
        >
          {/* RULER Quadrant Icon Box with pure-CSS GPU hover morph (zero React re-renders) */}
          <div
            data-spotlight={isSpotlightActive ? 'true' : undefined}
            className="wb-log-row-glyph flex h-8 w-8 shrink-0 items-center justify-center rounded-xl sm:h-9 sm:w-9"
            style={
              {
                backgroundColor: qStyle.bg,
                color: qStyle.fg,
                '--glyph-border': qStyle.border,
                '--glyph-border-active': qStyle.solid,
                '--glyph-glow': personalGlow,
              } as React.CSSProperties
            }
          >
            <AffectiveGlyph
              emotionId={entry.emotionId}
              quadrant={entry.quadrant}
              size={16}
            />
          </div>

          <div className="min-w-0 flex-1 space-y-0.5">
            {/* Single-Line Inline Header: Emotion · Quadrant · Time */}
            <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 leading-snug">
              <h3
                data-quadrant={entry.quadrant}
                data-bounce-phase={!reduceMotion ? spotlightFontPhase : 'idle'}
                onAnimationEnd={(e) => {
                  if (e.target === e.currentTarget && spotlightFontPhase !== 'idle') {
                    onSpotlightFontEnd?.();
                  }
                }}
                className={`wb-latest-emotion-label wb-log-spotlight-label text-sm font-semibold text-[var(--ink-primary)] sm:text-[15px] ${
                  isPendingDelete ? 'line-through decoration-[var(--ink-muted)]' : ''
                }`}
                style={
                  {
                    '--wb-latest-peak-scale': '1.14',
                    color: isSpotlightActive ? qStyle.fg : undefined,
                  } as React.CSSProperties
                }
              >
                <span
                  data-breathing={
                    !reduceMotion &&
                    spotlightFontBreathing &&
                    spotlightFontPhase === 'idle'
                      ? 'active'
                      : 'paused'
                  }
                  className="wb-latest-emotion-text wb-log-spotlight-text"
                >
                  {entry.emotionLabel}
                </span>
              </h3>
              {showQuadrantLabel && (
                <>
                  <span aria-hidden="true" className="text-xs text-[var(--ink-muted)]">
                    ·
                  </span>
                  <span className="text-xs font-medium" style={{ color: qStyle.fg }}>
                    {entry.quadrantLabel}
                  </span>
                  {secondaryQStyle &&
                    entry.secondaryQuadrantLabel &&
                    entry.secondaryQuadrantLabel !== entry.quadrantLabel && (
                      <>
                        <span aria-hidden="true" className="text-xs text-[var(--ink-muted)]">
                          +
                        </span>
                        <span
                          className="text-xs font-medium"
                          style={{ color: secondaryQStyle.fg }}
                        >
                          {entry.secondaryQuadrantLabel}
                        </span>
                      </>
                    )}
                </>
              )}
              {timeStr && (
                <>
                  <span aria-hidden="true" className="text-xs text-[var(--ink-muted)]">
                    ·
                  </span>
                  <time
                    dateTime={entry.timestamp}
                    className="text-xs font-normal text-[var(--ink-muted)] tabular-nums"
                  >
                    {timeStr}
                  </time>
                </>
              )}
              {entry.source === 'watch' && (
                <span
                  className="inline-flex items-center gap-0.5 whitespace-nowrap text-xs font-medium text-[var(--bio-mint)]"
                  title="Logged via Watch"
                >
                  <Watch className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="sr-only sm:not-sr-only">Watch</span>
                </span>
              )}
            </div>

            {isEditing ? (
              <form
                onSubmit={handleSaveInlineEdit}
                data-no-drag-scroll="true"
                className="mt-2 space-y-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-2.5"
              >
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Edit context tags">
                  {CONTEXT_TAGS.map((tag) => {
                    const active = draftTags.includes(tag);
                    return (
                      <ExpressiveChip
                        key={tag}
                        label={tag}
                        selected={active}
                        onClick={() => handleToggleDraftTag(tag)}
                        toneStyle={{
                          backgroundColor: active
                            ? 'var(--accent-primary)'
                            : 'var(--surface-card)',
                          color: active ? 'var(--accent-primary-ink)' : 'var(--ink-primary)',
                          border: `1px solid ${active ? 'var(--accent-primary)' : 'var(--border-hairline)'}`,
                        }}
                      />
                    );
                  })}
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <label htmlFor={`log-edit-note-${entry.id}`} className="sr-only">
                    Note for {entry.emotionLabel}
                  </label>
                  <input
                    id={`log-edit-note-${entry.id}`}
                    type="text"
                    maxLength={280}
                    value={draftNote}
                    onChange={(e) => setDraftNote(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.stopPropagation();
                        setIsEditing(false);
                      }
                    }}
                    placeholder="Add a brief note..."
                    className="min-h-[44px] flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                  />
                  <div className="flex shrink-0 items-center gap-1.5">
                    <ExpressiveButton
                      variant="outlined"
                      size="md"
                      onClick={() => setIsEditing(false)}
                    >
                      Cancel
                    </ExpressiveButton>
                    <ExpressiveButton
                      type="submit"
                      variant="filled"
                      size="md"
                      leadingIcon={<Check className="h-3.5 w-3.5" />}
                    >
                      Save
                    </ExpressiveButton>
                  </div>
                </div>
              </form>
            ) : (
              <>
                {/* Optional Context Tags */}
                {cleanTags.length > 0 && (
                  <p className="text-xs font-normal text-[var(--ink-muted)]">
                    {cleanTags.join(' · ')}
                  </p>
                )}

                {/* Optional Note Line (Expandable for Long Notes) */}
                {hasNote && (
                  <div className="flex items-start gap-1.5">
                    <p
                      className={`wb-prose min-w-0 flex-1 select-text text-xs leading-relaxed text-[var(--ink-secondary)] ${
                        isNoteExpanded || !isLongNote || readingComfort
                          ? 'break-words [overflow-wrap:anywhere]'
                          : 'truncate'
                      }`}
                    >
                      {entry.note}
                    </p>
                    {isLongNote && !readingComfort && (
                      <button
                        type="button"
                        data-no-drag-scroll="true"
                        onClick={() => onToggleExpandNote(entry.id)}
                        aria-expanded={isNoteExpanded}
                        aria-label={
                          isNoteExpanded
                            ? `Collapse note for ${entry.emotionLabel}`
                            : `Expand note for ${entry.emotionLabel}`
                        }
                        className="-my-1 inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-0.5 rounded px-2 text-xs font-semibold text-[var(--accent-primary)] hover:bg-[var(--accent-soft)]"
                      >
                        <span>{isNoteExpanded ? 'Less' : 'More'}</span>
                        {isNoteExpanded ? (
                          <ChevronUp className="h-3 w-3" />
                        ) : (
                          <ChevronDown className="h-3 w-3" />
                        )}
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        <div className="relative z-[1] flex shrink-0 items-center gap-1">
          {isPendingDelete ? (
            plainLanguage ? (
              <ExpressiveButton
                variant="tonal"
                size="md"
                selected
                data-no-drag-scroll="true"
                onClick={() => onUndoPendingDelete(entry)}
                leadingIcon={<Undo2 className="h-4 w-4 shrink-0" aria-hidden="true" />}
                aria-label={`Undo delete for ${entry.emotionLabel} entry at ${timeStr}`}
                title="Undo delete"
                className="relative z-[1]"
              >
                Undo
              </ExpressiveButton>
            ) : (
              <ExpressiveIconButton
                variant="filled"
                toggled
                size={44}
                data-no-drag-scroll="true"
                onClick={() => onUndoPendingDelete(entry)}
                ariaLabel={`Undo delete for ${entry.emotionLabel} entry at ${timeStr}`}
                title="Undo delete"
                className="relative z-[1]"
                style={{
                  backgroundColor: 'var(--brand-accent-soft)',
                  color: 'var(--brand-accent-text)',
                  border: '1px solid var(--brand-accent-border)',
                }}
              >
                <Undo2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              </ExpressiveIconButton>
            )
          ) : (
            <>
              {onSaveEdit && !isEditing && (
                plainLanguage ? (
                  <ExpressiveButton
                    variant="text"
                    size="md"
                    data-no-drag-scroll="true"
                    onClick={() => setIsEditing(true)}
                    leadingIcon={<Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                    aria-label={`Edit note and tags for ${entry.emotionLabel} entry at ${timeStr}`}
                    title="Edit note and tags"
                    className="text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)]"
                    style={{ color: 'var(--ink-muted)' }}
                  >
                    Edit
                  </ExpressiveButton>
                ) : (
                  <ExpressiveIconButton
                    variant="standard"
                    size={44}
                    data-no-drag-scroll="true"
                    onClick={() => setIsEditing(true)}
                    ariaLabel={`Edit note and tags for ${entry.emotionLabel} entry at ${timeStr}`}
                    title="Edit note and tags"
                    className="hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)]"
                  >
                    <Pencil className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </ExpressiveIconButton>
                )
              )}
              {plainLanguage ? (
                <ExpressiveButton
                  variant="text"
                  size="md"
                  data-entry-action="delete"
                  data-no-drag-scroll="true"
                  onClick={() => onStartPendingDelete(entry)}
                  leadingIcon={<Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />}
                  aria-label={`Delete ${entry.emotionLabel} entry at ${timeStr}`}
                  title="Delete entry"
                  className="text-[var(--ink-muted)] hover:bg-[var(--q-red-bg)] hover:text-[var(--q-red-fg)]"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  Delete
                </ExpressiveButton>
              ) : (
                <ExpressiveIconButton
                  variant="standard"
                  size={44}
                  data-entry-action="delete"
                  data-no-drag-scroll="true"
                  onClick={() => onStartPendingDelete(entry)}
                  ariaLabel={`Delete ${entry.emotionLabel} entry at ${timeStr}`}
                  title="Delete entry"
                  className="hover:bg-[var(--q-red-bg)] hover:text-[var(--q-red-fg)]"
                >
                  <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                </ExpressiveIconButton>
              )}
            </>
          )}
        </div>
      </>
    );

    if (!shouldAnimateWave) {
      return (
        <article
          data-entry-id={entry.id}
          data-pending-delete={isPendingDelete ? 'true' : 'false'}
          data-spotlight={isSpotlightActive ? 'active' : 'idle'}
          className={rowClassName}
          style={rowStyle}
          {...rowInteractionProps}
        >
          {rowInner}
        </article>
      );
    }

    return (
      <m.article
        data-entry-id={entry.id}
        data-pending-delete={isPendingDelete ? 'true' : 'false'}
        data-spotlight={isSpotlightActive ? 'active' : 'idle'}
        initial={{
          opacity: 0,
          y: waveAmplitudeY,
          scale: waveStartScale,
        }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={rowWaveSpring}
        className={rowClassName}
        style={rowStyle}
        {...rowInteractionProps}
      >
        {rowInner}
      </m.article>
    );
  }
);
MoodLogRow.displayName = 'MoodLogRow';

const LOG_PAGE_SIZE = 40;

export const LogTab: React.FC<LogTabProps> = React.memo(
  ({
    isActive = true,
    todayDateKey,
    entries,
    settings,
    onDeleteEntry,
    onUpdateEntry,
    onClearAll,
    onResetDemoData,
    onOpenQuickCheckIn,
    onNotify,
  }) => {
    const {
      calmMode,
      reduceMotion: a11yReduceMotion,
      hasReduceMotionOverride,
    } = useAccessibility();
    const appEffectiveReduceMotion = useEffectiveReduceMotion();
    const effectiveReduceMotion = hasReduceMotionOverride
      ? appEffectiveReduceMotion
      : Boolean(appEffectiveReduceMotion || settings.reduceMotion || a11yReduceMotion);

    const [activeBucket, setActiveBucket] = useState<'all' | MoodBucket>('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [visibleCount, setVisibleCount] = useState<number>(LOG_PAGE_SIZE);
    const [focusedFilterIdx, setFocusedFilterIdx] = useState(0);
    const focusedFilterIdxRef = useRef(0);
    focusedFilterIdxRef.current = focusedFilterIdx;
    const [menuOpen, setMenuOpen] = useState(false);
    const [menuAlign, setMenuAlign] = useState<'left' | 'right'>('right');
    const [confirmClear, setConfirmClear] = useState(false);
    const [expandedNoteIds, setExpandedNoteIds] = useState<Set<string>>(() => new Set());
    const [pendingDeleteIds, setPendingDeleteIds] = useState<Set<string>>(() => new Set());
    const [committedDeleteIds, setCommittedDeleteIds] = useState<Set<string>>(() => new Set());
    const [liveAnnouncement, setLiveAnnouncement] = useState('');
    const [waveRunId, setWaveRunId] = useState(0);
    const [spotlight, setSpotlight] = useState<{
      entryId: string;
      fontPhase: 'idle' | 'a' | 'b';
      fontBreathing: boolean;
    } | null>(null);
    const prevIsActiveRef = useRef(isActive);
    const prevBucketRef = useRef(activeBucket);
    const menuRef = useRef<HTMLDivElement>(null);
    const menuTriggerRef = useRef<HTMLButtonElement>(null);
    const filterBtnRefs = useRef<Array<HTMLButtonElement | null>>([]);
    const pendingDeadlinesRef = useRef<
      Map<
        string,
        {
          entryLabel: string;
          timerId: number | null;
          remainingMs: number;
          startedAt: number;
          pausedReasons: Set<'hover' | 'focus'>;
        }
      >
    >(new Map());
    const pendingDeleteIdsRef = useRef<Set<string>>(pendingDeleteIds);
    pendingDeleteIdsRef.current = pendingDeleteIds;
    const onDeleteEntryRef = useRef(onDeleteEntry);
    onDeleteEntryRef.current = onDeleteEntry;
    const announceSeqRef = useRef(0);
    // Tracks every entry ID the user has already seen while viewing Mood Log so the spotlight
    // fires strictly the first time you visit Log and see your most recently logged emotion.
    const seenOnLogIdsRef = useRef<Set<string>>(new Set());
    const spotlightStartTimerRef = useRef<number | null>(null);
    const spotlightFontDelayTimerRef = useRef<number | null>(null);
    const spotlightFontEndTimerRef = useRef<number | null>(null);
    const spotlightGlowEndTimerRef = useRef<number | null>(null);

    // Re-trigger the M3 Expressive top-to-bottom wave whenever entering the Mood Log tab or switching filter buckets
    useEffect(() => {
      const becameActive = isActive && !prevIsActiveRef.current;
      const bucketChanged = activeBucket !== prevBucketRef.current;
      prevIsActiveRef.current = isActive;
      prevBucketRef.current = activeBucket;

      if ((becameActive || (isActive && bucketChanged)) && !effectiveReduceMotion) {
        setWaveRunId((n) => n + 1);
      }
    }, [isActive, activeBucket, effectiveReduceMotion]);

    const clearSpotlightTimers = useCallback(() => {
      if (spotlightStartTimerRef.current !== null) {
        window.clearTimeout(spotlightStartTimerRef.current);
        spotlightStartTimerRef.current = null;
      }
      if (spotlightFontDelayTimerRef.current !== null) {
        window.clearTimeout(spotlightFontDelayTimerRef.current);
        spotlightFontDelayTimerRef.current = null;
      }
      if (spotlightFontEndTimerRef.current !== null) {
        window.clearTimeout(spotlightFontEndTimerRef.current);
        spotlightFontEndTimerRef.current = null;
      }
      if (spotlightGlowEndTimerRef.current !== null) {
        window.clearTimeout(spotlightGlowEndTimerRef.current);
        spotlightGlowEndTimerRef.current = null;
      }
    }, []);

    const handleSpotlightFontEnd = useCallback(() => {
      if (spotlightFontEndTimerRef.current !== null) {
        window.clearTimeout(spotlightFontEndTimerRef.current);
        spotlightFontEndTimerRef.current = null;
      }
      setSpotlight((curr) =>
        curr ? { ...curr, fontPhase: 'idle', fontBreathing: true } : null
      );
    }, []);

    const announcePolite = useCallback((message: string) => {
      announceSeqRef.current += 1;
      const suffix = announceSeqRef.current % 2 === 0 ? '\u200B' : '';
      setLiveAnnouncement(`${message}${suffix}`);
    }, []);

    const cancelAllPendingTimers = useCallback(() => {
      pendingDeadlinesRef.current.forEach((meta) => {
        if (meta.timerId !== null) {
          window.clearTimeout(meta.timerId);
        }
      });
      pendingDeadlinesRef.current.clear();
    }, []);

    const commitPendingDelete = useCallback(
      (id: string, entryLabel: string) => {
        pendingDeadlinesRef.current.delete(id);

        // Transfer keyboard focus off the expiring row so focus never falls back to document.body
        const activeEl = document.activeElement as HTMLElement | null;
        const activeRow = activeEl?.closest<HTMLElement>('[data-entry-id]');
        if (activeRow?.getAttribute('data-entry-id') === id) {
          const allRows = Array.from(document.querySelectorAll<HTMLElement>('[data-entry-id]'));
          const idx = allRows.indexOf(activeRow);
          const fallbackRow =
            (idx >= 0 && allRows[idx + 1]) || (idx > 0 && allRows[idx - 1]) || null;
          const nextBtn =
            fallbackRow?.querySelector<HTMLElement>('[data-entry-action="delete"]') ??
            fallbackRow?.querySelector<HTMLElement>('button');
          if (nextBtn) {
            nextBtn.focus({ preventScroll: true });
          } else {
            const targetChip = filterBtnRefs.current[focusedFilterIdxRef.current];
            const fallbackChip =
              targetChip && !targetChip.disabled ? targetChip : filterBtnRefs.current[0];
            fallbackChip?.focus({ preventScroll: true });
          }
        }

        setCommittedDeleteIds((prev) => {
          if (prev.has(id)) return prev;
          const next = new Set(prev);
          next.add(id);
          return next;
        });
        setPendingDeleteIds((prev) => {
          if (!prev.has(id)) return prev;
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
        onDeleteEntryRef.current(id);
        announcePolite(`Deleted ${entryLabel} entry.`);
      },
      [announcePolite]
    );

    const schedulePendingTimer = useCallback(
      (id: string, delayMs: number) => {
        const meta = pendingDeadlinesRef.current.get(id);
        if (!meta) return;
        if (meta.timerId !== null) {
          window.clearTimeout(meta.timerId);
          meta.timerId = null;
        }
        meta.startedAt = Date.now();
        meta.remainingMs = delayMs;
        meta.timerId = window.setTimeout(() => {
          commitPendingDelete(id, meta.entryLabel);
        }, delayMs);
      },
      [commitPendingDelete]
    );

    const handleStartPendingDelete = useCallback(
      (entry: MoodEntry) => {
        const id = entry.id;
        const prevMeta = pendingDeadlinesRef.current.get(id);
        if (prevMeta?.timerId !== null && prevMeta?.timerId !== undefined) {
          window.clearTimeout(prevMeta.timerId);
        }
        pendingDeadlinesRef.current.set(id, {
          entryLabel: entry.emotionLabel,
          timerId: null,
          remainingMs: INLINE_UNDO_DURATION_MS,
          startedAt: Date.now(),
          pausedReasons: new Set(),
        });

        setPendingDeleteIds((prev) => {
          if (prev.has(id)) return prev;
          const next = new Set(prev);
          next.add(id);
          return next;
        });

        announcePolite(
          `Deleting ${entry.emotionLabel} in 5.5 seconds. Focus or hover row to pause, or press Undo to keep this entry.`
        );

        schedulePendingTimer(id, INLINE_UNDO_DURATION_MS);
      },
      [announcePolite, schedulePendingTimer]
    );

    const handlePausePendingDelete = useCallback(
      (id: string, reason: 'hover' | 'focus') => {
        const meta = pendingDeadlinesRef.current.get(id);
        if (!meta) return;
        const wasPaused = meta.pausedReasons.size > 0;
        meta.pausedReasons.add(reason);
        if (!wasPaused && meta.timerId !== null) {
          window.clearTimeout(meta.timerId);
          meta.timerId = null;
          meta.remainingMs = Math.max(900, meta.remainingMs - (Date.now() - meta.startedAt));
        }
      },
      []
    );

    const handleResumePendingDelete = useCallback(
      (id: string, reason: 'hover' | 'focus') => {
        const meta = pendingDeadlinesRef.current.get(id);
        if (!meta) return;
        meta.pausedReasons.delete(reason);
        if (meta.pausedReasons.size === 0 && meta.timerId === null) {
          schedulePendingTimer(id, Math.max(900, meta.remainingMs));
        }
      },
      [schedulePendingTimer]
    );

    const handleUndoPendingDelete = useCallback(
      (entry: MoodEntry) => {
        const id = entry.id;
        const meta = pendingDeadlinesRef.current.get(id);
        if (meta?.timerId !== null && meta?.timerId !== undefined) {
          window.clearTimeout(meta.timerId);
        }
        pendingDeadlinesRef.current.delete(id);
        setPendingDeleteIds((prev) => {
          if (!prev.has(id)) return prev;
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
        announcePolite(`Restored ${entry.emotionLabel} entry.`);
      },
      [announcePolite]
    );

    const handleSaveEntryEdit = useCallback(
      (id: string, tags: ContextTag[], note: string) => {
        onUpdateEntry?.(id, tags, note);
        onNotify('Updated mood entry', tags.length > 0 ? tags.join(' · ') : 'Saved note update');
        announcePolite('Updated mood entry details.');
      },
      [onUpdateEntry, onNotify, announcePolite]
    );

    useEffect(() => {
      return () => {
        const idsToCommit = Array.from(pendingDeleteIdsRef.current);
        pendingDeleteIdsRef.current = new Set();
        cancelAllPendingTimers();
        clearSpotlightTimers();
        idsToCommit.forEach((id) => onDeleteEntryRef.current(id));
      };
    }, [cancelAllPendingTimers, clearSpotlightTimers]);

    // Close open Export & Data dropdown, clear any active first-visit spotlight, and flush/cancel per-row delete timers
    // when leaving the kept-mounted Mood Log tab so timers never fire off-tab
    useEffect(() => {
      if (!isActive) {
        setMenuOpen(false);
        setConfirmClear(false);
        clearSpotlightTimers();
        setSpotlight(null);
        const idsToCommit = Array.from(pendingDeleteIdsRef.current);
        pendingDeleteIdsRef.current = new Set();
        cancelAllPendingTimers();
        if (idsToCommit.length > 0) {
          setCommittedDeleteIds((prev) => {
            const next = new Set(prev);
            idsToCommit.forEach((id) => next.add(id));
            return next;
          });
          setPendingDeleteIds(new Set());
          idsToCommit.forEach((id) => onDeleteEntryRef.current(id));
        }
      }
    }, [isActive, cancelAllPendingTimers, clearSpotlightTimers]);

    const menuPanelRef = useRef<HTMLDivElement>(null);
    const menuKeyboardTargetRef = useRef<'first' | 'last' | null>(null);
    const confirmCancelBtnRef = useRef<HTMLButtonElement>(null);

    useLayoutEffect(() => {
      if (!menuOpen) return;
      const updateAlign = () => {
        const triggerRect = menuTriggerRef.current?.getBoundingClientRect();
        if (!triggerRect) return;
        const menuWidth = menuPanelRef.current?.offsetWidth ?? 256;
        const wouldOverflowLeft = triggerRect.right - menuWidth < 12;
        setMenuAlign(wouldOverflowLeft ? 'left' : 'right');
      };
      updateAlign();
      window.addEventListener('resize', updateAlign, { passive: true });
      return () => window.removeEventListener('resize', updateAlign);
    }, [menuOpen]);

    // Pointer-outside & Escape handler with clean focus return for Export & Data menu
    useEffect(() => {
      if (!menuOpen || !isActive) return;
      const keyboardTarget = menuKeyboardTargetRef.current;
      menuKeyboardTargetRef.current = null;
      let focusRaf: number | null = null;
      if (keyboardTarget) {
        focusRaf = window.requestAnimationFrame(() => {
          focusRaf = null;
          const items = Array.from(
            menuPanelRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []
          );
          if (items.length === 0) return;
          const targetEl = keyboardTarget === 'last' ? items[items.length - 1] : items[0];
          targetEl?.focus({ preventScroll: true });
        });
      }
      const handlePointerDown = (e: PointerEvent) => {
        if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
          setMenuOpen(false);
          setConfirmClear(false);
        }
      };
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          setMenuOpen(false);
          setConfirmClear(false);
          menuTriggerRef.current?.focus({ preventScroll: true });
        }
      };
      document.addEventListener('pointerdown', handlePointerDown);
      document.addEventListener('keydown', handleKeyDown);
      return () => {
        if (focusRaf !== null) window.cancelAnimationFrame(focusRaf);
        document.removeEventListener('pointerdown', handlePointerDown);
        document.removeEventListener('keydown', handleKeyDown);
      };
    }, [menuOpen, isActive]);

    useEffect(() => {
      if (!menuOpen || !confirmClear) return;
      const raf = window.requestAnimationFrame(() => {
        confirmCancelBtnRef.current?.focus({ preventScroll: true });
      });
      return () => window.cancelAnimationFrame(raf);
    }, [menuOpen, confirmClear]);

    const activeEntriesRef = useRef<MoodEntry[]>(entries);
    if (isActive) {
      activeEntriesRef.current = entries;
    }
    const effectiveEntries = isActive ? entries : activeEntriesRef.current;

    const visibleBaseEntries = useMemo(
      () =>
        committedDeleteIds.size === 0
          ? effectiveEntries
          : effectiveEntries.filter((entry) => !committedDeleteIds.has(entry.id)),
      [effectiveEntries, committedDeleteIds]
    );

    // Reset filter bucket back to All when all entries are cleared or deleted
    useEffect(() => {
      if (visibleBaseEntries.length === 0 && activeBucket !== 'all') {
        setActiveBucket('all');
        setFocusedFilterIdx(0);
      }
    }, [visibleBaseEntries.length, activeBucket]);

    // Prune stale expanded note & pending delete IDs whenever entries are externally removed or cleared
    useEffect(() => {
      if (!isActive) return;
      const validIds = new Set(effectiveEntries.map((entry) => entry.id));

      setExpandedNoteIds((prev) => {
        if (prev.size === 0) return prev;
        let changed = false;
        const next = new Set<string>();
        prev.forEach((id) => {
          if (validIds.has(id)) {
            next.add(id);
          } else {
            changed = true;
          }
        });
        return changed ? next : prev;
      });

      pendingDeadlinesRef.current.forEach((meta, id) => {
        if (!validIds.has(id)) {
          if (meta.timerId !== null) window.clearTimeout(meta.timerId);
          pendingDeadlinesRef.current.delete(id);
        }
      });

      setPendingDeleteIds((prev) => {
        if (prev.size === 0) return prev;
        let changed = false;
        const next = new Set<string>();
        prev.forEach((id) => {
          if (validIds.has(id)) {
            next.add(id);
          } else {
            changed = true;
          }
        });
        return changed ? next : prev;
      });

      setCommittedDeleteIds((prev) => {
        if (prev.size === 0) return prev;
        let changed = false;
        const next = new Set<string>();
        prev.forEach((id) => {
          if (validIds.has(id)) {
            next.add(id);
          } else {
            changed = true;
          }
        });
        return changed ? next : prev;
      });
    }, [isActive, effectiveEntries]);

    const bucketCounts = useMemo(() => {
      const counts: Record<string, number> = { all: visibleBaseEntries.length };
      MOOD_BUCKETS.forEach((b) => {
        counts[b.id] = 0;
      });
      visibleBaseEntries.forEach((e) => {
        if (e.bucket in counts) counts[e.bucket] += 1;
      });
      return counts;
    }, [visibleBaseEntries]);

    const normalizedSearch = searchQuery.trim().toLowerCase();

    const filteredEntries = useMemo(() => {
      const bucketFiltered =
        activeBucket === 'all'
          ? visibleBaseEntries
          : visibleBaseEntries.filter((e) => e.bucket === activeBucket);
      if (!normalizedSearch) return bucketFiltered;
      return bucketFiltered.filter((e) => {
        if (e.emotionLabel.toLowerCase().includes(normalizedSearch)) return true;
        if (e.quadrantLabel.toLowerCase().includes(normalizedSearch)) return true;
        if (e.secondaryEmotionLabel?.toLowerCase().includes(normalizedSearch)) return true;
        if (e.note.toLowerCase().includes(normalizedSearch)) return true;
        return e.tags.some((t) => t.toLowerCase().includes(normalizedSearch));
      });
    }, [visibleBaseEntries, activeBucket, normalizedSearch]);

    // Prune deleted entry IDs so seenOnLogIdsRef never grows unbounded across deletes
    useEffect(() => {
      const activeIds = new Set(entries.map((e) => e.id));
      for (const id of seenOnLogIdsRef.current) {
        if (!activeIds.has(id)) {
          seenOnLogIdsRef.current.delete(id);
        }
      }
    }, [entries]);

    // Trigger emotion-colored outline glow + sequential Quick Check-In quadrant font animation
    // strictly the first time the user visits Mood Log and sees their most recently logged emotion.
    useEffect(() => {
      if (!isActive || visibleBaseEntries.length === 0) {
        clearSpotlightTimers();
        setSpotlight(null);
        return;
      }

      const latest = visibleBaseEntries[0];
      const isLatestVisible =
        filteredEntries.length > 0 && filteredEntries[0].id === latest.id;

      if (!isLatestVisible) {
        clearSpotlightTimers();
        setSpotlight((curr) => (curr && curr.entryId !== latest.id ? null : curr));
        // Record non-latest visible entries as seen so deleting them never triggers false spotlights,
        // while keeping the unseen latest entry eligible once the user views it.
        filteredEntries.forEach((e) => {
          if (e.id !== latest.id) seenOnLogIdsRef.current.add(e.id);
        });
        return;
      }

      if (seenOnLogIdsRef.current.has(latest.id)) {
        visibleBaseEntries.forEach((e) => seenOnLogIdsRef.current.add(e.id));
        return;
      }

      // Mark all current entries as seen so revisiting Log or deleting top entry won't replay
      visibleBaseEntries.forEach((e) => seenOnLogIdsRef.current.add(e.id));

      clearSpotlightTimers();
      const targetId = latest.id;

      if (effectiveReduceMotion) {
        setSpotlight({ entryId: targetId, fontPhase: 'idle', fontBreathing: false });
        spotlightGlowEndTimerRef.current = window.setTimeout(() => {
          spotlightGlowEndTimerRef.current = null;
          setSpotlight((curr) => (curr?.entryId === targetId ? null : curr));
        }, LOG_SPOTLIGHT_REDUCED_DURATION_MS);
        return;
      }

      // Stage 1: Outline glow blooms in the emotion's color
      spotlightStartTimerRef.current = window.setTimeout(() => {
        spotlightStartTimerRef.current = null;
        setSpotlight({ entryId: targetId, fontPhase: 'idle', fontBreathing: false });

        // Stage 2: Then animate the emotion font in the exact Quick Check-In quadrant style
        spotlightFontDelayTimerRef.current = window.setTimeout(() => {
          spotlightFontDelayTimerRef.current = null;
          setSpotlight((curr) =>
            curr?.entryId === targetId
              ? { ...curr, fontPhase: 'a', fontBreathing: false }
              : curr
          );

          // Safety fallback if animationend doesn't fire (e.g. backgrounded tab)
          spotlightFontEndTimerRef.current = window.setTimeout(() => {
            spotlightFontEndTimerRef.current = null;
            setSpotlight((curr) =>
              curr?.entryId === targetId
                ? { ...curr, fontPhase: 'idle', fontBreathing: true }
                : curr
            );
          }, LOG_SPOTLIGHT_FONT_FALLBACK_MS);
        }, LOG_SPOTLIGHT_FONT_DELAY_MS);

        // Settle cleanly after the outline glow completes
        spotlightGlowEndTimerRef.current = window.setTimeout(() => {
          spotlightGlowEndTimerRef.current = null;
          setSpotlight((curr) => (curr?.entryId === targetId ? null : curr));
        }, LOG_SPOTLIGHT_GLOW_DURATION_MS);
      }, LOG_SPOTLIGHT_START_DELAY_MS);
    }, [isActive, visibleBaseEntries, filteredEntries, settings.reduceMotion, clearSpotlightTimers]);

    // Halt active font animation immediately if Reduce Motion turns on mid-spotlight
    useEffect(() => {
      if (!settings.reduceMotion) return;
      if (spotlightFontDelayTimerRef.current !== null) {
        window.clearTimeout(spotlightFontDelayTimerRef.current);
        spotlightFontDelayTimerRef.current = null;
      }
      if (spotlightFontEndTimerRef.current !== null) {
        window.clearTimeout(spotlightFontEndTimerRef.current);
        spotlightFontEndTimerRef.current = null;
      }
      setSpotlight((curr) =>
        curr ? { ...curr, fontPhase: 'idle', fontBreathing: false } : null
      );
    }, [settings.reduceMotion]);

    useEffect(() => {
      setVisibleCount(LOG_PAGE_SIZE);
    }, [activeBucket, normalizedSearch]);

    const visibleEntries = useMemo(
      () => filteredEntries.slice(0, visibleCount),
      [filteredEntries, visibleCount]
    );
    const remainingEntriesCount = Math.max(0, filteredEntries.length - visibleEntries.length);

    const groupedByDay = useMemo(() => {
      const map = new Map<string, MoodEntry[]>();
      visibleEntries.forEach((entry) => {
        const list = map.get(entry.dateKey) ?? [];
        list.push(entry);
        map.set(entry.dateKey, list);
      });
      const todayKey = todayDateKey ?? toLocalDateKey(new Date());
      let runningRowIdx = 0;
      return Array.from(map.entries()).map(([dateKey, dayEntries]) => {
        const parts = dateKey.split('-').map(Number);
        const validParts = parts.length === 3 && parts.every(Number.isFinite);
        const dt = validParts ? new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0) : null;
        const isValidDate = Boolean(dt && !Number.isNaN(dt.getTime()));
        const label = !isValidDate || !dt
          ? dateKey
          : dateKey === todayKey
            ? `Today · ${LOG_TODAY_FMT.format(dt)}`
            : LOG_DAY_FMT.format(dt);
        const startRowIdx = runningRowIdx;
        runningRowIdx += dayEntries.length;
        return { dateKey, label, entries: dayEntries, startRowIdx };
      });
    }, [visibleEntries, todayDateKey]);

    const toggleExpandNote = useCallback((id: string) => {
      setExpandedNoteIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    }, []);

    const handleFilterKeyDown = (e: React.KeyboardEvent, idx: number) => {
      const isEnabled = (i: number) => {
        const opt = FILTER_OPTIONS[i];
        return !(visibleBaseEntries.length === 0 && opt.id !== 'all');
      };
      const enabledIndices = FILTER_OPTIONS.map((_, i) => i).filter(isEnabled);
      if (enabledIndices.length === 0) return;

      let nextIdx = idx;
      if (e.key === 'ArrowRight') {
        const pos = enabledIndices.indexOf(idx);
        nextIdx = enabledIndices[(pos + 1) % enabledIndices.length];
      } else if (e.key === 'ArrowLeft') {
        const pos = enabledIndices.indexOf(idx);
        nextIdx = enabledIndices[(pos - 1 + enabledIndices.length) % enabledIndices.length];
      } else if (e.key === 'Home') {
        nextIdx = enabledIndices[0];
      } else if (e.key === 'End') {
        nextIdx = enabledIndices[enabledIndices.length - 1];
      } else {
        return;
      }

      e.preventDefault();
      setFocusedFilterIdx(nextIdx);
      setActiveBucket(FILTER_OPTIONS[nextIdx].id);
      filterBtnRefs.current[nextIdx]?.focus();
    };

    const handleExportJson = () => {
      if (entries.length === 0) {
        onNotify('Nothing to export', 'Log at least one check-in before exporting JSON');
        setMenuOpen(false);
        return;
      }
      const ok = downloadFile(
        `wellbe-mood-log-${toLocalDateKey(new Date())}.json`,
        JSON.stringify(entries, null, 2),
        'application/json'
      );
      if (ok) {
        onNotify('Exported JSON journal', `${entries.length} check-ins downloaded`);
      } else {
        onNotify('Download blocked', 'Unable to download JSON inside this preview frame');
      }
      setMenuOpen(false);
    };

    const handleExportCsv = () => {
      if (entries.length === 0) {
        onNotify('Nothing to export', 'Log at least one check-in before exporting CSV');
        setMenuOpen(false);
        return;
      }
      const ok = downloadFile(
        `wellbe-mood-log-${toLocalDateKey(new Date())}.csv`,
        entriesToCsv(entries),
        'text/csv;charset=utf-8'
      );
      if (ok) {
        onNotify('Exported CSV journal', `${entries.length} check-ins downloaded`);
      } else {
        onNotify('Download blocked', 'Unable to download CSV inside this preview frame');
      }
      setMenuOpen(false);
    };

    return (
      <div className="space-y-3.5 pb-[var(--page-bottom-clearance)]">
        {/* Polite Screen-Reader Status for Inline 3s Undo */}
        <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {liveAnnouncement}
        </div>

        {/* Header Row: Mood Log Title on top, Check-in Count Subheader underneath, Export & Data on right */}
        <section className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <div className="min-w-0">
              <h1
                className="text-xl font-semibold tracking-tight text-[var(--ink-primary)] sm:text-2xl"
                style={{ textWrap: 'balance' }}
              >
                Mood Log
              </h1>
              <p className="mt-0.5 text-xs font-normal text-[var(--ink-muted)] tabular-nums sm:text-sm">
                {activeBucket === 'all' && !normalizedSearch
                  ? `${visibleBaseEntries.length} Check-In${visibleBaseEntries.length === 1 ? '' : 's'} Saved`
                  : `Showing ${filteredEntries.length} of ${visibleBaseEntries.length} Saved`}
              </p>
            </div>

            <div className="relative shrink-0" ref={menuRef}>
              <ExpressiveButton
                ref={menuTriggerRef}
                id="log-export-menu-trigger"
                variant="outlined"
                size="md"
                selected={menuOpen}
                onClick={(e) => {
                  if (!menuOpen && e.detail === 0) {
                    menuKeyboardTargetRef.current = 'first';
                  }
                  setMenuOpen((o) => !o);
                  setConfirmClear(false);
                }}
                onKeyDown={(e) => {
                  if (menuOpen) {
                    if (e.key === 'ArrowDown' || e.key === 'Home') {
                      e.preventDefault();
                      if (confirmClear) {
                        confirmCancelBtnRef.current?.focus({ preventScroll: true });
                        return;
                      }
                      const first = menuPanelRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]');
                      first?.focus({ preventScroll: true });
                    } else if (e.key === 'ArrowUp' || e.key === 'End') {
                      e.preventDefault();
                      if (confirmClear) {
                        confirmCancelBtnRef.current?.focus({ preventScroll: true });
                        return;
                      }
                      const items = Array.from(
                        menuPanelRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ??
                          []
                      );
                      items[items.length - 1]?.focus({ preventScroll: true });
                    } else if (e.key === 'Tab') {
                      setMenuOpen(false);
                      setConfirmClear(false);
                    }
                    return;
                  }
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    menuKeyboardTargetRef.current = 'first';
                    setConfirmClear(false);
                    setMenuOpen(true);
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    menuKeyboardTargetRef.current = 'last';
                    setConfirmClear(false);
                    setMenuOpen(true);
                  }
                }}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-controls={menuOpen ? 'log-export-menu' : undefined}
                aria-label="Export and manage local log data"
                leadingIcon={<Download className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)] sm:h-4 sm:w-4" />}
                trailingIcon={<MoreHorizontal className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)] sm:h-4 sm:w-4" />}
              >
                Export &amp; Data
              </ExpressiveButton>

              {menuOpen && (
                <div
                  ref={menuPanelRef}
                  id="log-export-menu"
                  role="menu"
                  aria-labelledby="log-export-menu-trigger"
                  style={{ zIndex: 'var(--z-popover)' }}
                  onKeyDown={(e) => {
                    if (confirmClear) {
                      if (e.key === 'Tab') {
                        setMenuOpen(false);
                        setConfirmClear(false);
                        return;
                      }
                      if (
                        e.key === 'ArrowLeft' ||
                        e.key === 'ArrowRight' ||
                        e.key === 'ArrowUp' ||
                        e.key === 'ArrowDown'
                      ) {
                        e.preventDefault();
                        const buttons = Array.from(
                          menuPanelRef.current?.querySelectorAll<HTMLButtonElement>(
                            '[data-confirm-action]'
                          ) ?? []
                        );
                        if (buttons.length > 0) {
                          const curIdx = document.activeElement
                            ? buttons.indexOf(document.activeElement as HTMLButtonElement)
                            : -1;
                          const dir = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1;
                          buttons[(curIdx + dir + buttons.length) % buttons.length]?.focus({
                            preventScroll: true,
                          });
                        }
                      }
                      return;
                    }
                    const items = Array.from(
                      menuPanelRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ??
                        []
                    );
                    if (items.length === 0) return;
                    const activeEl = document.activeElement as HTMLButtonElement | null;
                    const curIdx = activeEl ? items.indexOf(activeEl) : -1;

                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      const next = items[(curIdx + 1 + items.length) % items.length];
                      next?.focus({ preventScroll: true });
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      const prev = items[(curIdx - 1 + items.length) % items.length];
                      prev?.focus({ preventScroll: true });
                    } else if (e.key === 'Home') {
                      e.preventDefault();
                      items[0]?.focus({ preventScroll: true });
                    } else if (e.key === 'End') {
                      e.preventDefault();
                      items[items.length - 1]?.focus({ preventScroll: true });
                    } else if (e.key === 'Tab') {
                      setMenuOpen(false);
                      setConfirmClear(false);
                    }
                  }}
                  className={`liquid-glass-strong absolute mt-1.5 w-64 max-w-[calc(100vw-2rem)] rounded-2xl p-2 ${
                    menuAlign === 'left' ? 'left-0' : 'right-0'
                  }`}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      handleExportJson();
                      menuTriggerRef.current?.focus({ preventScroll: true });
                    }}
                    className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-hover)]"
                  >
                    <FileJson className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
                    <span>Export Journal as JSON</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      handleExportCsv();
                      menuTriggerRef.current?.focus({ preventScroll: true });
                    }}
                    className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-hover)]"
                  >
                    <FileSpreadsheet className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
                    <span>Export Journal as CSV</span>
                  </button>
                  <div className="my-1.5 border-t border-[var(--border-hairline)]" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      cancelAllPendingTimers();
                      setPendingDeleteIds(new Set());
                      onResetDemoData();
                      setMenuOpen(false);
                      menuTriggerRef.current?.focus({ preventScroll: true });
                    }}
                    className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)]"
                  >
                    <RotateCcw className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
                    <span>Restore 30-Day Sample Data</span>
                  </button>
                  {entries.length > 0 &&
                    (!confirmClear ? (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => setConfirmClear(true)}
                        className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-medium text-[var(--q-red-fg)] hover:bg-[var(--q-red-bg)]"
                      >
                        <Trash2 className="h-4 w-4 shrink-0" />
                        <span>Clear All Local Entries</span>
                      </button>
                    ) : (
                      <div className="mt-1 rounded-xl bg-[var(--q-red-bg)] p-2.5">
                        <p className="text-xs font-medium text-[var(--q-red-fg)] tabular-nums">
                          Delete all {entries.length} local check-ins?
                        </p>
                        <div className="mt-2 flex gap-1.5">
                          <button
                            type="button"
                            data-confirm-action="confirm"
                            onClick={() => {
                              cancelAllPendingTimers();
                              setPendingDeleteIds(new Set());
                              onClearAll();
                              setConfirmClear(false);
                              setMenuOpen(false);
                              menuTriggerRef.current?.focus({ preventScroll: true });
                            }}
                            style={{
                              backgroundColor: 'var(--q-red-solid)',
                              color: 'var(--q-red-ink)',
                            }}
                            className="min-h-[44px] flex-1 rounded-lg text-xs font-semibold"
                          >
                            Confirm Clear
                          </button>
                          <button
                            ref={confirmCancelBtnRef}
                            type="button"
                            data-confirm-action="cancel"
                            onClick={() => {
                              setConfirmClear(false);
                              window.requestAnimationFrame(() => {
                                const items = Array.from(
                                  menuPanelRef.current?.querySelectorAll<HTMLButtonElement>(
                                    '[role="menuitem"]'
                                  ) ?? []
                                );
                                items[items.length - 1]?.focus({ preventScroll: true });
                              });
                            }}
                            className="min-h-[44px] rounded-lg bg-[var(--surface-card)] px-3 text-xs font-medium text-[var(--ink-primary)]"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>

          {/* Search Log by Emotion, Tag, or Note */}
          <div className="relative">
            <label htmlFor="log-search-input" className="sr-only">
              Filter mood logs by keyword or context tag
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
              aria-hidden="true"
            />
            <input
              id="log-search-input"
              type="search"
              data-no-drag-scroll="true"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search emotions, context tags, or notes..."
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] pl-9 pr-11 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                data-no-drag-scroll="true"
                onClick={() => setSearchQuery('')}
                aria-label="Clear log search"
                className="absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Compact Mood Bucket Filter Strip (Roving tabIndex) */}
          <div
            role="toolbar"
            aria-label="Mood bucket filters"
            className="flex flex-wrap items-center gap-1.5"
          >
            {FILTER_OPTIONS.map((opt, idx) => {
              const active = activeBucket === opt.id;
              const bucketDef = MOOD_BUCKETS.find((b) => b.id === opt.id);
              const qStyle = bucketDef ? getQuadrantStyle(bucketDef.quadrant) : null;
              const count = bucketCounts[opt.id] ?? 0;
              const isEmptyCorpus = visibleBaseEntries.length === 0 && opt.id !== 'all';
              return (
                <ExpressiveChip
                  key={opt.id}
                  ref={(el) => {
                    filterBtnRefs.current[idx] = el;
                  }}
                  label={opt.shortLabel}
                  count={count}
                  selected={active}
                  disabled={isEmptyCorpus}
                  showCheckOnSelect={!bucketDef}
                  className={opt.id === 'all' ? 'min-w-[44px] justify-center' : undefined}
                  icon={
                    bucketDef && qStyle ? (
                      <span style={{ color: qStyle.solid }}>
                        <AffectiveGlyph
                          bucket={bucketDef.id}
                          quadrant={bucketDef.quadrant}
                          size={12}
                        />
                      </span>
                    ) : undefined
                  }
                  tabIndex={focusedFilterIdx === idx ? 0 : -1}
                  onClick={() => {
                    setActiveBucket(opt.id);
                    setFocusedFilterIdx(idx);
                  }}
                  onKeyDown={(e) => handleFilterKeyDown(e, idx)}
                  aria-label={`${opt.label} (${count})`}
                  title={`${opt.label} (${count})`}
                  toneStyle={
                    opt.id === 'all'
                      ? {
                          backgroundColor: active
                            ? 'var(--accent-primary)'
                            : 'var(--surface-card)',
                          color: active
                            ? 'var(--accent-primary-ink)'
                            : 'var(--ink-primary)',
                          border: `1px solid ${active ? 'var(--accent-primary)' : 'var(--border-hairline)'}`,
                        }
                      : {
                          backgroundColor: active && qStyle ? qStyle.bg : 'var(--surface-card)',
                          color: active && qStyle ? qStyle.fg : 'var(--ink-primary)',
                          border: `1px solid ${active && qStyle ? qStyle.solid : 'var(--border-hairline)'}`,
                        }
                  }
                />
              );
            })}
          </div>
        </section>

        {/* Date-Grouped Chronological Feed */}
        {groupedByDay.length === 0 ? (
          <section
            data-stagger="0"
            className="wb-surface wb-stagger-card rounded-2xl p-8 text-center"
          >
            <p className="text-sm font-semibold text-[var(--ink-primary)]">
              No matching check-ins
            </p>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              {visibleBaseEntries.length === 0
                ? 'Log your first emotional check-in to start building local trend insights.'
                : normalizedSearch
                  ? 'No entries match your search and active filter.'
                  : 'Try switching back to All to inspect your full timeline.'}
            </p>
            <ExpressiveButton
              variant="filled"
              size="md"
              className="mt-3.5"
              onClick={
                visibleBaseEntries.length === 0
                  ? onOpenQuickCheckIn
                  : () => {
                      setActiveBucket('all');
                      setSearchQuery('');
                      setFocusedFilterIdx(0);
                    }
              }
            >
              {visibleBaseEntries.length === 0 ? 'Log First Check-In' : 'Show All Check-Ins'}
            </ExpressiveButton>
          </section>
        ) : (
          <div className="space-y-3">
            {groupedByDay.map((group) => {
              const isGroupAboveFold = group.startRowIdx < MAX_INITIAL_WAVE_ROWS;
              const shouldAnimateGroup = isGroupAboveFold && !effectiveReduceMotion;
              const groupDelay = shouldAnimateGroup
                ? Math.min(group.startRowIdx, 10) * WAVE_ROW_STEP_SEC
                : 0;
              const groupSpring = shouldAnimateGroup
                ? getM3Spring('defaultSpatial', {
                    reduceMotion: false,
                    calmMode,
                    delay: groupDelay,
                  })
                : undefined;

              const groupBody = (
                <>
                  <div className="mb-1.5 flex items-baseline justify-between px-1">
                    <h2 className="text-xs font-semibold tracking-tight text-[var(--ink-primary)] sm:text-sm">
                      {group.label}
                    </h2>
                    <span className="text-xs font-normal text-[var(--ink-muted)] tabular-nums">
                      {group.entries.length}{' '}
                      {group.entries.length === 1 ? 'entry' : 'entries'}
                    </span>
                  </div>

                  <div className="wb-surface divide-y divide-[var(--border-hairline)] rounded-2xl">
                    {group.entries.map((entry, entryIdx) => {
                      const rowOrderIdx = group.startRowIdx + entryIdx;
                      const isRowSpotlight = spotlight?.entryId === entry.id;
                      const rowRadiusClass =
                        group.entries.length === 1
                          ? 'rounded-2xl'
                          : entryIdx === 0
                            ? 'rounded-t-2xl'
                            : entryIdx === group.entries.length - 1
                              ? 'rounded-b-2xl'
                              : '';
                      const spotlightRadiusClass =
                        group.entries.length === 1
                          ? 'rounded-2xl'
                          : entryIdx === 0
                            ? 'rounded-t-2xl rounded-b-xl'
                            : entryIdx === group.entries.length - 1
                              ? 'rounded-t-xl rounded-b-2xl'
                              : 'rounded-xl';

                      return (
                        <MoodLogRow
                          key={entry.id}
                          entry={entry}
                          rowOrderIdx={rowOrderIdx}
                          waveRunId={waveRunId}
                          rowRadiusClass={rowRadiusClass}
                          showQuadrantLabel={
                            activeBucket === 'all' ||
                            Boolean(entry.isBlended) ||
                            settings.patternAssist
                          }
                          isNoteExpanded={expandedNoteIds.has(entry.id)}
                          isPendingDelete={pendingDeleteIds.has(entry.id)}
                          isSpotlightActive={isRowSpotlight}
                          spotlightFontPhase={isRowSpotlight ? spotlight.fontPhase : 'idle'}
                          spotlightFontBreathing={
                            isRowSpotlight ? spotlight.fontBreathing : false
                          }
                          spotlightRadiusClass={spotlightRadiusClass}
                          onSpotlightFontEnd={handleSpotlightFontEnd}
                          reduceMotion={effectiveReduceMotion}
                          calmMode={calmMode}
                          readingComfort={settings.readingComfort}
                          plainLanguage={settings.plainLanguage}
                          onToggleExpandNote={toggleExpandNote}
                          onStartPendingDelete={handleStartPendingDelete}
                          onUndoPendingDelete={handleUndoPendingDelete}
                          onPausePendingDelete={handlePausePendingDelete}
                          onResumePendingDelete={handleResumePendingDelete}
                          onSaveEdit={onUpdateEntry ? handleSaveEntryEdit : undefined}
                        />
                      );
                    })}
                  </div>
                </>
              );

              return (
                <section
                  key={group.dateKey}
                  aria-label={`Logs for ${group.label}`}
                  className={!isGroupAboveFold ? 'wb-log-day-group' : undefined}
                >
                  {shouldAnimateGroup ? (
                    <m.div
                      initial={{
                        opacity: 0,
                        y: calmMode ? 8 : 14,
                        scale: calmMode ? 0.992 : 0.982,
                      }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={groupSpring}
                    >
                      {groupBody}
                    </m.div>
                  ) : (
                    <div>{groupBody}</div>
                  )}
                </section>
              );
            })}

            {remainingEntriesCount > 0 && (
              <div className="flex justify-center pt-2">
                <ExpressiveButton
                  variant="outlined"
                  size="md"
                  data-no-drag-scroll="true"
                  className="max-w-full !whitespace-normal text-center leading-snug"
                  onClick={() => setVisibleCount((c) => c + LOG_PAGE_SIZE)}
                >
                  Show {Math.min(LOG_PAGE_SIZE, remainingEntriesCount)} more check-ins (
                  {remainingEntriesCount} remaining)
                </ExpressiveButton>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }
);
LogTab.displayName = 'LogTab';
