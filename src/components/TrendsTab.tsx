import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { m } from 'motion/react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, FileText, Sparkles } from 'lucide-react';
import { AppSettings, DailyBiometrics, MoodEntry } from '../types/wellbe';
import {
  CorrelationStats,
  DaySummaryPoint,
  TrendsAnalytics,
  computeAnalytics,
} from '../utils/analytics';
import { WearableSensors } from '../utils/wearablesStorage';
import { BurnoutGauge } from './BurnoutGauge';
import { getQuadrantStyle } from './AffectiveGlyphs';
import { useDragToScroll } from '../hooks/useDragToScroll';
import { safeAddMediaListener, safeMatchMedia } from '../utils/browser';
import {
  useAccessibility,
  useEffectiveReduceMotion,
} from '../context/AccessibilityContext';
import { getM3Spring, m3Shapes } from '../design/m3ExpressiveTokens';
import { ExpressiveButton, ExpressiveChip } from './ExpressiveControls';

const QUADRANT_PATTERN_MAP: Record<string, string> = {
  yellow: 'wb-pattern-yellow',
  green: 'wb-pattern-green',
  blue: 'wb-pattern-blue',
  red: 'wb-pattern-red',
  balanced: 'wb-pattern-balanced',
};

const TRENDS_TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: 'var(--surface-card)',
  border: '1px solid var(--border-strong)',
  borderRadius: '12px',
  fontSize: '12px',
  color: 'var(--ink-primary)',
  fontVariantNumeric: 'tabular-nums',
};

const MOOD_AREA_DOT = {
  r: 4,
  fill: 'var(--surface-card)',
  stroke: 'var(--accent-primary)',
  strokeWidth: 2,
};

const MOOD_AREA_ACTIVE_DOT = {
  r: 6,
  fill: 'var(--bio-mint)',
  stroke: 'var(--surface-card)',
  strokeWidth: 2,
};

const MOOD_LINE_DOT = {
  r: 3.5,
  fill: 'var(--accent-primary)',
};

const TRENDS_TOOLTIP_WRAPPER_STYLE: React.CSSProperties = {
  zIndex: 'var(--z-popover)' as unknown as number,
  pointerEvents: 'none',
};

const TOOLTIP_ALLOW_ESCAPE = { x: false, y: false };
const AXIS_TICK_STYLE = { fill: 'var(--chart-axis)', fontSize: 11 };
const MOOD_CHART_MARGIN = { top: 10, right: 22, left: 0, bottom: 0 };
const CORR_CHART_MARGIN = { top: 10, right: 4, left: 0, bottom: 0 };
const MOOD_DOMAIN: [number, number] = [1, 5];
const MOOD_TICKS = [1, 2, 3, 4, 5];
const BAR_RADIUS: [number, number, number, number] = [6, 6, 0, 0];

const formatTooltipFullDateLabel = (
  label: unknown,
  payload?: readonly { payload?: { fullDate?: string; label?: string } }[]
): string => {
  const fullDate = payload?.[0]?.payload?.fullDate;
  if (typeof fullDate === 'string' && fullDate.length > 0) return fullDate;
  return typeof label === 'string' || typeof label === 'number' ? String(label) : '';
};

const formatMoodTooltipValue = (value: unknown): [string, string] => [
  typeof value === 'number' && Number.isFinite(value)
    ? `${value.toFixed(2)} / 5.0`
    : 'No log',
  'Mood avg',
];

const formatCorrTooltipValue = (value: unknown, name: unknown): [string, string] => {
  const label = typeof name === 'string' ? name : String(name ?? '');
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return ['—', label];
  }
  if (label === 'Mood') {
    return [`${value.toFixed(2)} / 5.0`, 'Mood avg'];
  }
  if (label === 'Sleep (hrs)') {
    return [`${value.toFixed(1)}h`, 'Sleep (hrs)'];
  }
  if (label === 'Steps') {
    return [Math.round(value).toLocaleString(), 'Steps'];
  }
  return [value.toFixed(1), label];
};

const formatSleepTick = (v: number): string => `${v}h`;
const formatStepsTick = (v: number): string =>
  v >= 1000 ? `${Math.round(v / 1000)}k` : String(v);

interface FriendlyPatternCopy {
  headline: string;
  body: string;
}

function buildFriendlyPatternCopy(
  stats: CorrelationStats,
  metric: 'sleep' | 'steps',
  rangeDays: 7 | 30,
  fallbackAvgMood: number | null,
  isSensorPaused = false
): FriendlyPatternCopy {
  const periodWord = rangeDays === 7 ? 'week' : 'month';

  if (isSensorPaused) {
    return metric === 'sleep'
      ? {
          headline: 'Sleep sync is currently paused',
          body: 'Your sleep-to-mood comparison is tucked away while Sleep & Recovery tracking is paused in Devices Settings. Re-enable it anytime to compare rest and mood.',
        }
      : {
          headline: 'Step tracking is currently paused',
          body: 'Your movement-to-mood comparison is tucked away while Step Count tracking is paused in Devices Settings. Re-enable it anytime to compare daily steps and mood.',
        };
  }

  if (stats.sampleCount < 3) {
    return metric === 'sleep'
      ? {
          headline: 'Still getting to know your rhythm',
          body: 'Check in on a few more days to gently notice how sleep and mood tend to move together. No rush, log whenever it feels helpful.',
        }
      : {
          headline: 'Still getting to know your rhythm',
          body: 'Check in on a few more days to gently notice how daily movement and mood tend to move together. No rush, log whenever it feels helpful.',
        };
  }

  if (metric === 'sleep') {
    if (
      stats.liftDelta !== null &&
      stats.liftDelta > 0.15 &&
      stats.aboveAvg !== null &&
      stats.belowAvg !== null
    ) {
      return {
        headline: 'More restful nights often lined up with steadier days',
        body: `On days following 7+ hours of sleep, your mood averaged ${stats.aboveAvg.toFixed(1)}/5 compared with ${stats.belowAvg.toFixed(1)}/5 after shorter nights. Rest looks like a supportive anchor, not a strict rule.`,
      };
    }
    if (
      stats.liftDelta !== null &&
      stats.liftDelta < -0.15 &&
      stats.aboveAvg !== null &&
      stats.belowAvg !== null
    ) {
      return {
        headline: 'Your mood held steady even on shorter nights',
        body: `Check-ins averaged ${stats.belowAvg.toFixed(1)}/5 on shorter-sleep days compared with ${stats.aboveAvg.toFixed(1)}/5 after 7+ hours, suggesting daytime pacing and support mattered more this ${periodWord}.`,
      };
    }
    if (stats.aboveAvg !== null && stats.belowAvg === null) {
      return {
        headline: 'All logged days followed 7+ hours of sleep',
        body: `Across your ${stats.sampleCount} paired days this ${periodWord}, every tracked night reached 7+ hours with an average mood of ${stats.aboveAvg.toFixed(1)}/5.`,
      };
    }
    if (stats.belowAvg !== null && stats.aboveAvg === null) {
      return {
        headline: 'Logged days followed shorter sleep windows',
        body: `All ${stats.sampleCount} paired days this ${periodWord} fell below 7 hours of sleep, averaging ${stats.belowAvg.toFixed(1)}/5 mood. Logging across a longer night will unlock a direct comparison.`,
      };
    }
    const steadyAvg = stats.aboveAvg ?? stats.belowAvg ?? fallbackAvgMood;
    return {
      headline: 'Mood stayed fairly steady across different sleep lengths',
      body: `Over the past ${rangeDays} days, your mood stayed around ${steadyAvg !== null ? `${steadyAvg.toFixed(1)}/5` : 'a steady baseline'} across longer and shorter nights. Everyday moments and recovery breaks likely played just as big a role.`,
    };
  }

  if (
    stats.liftDelta !== null &&
    stats.liftDelta > 0.15 &&
    stats.aboveAvg !== null &&
    stats.belowAvg !== null
  ) {
    return {
      headline: 'More active days often paired with brighter check-ins',
      body: `Days with 7,500+ steps averaged ${stats.aboveAvg.toFixed(1)}/5 compared with ${stats.belowAvg.toFixed(1)}/5 on quieter days. Light movement can be a gentle boost whenever you have the energy.`,
    };
  }
  if (stats.liftDelta !== null && stats.liftDelta < -0.15) {
    return {
      headline: 'Quieter days aligned with calmer check-ins',
      body: `Lower-step days lined up with steadier moods this ${periodWord}, a gentle reminder that slower pacing and rest can be just as supportive as staying active.`,
    };
  }
  if (stats.aboveAvg !== null && stats.belowAvg === null) {
    return {
      headline: 'All logged days reached 7,500+ daily steps',
      body: `Every paired day this ${periodWord} met at least 7,500 steps with an average mood of ${stats.aboveAvg.toFixed(1)}/5, with no lower-step days to contrast yet.`,
    };
  }
  if (stats.belowAvg !== null && stats.aboveAvg === null) {
    return {
      headline: 'All logged days fell below 7,500 steps',
      body: `Across your ${stats.sampleCount} paired days this ${periodWord}, movement stayed under 7,500 steps with a ${stats.belowAvg.toFixed(1)}/5 average mood.`,
    };
  }
  return {
    headline: 'Mood stayed balanced across busier and quieter days',
    body: `Over the past ${rangeDays} days, your mood looked similar on higher- and lower-step days, pointing to comfortable pacing rather than any step target.`,
  };
}

interface TrendsTabProps {
  isActive?: boolean;
  todayDateKey?: string;
  entries: MoodEntry[];
  biometrics: DailyBiometrics[];
  rangeDays: 7 | 30;
  settings: AppSettings;
  wearableSensors: WearableSensors;
  onChangeRange: (days: 7 | 30) => void;
  onOpenTherapistSummary: () => void;
  onOpenWearableSettings: () => void;
  onLaunchBreathingReset: () => void;
}

export const TrendsTab: React.FC<TrendsTabProps> = React.memo(
  ({
    isActive = true,
    todayDateKey,
    entries,
    biometrics,
    rangeDays,
    settings,
    wearableSensors,
    onChangeRange,
    onOpenTherapistSummary,
    onOpenWearableSettings,
    onLaunchBreathingReset,
  }) => {
    const lastAnalyticsRef = useRef<TrendsAnalytics | null>(null);
    const analytics = useMemo(() => {
      if (!isActive && lastAnalyticsRef.current) {
        return lastAnalyticsRef.current;
      }
      const next = computeAnalytics(entries, biometrics, rangeDays, todayDateKey, {
        sensors: wearableSensors,
      });
      lastAnalyticsRef.current = next;
      return next;
    }, [isActive, entries, biometrics, rangeDays, todayDateKey, wearableSensors]);

    const a11y = useAccessibility();
    const effectiveReduceMotion = useEffectiveReduceMotion();
    const reduceMotion = a11y.hasReduceMotionOverride
      ? effectiveReduceMotion
      : Boolean(effectiveReduceMotion || settings.reduceMotion);
    const calmMode = Boolean(a11y.calmMode || settings.calmMode);

    const fastSpring = getM3Spring('fastSpatial', { reduceMotion, calmMode });
    const effectsSpring = getM3Spring('defaultEffects', { reduceMotion, calmMode });

    const defaultDateKey =
      analytics.last7Series[analytics.last7Series.length - 1]?.dateKey ?? '';
    const [selectedDateKey, setSelectedDateKey] = useState<string>(defaultDateKey);
    const [stripWindowStart, setStripWindowStart] = useState<number>(() =>
      Math.max(0, analytics.dailySeries.length - 7)
    );
    const [isNarrowScreen, setIsNarrowScreen] = useState<boolean>(
      () => safeMatchMedia('(max-width: 420px)')?.matches ?? false
    );

    const [corrMetric, setCorrMetric] = useState<'sleep' | 'steps'>('sleep');
    const [showDistCard, setShowDistCard] = useState(false);
    const [showPatternCard, setShowPatternCard] = useState(false);
    const [staggerActive, setStaggerActive] = useState(true);
    const trendsRootRef = useRef<HTMLDivElement>(null);
    const tooltipsDismissedRef = useRef(false);
    const dayStripRef = useRef<HTMLDivElement>(null);
    const dayBtnRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
    useDragToScroll(dayStripRef, { axis: 'x' });

    useEffect(() => {
      const t = window.setTimeout(() => setStaggerActive(false), 280);
      return () => window.clearTimeout(t);
    }, []);

    useEffect(() => {
      const mq = safeMatchMedia('(max-width: 420px)');
      if (!mq) return;
      const update = () => setIsNarrowScreen(mq.matches);
      update();
      return safeAddMediaListener(mq, update);
    }, []);

    useEffect(() => {
      setStripWindowStart(Math.max(0, analytics.dailySeries.length - 7));
    }, [rangeDays, analytics.dailySeries.length]);

    // Keep 'Now' or active day button visible inside horizontal strip on narrow (320px) screens
    useEffect(() => {
      if (!isActive || !dayStripRef.current) return;
      const strip = dayStripRef.current;
      const targetKey = selectedDateKey || defaultDateKey;
      const btn = targetKey ? dayBtnRefs.current.get(targetKey) : null;
      if (!btn) return;
      if (strip.scrollWidth <= strip.clientWidth + 2) return;
      const btnLeft = btn.offsetLeft;
      const btnRight = btnLeft + btn.offsetWidth;
      const viewLeft = strip.scrollLeft;
      const viewRight = viewLeft + strip.clientWidth;
      if (btnRight > viewRight - 4) {
        strip.scrollTo({
          left: btnRight - strip.clientWidth + 4,
          behavior: reduceMotion ? 'auto' : 'smooth',
        });
      } else if (btnLeft < viewLeft + 4) {
        strip.scrollTo({
          left: Math.max(0, btnLeft - 4),
          behavior: reduceMotion ? 'auto' : 'smooth',
        });
      }
    }, [isActive, selectedDateKey, defaultDateKey, reduceMotion, stripWindowStart]);

    // Dismiss stuck Recharts hover tooltips via DOM attribute on scroll/tap-outside (active only while Trends is visible)
    useEffect(() => {
      const setHidden = (hidden: boolean) => {
        if (tooltipsDismissedRef.current === hidden) return;
        tooltipsDismissedRef.current = hidden;
        const root = trendsRootRef.current;
        if (!root) return;
        if (hidden) {
          root.setAttribute('data-tooltips-hidden', 'true');
        } else {
          root.removeAttribute('data-tooltips-hidden');
        }
      };

      if (!isActive) {
        setHidden(true);
        return;
      }

      const handleScroll = () => setHidden(true);
      const handlePointerDown = (e: PointerEvent) => {
        if (tooltipsDismissedRef.current) return;
        const target = e.target as HTMLElement | null;
        if (!target?.closest('.wb-chart-surface')) {
          setHidden(true);
        }
      };
      window.addEventListener('scroll', handleScroll, { passive: true, capture: true });
      window.addEventListener('pointerdown', handlePointerDown, { passive: true });
      return () => {
        window.removeEventListener('scroll', handleScroll, true);
        window.removeEventListener('pointerdown', handlePointerDown);
      };
    }, [isActive]);

    const tooltipWrapperStyle = TRENDS_TOOLTIP_WRAPPER_STYLE;

    const revealTooltips = useCallback(() => {
      if (tooltipsDismissedRef.current) {
        tooltipsDismissedRef.current = false;
        trendsRootRef.current?.removeAttribute('data-tooltips-hidden');
      }
    }, []);

    // Keep selectedDateKey valid whenever rangeDays or underlying series updates
    useEffect(() => {
      const exists = analytics.dailySeries.some((d) => d.dateKey === selectedDateKey);
      if (!exists && defaultDateKey) {
        setSelectedDateKey(defaultDateKey);
      }
    }, [analytics.dailySeries, selectedDateKey, defaultDateKey]);

    const selectedDay: DaySummaryPoint | undefined = useMemo(() => {
      return (
        analytics.dailySeries.find((d) => d.dateKey === selectedDateKey) ??
        analytics.last7Series[analytics.last7Series.length - 1]
      );
    }, [analytics.dailySeries, analytics.last7Series, selectedDateKey]);

    const stripDays = useMemo(() => {
      if (rangeDays === 7) return analytics.last7Series;
      const maxStart = Math.max(0, analytics.dailySeries.length - 7);
      const clampedStart = Math.max(0, Math.min(maxStart, stripWindowStart));
      return analytics.dailySeries.slice(clampedStart, clampedStart + 7);
    }, [rangeDays, analytics.last7Series, analytics.dailySeries, stripWindowStart]);

    const selectedDayTags = useMemo(() => {
      if (!selectedDay) return [] as string[];
      const seen = new Set<string>();
      const tags: string[] = [];
      for (const entry of selectedDay.entries) {
        for (const tag of entry.tags) {
          const trimmed = tag.trim();
          if (trimmed && !seen.has(trimmed)) {
            seen.add(trimmed);
            tags.push(trimmed);
            if (tags.length >= 3) return tags;
          }
        }
      }
      return tags;
    }, [selectedDay]);

    const handleSelectDay = useCallback(
      (dateKey: string) => {
        setSelectedDateKey(dateKey);
        if (rangeDays === 30) {
          const idx = analytics.dailySeries.findIndex((d) => d.dateKey === dateKey);
          if (idx >= 0) {
            setStripWindowStart((curr) => {
              if (idx >= curr && idx < curr + 7) return curr;
              const maxStart = Math.max(0, analytics.dailySeries.length - 7);
              return Math.max(0, Math.min(maxStart, idx - 3));
            });
          }
        }
      },
      [rangeDays, analytics.dailySeries]
    );

    const chartSeries = useMemo(
      () =>
        analytics.dailySeries.map((d) => ({
          dateKey: d.dateKey,
          label: rangeDays === 7 ? d.shortDay : d.fullDateLabel,
          fullDate: d.fullDateLabel,
          mood: d.avgMood,
          minMood: d.minMood,
          maxMood: d.maxMood,
          sleepQuality: d.hasBiometric ? d.biometric.sleepQuality : null,
          sleepHours: d.hasBiometric ? d.biometric.sleepHours : null,
          steps: d.hasBiometric ? d.biometric.steps : null,
          hrv: d.hasBiometric ? d.biometric.hrvMs : null,
          restingHr: d.hasBiometric ? d.biometric.restingHr : null,
          count: d.count,
        })),
      [analytics.dailySeries, rangeDays]
    );

    const handleChartClick = useCallback(
      (state: { activeTooltipIndex?: unknown } | null | undefined) => {
        const rawIdx = state?.activeTooltipIndex;
        const idx =
          typeof rawIdx === 'number'
            ? rawIdx
            : typeof rawIdx === 'string' && rawIdx.trim() !== ''
              ? Number.parseInt(rawIdx, 10)
              : -1;
        const item = Number.isInteger(idx) && idx >= 0 ? chartSeries[idx] : undefined;
        if (item?.dateKey) handleSelectDay(item.dateKey);
      },
      [chartSeries, handleSelectDay]
    );

    const activeCorrStats =
      corrMetric === 'sleep' ? analytics.sleepCorrelation : analytics.stepsCorrelation;

    const isMetricSensorPaused =
      corrMetric === 'sleep' ? !wearableSensors.sleep : !wearableSensors.steps;

    const friendlyPattern = useMemo(
      () =>
        buildFriendlyPatternCopy(
          activeCorrStats,
          corrMetric,
          rangeDays,
          analytics.avgScore,
          isMetricSensorPaused
        ),
      [activeCorrStats, corrMetric, rangeDays, analytics.avgScore, isMetricSensorPaused]
    );

    const avgDailySteps = useMemo(() => {
      if (!wearableSensors.steps) return null;
      const valid = analytics.dailySeries
        .filter((d) => d.hasBiometric && Number.isFinite(d.biometric.steps))
        .map((d) => d.biometric.steps);
      if (valid.length === 0) return null;
      return Math.round(valid.reduce((acc, v) => acc + v, 0) / valid.length);
    }, [analytics.dailySeries, wearableSensors.steps]);

    const chartDomains = useMemo(() => {
      const bioDays = analytics.dailySeries.filter((d) => d.hasBiometric);
      const sleepVals = bioDays
        .map((d) => d.biometric.sleepHours)
        .filter((v) => typeof v === 'number' && Number.isFinite(v));
      const stepVals = bioDays
        .map((d) => d.biometric.steps)
        .filter((v) => typeof v === 'number' && Number.isFinite(v));
      const maxSleep = sleepVals.length > 0 ? Math.max(...sleepVals) : 9;
      const maxSteps = stepVals.length > 0 ? Math.max(...stepVals) : 10000;

      const sleepOverlay: [number, number] = [0, Math.ceil(Math.max(10, maxSleep + 0.5))];
      const stepsOverlay: [number, number] = [
        0,
        Math.max(12000, Math.ceil((maxSteps + 1000) / 2000) * 2000),
      ];
      return { sleepOverlay, stepsOverlay };
    }, [analytics.dailySeries]);

    const xAxisInterval =
      rangeDays === 30 ? (isNarrowScreen ? 5 : 4) : isNarrowScreen ? 1 : 0;

    return (
      <div
        ref={trendsRootRef}
        className="wb-trends-root wb-calm-stack space-y-6 pb-[var(--page-bottom-clearance)] lg:space-y-7"
      >
        {/* Header & Controls: Expressive Display Title + Therapist Summary + 7D/30D Toggle */}
        <section className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <div className="wb-m3-eyebrow flex items-center gap-1.5 text-[var(--ink-muted)]">
              <span
                className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--bio-mint)]"
                aria-hidden="true"
              />
              <span>
                {settings.plainLanguage ? 'Mood & Watch Overview' : 'Live Biometrics'}
              </span>
            </div>
            <h1 className="wb-m3-display mt-1 text-[30px] text-[var(--ink-primary)] sm:text-[36px]">
              Trends
            </h1>
            <m.p
              key={`${rangeDays}-${analytics.rangeLabel}`}
              initial={reduceMotion ? false : { opacity: 0.45, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              transition={effectsSpring}
              className="mt-1 text-sm font-medium text-[var(--ink-secondary)] tabular-nums"
            >
              {analytics.rangeLabel}
            </m.p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* 7D / 30D M3 Expressive Range Toggle (Pill track + Pill -> Squircle morph) */}
            <div
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-1"
              role="group"
              aria-label="Analytics time range"
            >
              {([7, 30] as const).map((days) => {
                const active = rangeDays === days;
                return (
                  <ExpressiveChip
                    key={days}
                    label={`${days}D`}
                    selected={active}
                    showCheckOnSelect={false}
                    onClick={() => onChangeRange(days)}
                    className="wb-m3-label-strong min-h-[44px] min-w-[52px] justify-center"
                    toneStyle={
                      active
                        ? {
                            backgroundColor: 'var(--accent-primary)',
                            color: 'var(--accent-primary-ink)',
                            border: '1px solid var(--accent-primary)',
                          }
                        : {
                            backgroundColor: 'transparent',
                            color: 'var(--ink-secondary)',
                            border: '1px solid transparent',
                          }
                    }
                  />
                );
              })}
            </div>

            {/* Therapist Summary Generator */}
            <ExpressiveButton
              variant="filled"
              size="md"
              onClick={onOpenTherapistSummary}
              leadingIcon={<FileText className="h-3.5 w-3.5" />}
              className="wb-m3-label-strong"
            >
              {settings.plainLanguage ? 'Care Team Summary' : 'Therapist Summary'}
            </ExpressiveButton>
          </div>
        </section>

        {/* Focus Mode Disclosure for Emotional Distribution */}
        {settings.focusMode && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-4 py-3.5">
            <div className="min-w-0">
              <p className="wb-m3-eyebrow text-[var(--ink-muted)]">Focus Mode</p>
              <p className="wb-m3-headline mt-0.5 text-[15px] text-[var(--ink-primary)]">
                {settings.plainLanguage ? 'Mood Breakdown' : 'Emotional Distribution'}
              </p>
              <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                Open your {rangeDays}-day mix of affective quadrants whenever helpful.
              </p>
            </div>
            <ExpressiveButton
              variant="outlined"
              size="md"
              selected={showDistCard}
              aria-expanded={showDistCard}
              aria-controls="trends-emotional-distribution-card"
              onClick={() => setShowDistCard((v) => !v)}
              trailingIcon={
                showDistCard ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )
              }
            >
              {showDistCard ? 'Hide Breakdown' : 'Show Breakdown'}
            </ExpressiveButton>
          </div>
        )}

        {/* Emotional Distribution (Top Spotlight — GPU-safe spring scaleX) */}
        {(!settings.focusMode || showDistCard) && (
          <section
            id="trends-emotional-distribution-card"
            aria-labelledby="emotional-dist-heading"
            data-stagger={staggerActive ? '0' : undefined}
            className={`wb-surface ${staggerActive ? 'wb-stagger-card ' : ''}min-w-0 rounded-[24px] p-4 sm:p-5`}
          >
            <div className="flex flex-wrap items-start justify-between gap-2.5">
              <div className="min-w-0">
                <p className="wb-m3-eyebrow text-[var(--ink-muted)]">
                  {settings.plainLanguage ? 'Mood Mix' : 'Affective Spectrum'}
                </p>
                <h2
                  id="emotional-dist-heading"
                  className="wb-m3-headline mt-1 text-[18px] text-[var(--ink-primary)] sm:text-[19px]"
                >
                  {settings.plainLanguage ? 'Mood Breakdown' : 'Emotional Distribution'}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                  {settings.plainLanguage
                    ? 'Share of check-ins across your 5 mood groups'
                    : 'Proportion of check-ins across all 5 affective buckets'}
                </p>
              </div>
              {analytics.totalLoggedInRange > 0 && (
                <m.span
                  key={`dist-count-${rangeDays}-${analytics.totalLoggedInRange}`}
                  initial={reduceMotion ? false : { opacity: 0.5, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={fastSpring}
                  className="wb-m3-label-strong inline-flex items-center rounded-full border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 py-1 text-xs text-[var(--ink-secondary)] tabular-nums"
                >
                  {analytics.totalLoggedInRange}{' '}
                  {analytics.totalLoggedInRange === 1 ? 'log' : 'logs'} · {rangeDays}D
                </m.span>
              )}
            </div>

            {analytics.totalLoggedInRange === 0 ? (
              <div className="mt-4 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-subtle)] p-5 text-center text-xs text-[var(--ink-muted)]">
                Log a check-in to see your {rangeDays}-day emotional distribution.
              </div>
            ) : (
              <div className="mt-4 space-y-3.5">
                {analytics.distribution
                  .filter((bucket) => bucket.count > 0)
                  .map((bucket, idx) => {
                    const qStyle = getQuadrantStyle(bucket.quadrant);
                    const scale = Math.max(0.04, bucket.percentage / 100);
                    const patternClass = settings.patternAssist
                      ? QUADRANT_PATTERN_MAP[bucket.quadrant] ?? ''
                      : '';
                    return (
                      <div key={bucket.id} className="space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="wb-m3-label-strong min-w-0 truncate text-[13px] text-[var(--ink-primary)]">
                            {bucket.label}
                          </span>
                          <span className="flex shrink-0 items-baseline gap-1.5 tabular-nums">
                            <span className="text-xs font-medium text-[var(--ink-muted)]">
                              {bucket.count} {bucket.count === 1 ? 'entry' : 'entries'}
                            </span>
                            <span className="wb-m3-metric text-[14px] text-[var(--ink-primary)]">
                              {bucket.percentage}%
                            </span>
                          </span>
                        </div>
                        <div
                          className="h-3 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]"
                          role="progressbar"
                          aria-label={bucket.label}
                          aria-valuenow={bucket.percentage}
                          aria-valuemin={0}
                          aria-valuemax={100}
                        >
                          <m.div
                            initial={reduceMotion ? false : { scaleX: 0 }}
                            animate={{ scaleX: scale }}
                            transition={getM3Spring('defaultSpatial', {
                              reduceMotion,
                              calmMode,
                              delay: reduceMotion ? 0 : idx * 0.035,
                            })}
                            className={`h-full w-full origin-left rounded-full ${patternClass}`}
                            style={{
                              backgroundColor: qStyle.solid,
                              color: 'var(--surface-card)',
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </section>
        )}

        {/* Row 2: Interactive Mood Curve (Left 7 cols) | Burnout Resilience Gauge (Right 5 cols) */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
          <div className="flex min-w-0 flex-col lg:col-span-7">
            {/* Interactive 7-Day / 30-Day Mood Curve + Synchronized 7-Day Selector Strip */}
            <section
              aria-labelledby="mood-curve-heading"
              data-stagger={staggerActive ? '1' : undefined}
              className={`wb-surface ${staggerActive ? 'wb-stagger-card ' : ''}flex flex-1 flex-col justify-between rounded-[24px] p-4 sm:p-5`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2.5">
                <div className="min-w-0">
                  <p className="wb-m3-eyebrow text-[var(--ink-muted)]">
                    {settings.plainLanguage ? 'Daily Mood' : 'Daily Trajectory'}
                  </p>
                  <h2
                    id="mood-curve-heading"
                    className="wb-m3-headline mt-1 text-[18px] text-[var(--ink-primary)] sm:text-[19px]"
                  >
                    Interactive {rangeDays}-Day Mood Curve
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                    Tap a day below or click a node to inspect mood, sleep, and daily context
                  </p>
                </div>
                {selectedDay && (
                  <m.span
                    key={`badge-${selectedDay.dateKey}`}
                    initial={reduceMotion ? false : { opacity: 0.5, scale: 0.94 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={fastSpring}
                    className="wb-m3-label-strong inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--accent-soft)] px-3 py-1 text-xs text-[var(--accent-primary)] tabular-nums"
                  >
                    <span>{selectedDay.fullDateLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span className="wb-m3-metric text-[13px]">
                      {selectedDay.avgMood !== null
                        ? `${selectedDay.avgMood.toFixed(1)}/5.0`
                        : 'No log'}
                    </span>
                  </m.span>
                )}
              </div>

              {analytics.hasMoodData ? (
                <>
                  <div
                    aria-hidden="true"
                    className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--ink-muted)]"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="inline-block h-0.5 w-3.5 rounded-full"
                        style={{ backgroundColor: 'var(--accent-primary)' }}
                      />
                      <span>Avg mood (1–5)</span>
                    </span>
                    {analytics.avgScore !== null && (
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="inline-block h-0 w-3.5 border-t border-dashed"
                          style={{ borderColor: 'var(--border-strong)' }}
                        />
                        <span>Baseline ({analytics.avgScore.toFixed(1)})</span>
                      </span>
                    )}
                  </div>
                  <div
                    className="wb-chart-surface mt-2.5 h-52 w-full"
                    onMouseMove={revealTooltips}
                    onPointerDown={revealTooltips}
                  >
                    {isActive && (
                      <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0} debounce={120}>
                      <ComposedChart
                        data={chartSeries}
                        margin={MOOD_CHART_MARGIN}
                        onClick={handleChartClick}
                      >
                        <defs>
                          <linearGradient id="moodAreaFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="var(--accent-primary)" stopOpacity={0.22} />
                            <stop offset="100%" stopColor="var(--accent-primary)" stopOpacity={0.01} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                        <XAxis
                          dataKey="label"
                          interval={xAxisInterval}
                          tick={AXIS_TICK_STYLE}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          width={28}
                          domain={MOOD_DOMAIN}
                          ticks={MOOD_TICKS}
                          tick={AXIS_TICK_STYLE}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          trigger="hover"
                          isAnimationActive={false}
                          allowEscapeViewBox={TOOLTIP_ALLOW_ESCAPE}
                          wrapperStyle={tooltipWrapperStyle}
                          contentStyle={TRENDS_TOOLTIP_STYLE}
                          labelFormatter={formatTooltipFullDateLabel}
                          formatter={formatMoodTooltipValue}
                        />
                        {analytics.avgScore !== null && (
                          <ReferenceLine
                            y={analytics.avgScore}
                            stroke="var(--border-strong)"
                            strokeDasharray="4 4"
                          />
                        )}
                        <Area
                          type="monotone"
                          dataKey="mood"
                          stroke="var(--accent-primary)"
                          strokeWidth={2.5}
                          fill="url(#moodAreaFill)"
                          connectNulls
                          isAnimationActive={!reduceMotion}
                          dot={MOOD_AREA_DOT}
                          activeDot={MOOD_AREA_ACTIVE_DOT}
                        />
                      </ComposedChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </>
              ) : (
                <div className="mt-4 flex h-44 items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-subtle)] p-6 text-center text-xs text-[var(--ink-muted)]">
                  Log at least one emotional check-in to plot your {rangeDays}-day mood curve.
                </div>
              )}

              {/* Screen-reader accessible summary table for Mood Curve */}
              <table className="sr-only">
                <caption>Daily mood and biometrics summary ({rangeDays} days)</caption>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Average Mood</th>
                    <th>Mood Range</th>
                    <th>Check-ins</th>
                    <th>Sleep Hours</th>
                    <th>HRV</th>
                    <th>Steps</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.dailySeries.map((d) => (
                    <tr key={d.dateKey}>
                      <td>{d.fullDateLabel}</td>
                      <td>{d.avgMood !== null ? `${d.avgMood.toFixed(1)} of 5` : 'None'}</td>
                      <td>
                        {d.minMood !== null && d.maxMood !== null
                          ? `${d.minMood.toFixed(1)} to ${d.maxMood.toFixed(1)}`
                          : 'None'}
                      </td>
                      <td>{d.count}</td>
                      <td>
                        {!wearableSensors.sleep
                          ? 'Paused'
                          : d.hasBiometric
                            ? `${d.biometric.sleepHours.toFixed(1)} hours`
                            : 'None'}
                      </td>
                      <td>
                        {!wearableSensors.heartRateHrv
                          ? 'Paused'
                          : d.hasBiometric
                            ? `${d.biometric.hrvMs} ms`
                            : 'None'}
                      </td>
                      <td>
                        {!wearableSensors.steps
                          ? 'Paused'
                          : d.hasBiometric
                            ? d.biometric.steps.toLocaleString()
                            : 'None'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Synchronized 7-Day M3 Expressive Selector Strip (with Prev/Next 7D Scrubber on 30D) */}
              <div className="mt-4 space-y-3">
                {rangeDays === 30 && analytics.dailySeries.length > 7 && stripDays.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <ExpressiveButton
                      variant="outlined"
                      size="sm"
                      disabled={stripWindowStart <= 0}
                      onClick={() =>
                        setStripWindowStart((s) => Math.max(0, s - 7))
                      }
                      leadingIcon={<ChevronLeft className="h-3.5 w-3.5" />}
                    >
                      Prev 7D
                    </ExpressiveButton>
                    <span className="font-mono-tabular text-xs font-medium text-[var(--ink-muted)]">
                      {stripDays[0].fullDateLabel} – {stripDays[stripDays.length - 1].fullDateLabel}
                    </span>
                    <ExpressiveButton
                      variant="outlined"
                      size="sm"
                      disabled={stripWindowStart + 7 >= analytics.dailySeries.length}
                      onClick={() =>
                        setStripWindowStart((s) =>
                          Math.min(Math.max(0, analytics.dailySeries.length - 7), s + 7)
                        )
                      }
                      trailingIcon={<ChevronRight className="h-3.5 w-3.5" />}
                    >
                      Next 7D
                    </ExpressiveButton>
                  </div>
                )}

                <div
                  ref={dayStripRef}
                  tabIndex={0}
                  role="region"
                  aria-label="7-day selectable mood strip"
                  className="scroll-fade-x overflow-x-auto py-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                >
                  <div
                    className="grid min-w-[324px] grid-cols-7 gap-0.5 px-[2px] sm:min-w-0 sm:gap-2 sm:px-0.5"
                    role="group"
                    aria-label="Select day to inspect across Trends charts"
                  >
                    {stripDays.map((day) => {
                      const active = selectedDay?.dateKey === day.dateKey;
                      return (
                        <m.button
                          key={day.dateKey}
                          ref={(el) => {
                            if (el) dayBtnRefs.current.set(day.dateKey, el);
                            else dayBtnRefs.current.delete(day.dateKey);
                          }}
                          type="button"
                          aria-pressed={active}
                          data-no-drag-scroll="true"
                          onClick={() => handleSelectDay(day.dateKey)}
                          whileHover={reduceMotion ? undefined : { scale: 1.04 }}
                          whileTap={
                            reduceMotion
                              ? undefined
                              : { scale: 0.91, borderRadius: m3Shapes.selectedChip }
                          }
                          animate={{
                            borderRadius: active ? '12px' : '22px',
                          }}
                          transition={fastSpring}
                          className="flex min-h-[52px] min-w-[44px] select-none flex-col items-center justify-center gap-0.5 border text-xs transition-colors tabular-nums"
                          style={{
                            backgroundColor: active
                              ? 'var(--accent-primary)'
                              : 'var(--surface-subtle)',
                            color: active
                              ? 'var(--accent-primary-ink)'
                              : 'var(--ink-secondary)',
                            borderColor: active
                              ? 'var(--accent-primary)'
                              : 'var(--border-hairline)',
                            cursor: 'pointer',
                          }}
                        >
                          <span
                            className={
                              active
                                ? 'wb-m3-label-strong text-xs'
                                : 'text-xs font-medium opacity-90'
                            }
                          >
                            {day.shortDay}
                          </span>
                          <span
                            className={
                              active
                                ? 'wb-m3-metric text-[13px]'
                                : 'font-mono-tabular text-xs font-semibold opacity-90'
                            }
                          >
                            {day.avgMood !== null ? day.avgMood.toFixed(1) : '—'}
                          </span>
                        </m.button>
                      );
                    })}
                  </div>
                </div>

                {/* Synchronized Selected-Day Context Bar (persistent aria-live wrapper outside keyed motion node) */}
                <div aria-live="polite" aria-atomic="true">
                  {selectedDay && (
                    <m.div
                      key={`context-${selectedDay.dateKey}`}
                      initial={reduceMotion ? false : { opacity: 0.45, y: 3 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={effectsSpring}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[var(--ink-secondary)] tabular-nums">
                        <strong className="wb-m3-label-strong text-[var(--ink-primary)]">
                          {selectedDay.fullDateLabel}
                        </strong>
                        {selectedDay.count > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {selectedDay.count} {selectedDay.count === 1 ? 'check-in' : 'check-ins'}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>
                          Sleep{' '}
                          <strong className="wb-m3-label-strong text-[var(--ink-primary)]">
                            {!wearableSensors.sleep
                              ? 'paused'
                              : selectedDay.hasBiometric
                                ? `${selectedDay.biometric.sleepHours.toFixed(1)}h`
                                : '—'}
                          </strong>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          HRV{' '}
                          <strong className="wb-m3-label-strong text-[var(--ink-primary)]">
                            {!wearableSensors.heartRateHrv
                              ? 'paused'
                              : selectedDay.hasBiometric
                                ? `${selectedDay.biometric.hrvMs} ms`
                                : '—'}
                          </strong>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {!wearableSensors.steps ? (
                            'Steps paused'
                          ) : selectedDay.hasBiometric ? (
                            <>
                              <strong className="wb-m3-label-strong text-[var(--ink-primary)]">
                                {selectedDay.biometric.steps.toLocaleString()}
                              </strong>{' '}
                              steps
                            </>
                          ) : (
                            'Steps —'
                          )}
                        </span>
                      </div>
                      {selectedDayTags.length > 0 && (
                        <span className="wb-m3-eyebrow text-[var(--ink-muted)]">
                          {selectedDayTags.join(' · ')}
                        </span>
                      )}
                    </m.div>
                  )}
                </div>
              </div>
            </section>
          </div>

          {/* Burnout Resilience Gauge */}
          <div
            data-stagger={staggerActive ? '2' : undefined}
            className={`${staggerActive ? 'wb-stagger-card ' : ''}flex min-w-0 flex-col lg:col-span-5`}
          >
            <BurnoutGauge
              analytics={analytics}
              plainLanguage={settings.plainLanguage}
              heartRatePaused={!wearableSensors.heartRateHrv}
              onOpenWearableSettings={onOpenWearableSettings}
              onLaunchBreathingReset={onLaunchBreathingReset}
            />
          </div>
        </div>

        {/* Focus Mode Disclosure for Mind-Body Pattern */}
        {settings.focusMode && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-4 py-3.5">
            <div className="min-w-0">
              <p className="wb-m3-eyebrow text-[var(--ink-muted)]">Focus Mode</p>
              <p className="wb-m3-headline mt-0.5 text-[15px] text-[var(--ink-primary)]">
                Mind-Body Pattern
              </p>
              <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                Open your everyday sleep and movement reflection whenever you want a closer look.
              </p>
            </div>
            <ExpressiveButton
              variant="outlined"
              size="md"
              selected={showPatternCard}
              onClick={() => setShowPatternCard((v) => !v)}
              aria-expanded={showPatternCard}
              className="wb-m3-label-strong"
              trailingIcon={
                showPatternCard ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )
              }
            >
              {showPatternCard ? 'Hide Pattern' : 'Show Pattern'}
            </ExpressiveButton>
          </div>
        )}

        {(!settings.focusMode || showPatternCard) && (
          /* Row 3: Mind-Body Pattern Card (Leads with Expressive Plain-English Takeaway) */
          <section
            aria-labelledby="mind-body-pattern-heading"
            data-stagger={staggerActive ? '3' : undefined}
            className={`wb-surface ${staggerActive ? 'wb-stagger-card ' : ''}min-w-0 rounded-[24px] p-4 sm:p-5`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="wb-m3-eyebrow text-[var(--ink-muted)]">Mind-Body Pattern</p>
                <m.h2
                  id="mind-body-pattern-heading"
                  key={`pattern-title-${corrMetric}`}
                  initial={reduceMotion ? false : { opacity: 0.45, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={effectsSpring}
                  className="wb-m3-headline mt-1 text-[18px] text-[var(--ink-primary)] sm:text-[19px]"
                >
                  {corrMetric === 'sleep' ? 'Sleep & Mood Pattern' : 'Movement & Mood Pattern'}
                </m.h2>
              </div>

              <div
                className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-1"
                role="group"
                aria-label="Mind-body pattern view"
              >
                {(['sleep', 'steps'] as const).map((m) => (
                  <ExpressiveChip
                    key={m}
                    label={m === 'sleep' ? 'Sleep' : 'Steps'}
                    selected={corrMetric === m}
                    showCheckOnSelect={false}
                    onClick={() => setCorrMetric(m)}
                    className="wb-m3-label-strong min-h-[44px] min-w-[62px] justify-center"
                    toneStyle={
                      corrMetric === m
                        ? {
                            backgroundColor: 'var(--accent-primary)',
                            color: 'var(--accent-primary-ink)',
                            border: '1px solid var(--accent-primary)',
                          }
                        : {
                            backgroundColor: 'transparent',
                            color: 'var(--ink-secondary)',
                            border: '1px solid transparent',
                          }
                    }
                  />
                ))}
              </div>
            </div>

            {/* Primary Plain-English Takeaway (Gentle, Non-Judgmental Expressive Pull-Quote) */}
            <m.div
              key={`takeaway-${corrMetric}-${rangeDays}`}
              initial={reduceMotion ? false : { opacity: 0.45, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={effectsSpring}
              className="mt-4 rounded-[18px] border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-4"
            >
              <div className="flex items-start gap-2.5">
                <Sparkles
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--bio-mint)]"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="wb-m3-pullquote text-[15px] text-[var(--ink-primary)] sm:text-[16px]">
                    {friendlyPattern.headline}
                  </p>
                  <p className="wb-prose mt-1.5 text-[12.5px] leading-relaxed text-[var(--ink-secondary)] tabular-nums">
                    {friendlyPattern.body}
                  </p>
                </div>
              </div>
            </m.div>

            {((corrMetric === 'sleep' && !wearableSensors.sleep) ||
              (corrMetric === 'steps' && !wearableSensors.steps)) && (
              <div
                role="status"
                className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3.5 py-2 text-xs text-[var(--ink-secondary)]"
              >
                <span>
                  {corrMetric === 'sleep' ? 'Sleep' : 'Daily Steps'} sensor paused in Devices
                  Settings · Excluded from calculations
                </span>
                <ExpressiveButton
                  variant="tonal"
                  size="sm"
                  onClick={onOpenWearableSettings}
                  className="wb-m3-label-strong"
                >
                  Devices Settings
                </ExpressiveButton>
              </div>
            )}

            {analytics.hasMoodData &&
            (corrMetric === 'sleep' ? analytics.hasSleepData : analytics.hasStepsData) ? (
              <>
                <div
                  aria-hidden="true"
                  className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--ink-muted)]"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-sm border"
                      style={{
                        backgroundColor: 'color-mix(in srgb, var(--q-blue-solid) 28%, transparent)',
                        borderColor: 'var(--q-blue-solid)',
                      }}
                    />
                    <span>{corrMetric === 'sleep' ? 'Sleep (hrs)' : 'Daily steps'}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-block h-0.5 w-3.5 rounded-full"
                      style={{ backgroundColor: 'var(--accent-primary)' }}
                    />
                    <span>Mood (1–5)</span>
                  </span>
                </div>
                <div
                  className="wb-chart-surface mt-2.5 h-52 w-full"
                  onMouseMove={revealTooltips}
                  onPointerDown={revealTooltips}
                >
                  {isActive && (
                    <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0} debounce={120}>
                    <ComposedChart
                      data={chartSeries}
                      margin={CORR_CHART_MARGIN}
                      onClick={handleChartClick}
                    >
                      <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                      <XAxis
                        dataKey="label"
                        interval={xAxisInterval}
                        padding={{ left: 6, right: 6 }}
                        tick={AXIS_TICK_STYLE}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        yAxisId="left"
                        width={38}
                        domain={
                          corrMetric === 'sleep'
                            ? chartDomains.sleepOverlay
                            : chartDomains.stepsOverlay
                        }
                        tickFormatter={corrMetric === 'steps' ? formatStepsTick : formatSleepTick}
                        tick={AXIS_TICK_STYLE}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        yAxisId="right"
                        orientation="right"
                        width={24}
                        domain={MOOD_DOMAIN}
                        ticks={MOOD_TICKS}
                        tick={AXIS_TICK_STYLE}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        trigger="hover"
                        isAnimationActive={false}
                        allowEscapeViewBox={TOOLTIP_ALLOW_ESCAPE}
                        wrapperStyle={tooltipWrapperStyle}
                        contentStyle={TRENDS_TOOLTIP_STYLE}
                        labelFormatter={formatTooltipFullDateLabel}
                        formatter={formatCorrTooltipValue}
                      />
                      <Bar
                        yAxisId="left"
                        dataKey={corrMetric === 'sleep' ? 'sleepHours' : 'steps'}
                        name={corrMetric === 'sleep' ? 'Sleep (hrs)' : 'Steps'}
                        fill="var(--q-blue-solid)"
                        fillOpacity={0.28}
                        stroke="var(--q-blue-solid)"
                        strokeWidth={1.5}
                        radius={BAR_RADIUS}
                        barSize={rangeDays === 7 ? 24 : 8}
                        isAnimationActive={!reduceMotion}
                      />
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="mood"
                        name="Mood"
                        stroke="var(--accent-primary)"
                        strokeWidth={2.5}
                        connectNulls
                        isAnimationActive={!reduceMotion}
                        dot={MOOD_LINE_DOT}
                      />
                    </ComposedChart>
                    </ResponsiveContainer>
                  )}
                </div>
                <table className="sr-only">
                  <caption>
                    Mind-Body correlation summary ({rangeDays} days ·{' '}
                    {corrMetric === 'sleep' ? 'Sleep hours' : 'Daily steps'} vs mood)
                  </caption>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Average Mood</th>
                      <th>{corrMetric === 'sleep' ? 'Sleep Duration' : 'Daily Steps'}</th>
                      <th>HRV</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analytics.dailySeries.map((d) => (
                      <tr key={d.dateKey}>
                        <td>{d.fullDateLabel}</td>
                        <td>{d.avgMood !== null ? `${d.avgMood.toFixed(1)} of 5` : 'None'}</td>
                        <td>
                          {corrMetric === 'sleep'
                            ? !wearableSensors.sleep
                              ? 'Paused'
                              : d.hasBiometric
                                ? `${d.biometric.sleepHours.toFixed(1)} hours`
                                : 'None'
                            : !wearableSensors.steps
                              ? 'Paused'
                              : d.hasBiometric
                                ? d.biometric.steps.toLocaleString()
                                : 'None'}
                        </td>
                        <td>
                          {!wearableSensors.heartRateHrv
                            ? 'Paused'
                            : d.hasBiometric
                              ? `${d.biometric.hrvMs} ms`
                              : 'None'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            ) : (
              <div className="mt-4 flex h-44 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-subtle)] p-6 text-center text-xs text-[var(--ink-secondary)]">
                {!analytics.hasMoodData ? (
                  <span>
                    Log at least one emotional check-in to compare{' '}
                    {corrMetric === 'sleep' ? 'sleep duration' : 'daily steps'} alongside mood across{' '}
                    {rangeDays} days.
                  </span>
                ) : (corrMetric === 'sleep' && !wearableSensors.sleep) ||
                  (corrMetric === 'steps' && !wearableSensors.steps) ? (
                  <span>
                    Resume {corrMetric === 'sleep' ? 'Sleep' : 'Step Count'} sync in Devices Settings
                    to plot biometric overlay bars alongside mood.
                  </span>
                ) : (
                  <span>
                    No synced {corrMetric === 'sleep' ? 'sleep' : 'step'} telemetry recorded yet in
                    this {rangeDays}-day window.
                  </span>
                )}
              </div>
            )}

            {/* Quiet Everyday Context Footer (No Pearson r, No Cluttering Sub-Metrics) */}
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-3 text-xs text-[var(--ink-muted)] tabular-nums">
              <span>
                {corrMetric === 'sleep' ? (
                  analytics.hasSleepData ? (
                    <>
                      Average sleep{' '}
                      <strong className="wb-m3-label-strong text-[var(--ink-primary)]">
                        {analytics.avgSleepHours.toFixed(1)}h
                      </strong>{' '}
                      per night
                    </>
                  ) : !wearableSensors.sleep ? (
                    'Sleep tracking paused in Devices Settings'
                  ) : (
                    'No synced sleep nights in window'
                  )
                ) : avgDailySteps !== null ? (
                  <>
                    Average{' '}
                    <strong className="wb-m3-label-strong text-[var(--ink-primary)]">
                      {avgDailySteps.toLocaleString()}
                    </strong>{' '}
                    steps per day
                  </>
                ) : !wearableSensors.steps ? (
                  'Step count tracking paused in Devices Settings'
                ) : (
                  'No synced step counts in window'
                )}
              </span>
              <span className="wb-m3-eyebrow text-[var(--ink-muted)]">
                Observed over {rangeDays} days · For gentle reflection
              </span>
            </div>
          </section>
        )}
      </div>
    );
  }
);
TrendsTab.displayName = 'TrendsTab';
