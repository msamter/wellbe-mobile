import React, { useState } from 'react';
import { m } from 'motion/react';
import { Sparkles, Wind } from 'lucide-react';
import { TrendsAnalytics } from '../utils/analytics';
import {
  useAccessibility,
  useEffectiveReduceMotion,
} from '../context/AccessibilityContext';
import { getM3Spring, m3Shapes } from '../design/m3ExpressiveTokens';
import { ExpressiveButton } from './ExpressiveControls';

interface BurnoutGaugeProps {
  analytics: TrendsAnalytics;
  plainLanguage?: boolean;
  heartRatePaused?: boolean;
  onOpenWearableSettings?: () => void;
  onLaunchBreathingReset: () => void;
}

type PreviewMode = 'live' | 'balanced' | 'strained' | 'high';

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 180) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y}`;
}

const GAUGE_CX = 140;
const GAUGE_CY = 128;
const GAUGE_RADIUS = 86;
const ARC_BALANCED = describeArc(GAUGE_CX, GAUGE_CY, GAUGE_RADIUS, 2, 59);
const ARC_STRAINED = describeArc(GAUGE_CX, GAUGE_CY, GAUGE_RADIUS, 67, 113);
const ARC_RISK = describeArc(GAUGE_CX, GAUGE_CY, GAUGE_RADIUS, 121, 178);

const PREVIEW_OPTIONS: Array<{ id: PreviewMode; label: string }> = [
  { id: 'live', label: 'Live' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'strained', label: 'Strained' },
  { id: 'high', label: 'High' },
];

export const BurnoutGauge: React.FC<BurnoutGaugeProps> = React.memo(
  ({
    analytics,
    plainLanguage = false,
    heartRatePaused = false,
    onOpenWearableSettings,
    onLaunchBreathingReset,
  }) => {
    const a11y = useAccessibility();
    const reduceMotion = useEffectiveReduceMotion();
    const isPlain = plainLanguage || a11y.plainLanguage;
    const [preview, setPreview] = useState<PreviewMode>('live');

    const fastSpring = getM3Spring('fastSpatial', {
      reduceMotion,
      calmMode: a11y.calmMode,
    });
    const spatialSpring = getM3Spring('defaultSpatial', {
      reduceMotion,
      calmMode: a11y.calmMode,
    });
    const effectsSpring = getM3Spring('defaultEffects', {
      reduceMotion,
      calmMode: a11y.calmMode,
    });

    const safeSleepHours = Number.isFinite(analytics.avgSleepHours) ? analytics.avgSleepHours : 0;
    const safeRestingHr = Number.isFinite(analytics.avgRestingHr) ? analytics.avgRestingHr : 0;
    const safeLowEnergyDays = Number.isFinite(analytics.lowEnergyDays) ? analytics.lowEnergyDays : 0;

    const hasSleep = analytics.hasSleepData;
    const hasHr = analytics.hasHrData;
    const sleepLabel = hasSleep ? `${safeSleepHours.toFixed(1)}h` : heartRatePaused ? 'No sync' : 'Paused';
    const biometricSummary =
      preview === 'live'
        ? {
            sleep: analytics.hasSleepData
              ? `${safeSleepHours.toFixed(1)}h`
              : analytics.hasBiometricData || heartRatePaused
                ? 'Paused'
                : '—',
            rhr: !hasHr
              ? 'Paused / —'
              : `${safeRestingHr} bpm`,
            rhrShort: hasHr ? `${safeRestingHr} bpm` : analytics.hasBiometricData ? 'Paused' : '—',
            lowEnergy: `${safeLowEnergyDays}d`,
            ariaSuffix:
              hasSleep || hasHr
                ? `${hasSleep ? `Average sleep ${safeSleepHours.toFixed(1)} hours` : 'Sleep paused'}, ${hasHr ? `resting heart rate ${safeRestingHr} beats per minute` : 'heart rate paused'}, ${safeLowEnergyDays} low-energy days.`
                : `No active biometric telemetry synced yet, ${safeLowEnergyDays} low-energy days.`,
          }
        : preview === 'balanced'
          ? {
              sleep: '≥ 7.5h',
              rhr: '≤ 62 bpm',
              rhrShort: '≤ 62 bpm',
              lowEnergy: '0–1d',
              ariaSuffix: 'Zone benchmark: 7.5 or more hours sleep, 62 bpm or lower resting heart rate.',
            }
          : preview === 'strained'
            ? {
                sleep: '6.6–7.1h',
                rhr: '64–68 bpm',
                rhrShort: '64–68 bpm',
                lowEnergy: '2–3d',
                ariaSuffix: 'Zone benchmark: 6.6 to 7.1 hours sleep, 64 to 68 bpm resting heart rate.',
              }
            : {
                sleep: '≤ 6.2h',
                rhr: '≥ 70 bpm',
                rhrShort: '≥ 70 bpm',
                lowEnergy: '4+d',
                ariaSuffix: 'Zone benchmark: 6.2 hours or less sleep, 70 bpm or higher resting heart rate.',
              };

    const isUncalibrated =
      preview === 'live' &&
      (analytics.burnoutScore === null || !Number.isFinite(analytics.burnoutScore));
    const safeLiveScore =
      analytics.burnoutScore !== null && Number.isFinite(analytics.burnoutScore)
        ? Math.max(0, Math.min(100, Math.round(analytics.burnoutScore)))
        : 0;
    const displayScore: number | null =
      preview === 'live'
        ? isUncalibrated
          ? null
          : safeLiveScore
        : preview === 'balanced'
          ? 24
          : preview === 'strained'
            ? 52
            : 81;

    const displayZone: 'Balanced' | 'Strained' | 'Burnout Risk' | 'Uncalibrated' =
      displayScore === null
        ? 'Uncalibrated'
        : displayScore <= 35
          ? 'Balanced'
          : displayScore <= 65
            ? 'Strained'
            : 'Burnout Risk';

    const displayGuidance =
      preview === 'live'
        ? analytics.burnoutGuidance
        : preview === 'balanced'
          ? 'Previewing Balanced zone (0–35): Sleep recovery and heart-rate variability are replenishing faster than daytime stress load.'
          : preview === 'strained'
            ? 'Previewing Strained zone (36–65): Cumulative mid-week tension or shorter sleep windows are reducing emotional buffer. Schedule a calming 4-7-8 reset inside Routines.'
            : 'Previewing Burnout Risk zone (66–100): Sustained sympathetic load across multiple days. Reduce non-essential commitments and use 4-7-8 Breathing or Voice Panic Anchor inside Routines.';

    const zonePalette =
      displayZone === 'Uncalibrated'
        ? {
            fg: 'var(--q-balanced-fg)',
            bg: 'var(--q-balanced-bg)',
            border: 'var(--q-balanced-border)',
          }
        : displayZone === 'Balanced'
          ? {
              fg: 'var(--q-green-fg)',
              bg: 'var(--q-green-bg)',
              border: 'var(--q-green-border)',
            }
          : displayZone === 'Strained'
            ? {
                fg: 'var(--q-yellow-fg)',
                bg: 'var(--q-yellow-bg)',
                border: 'var(--q-yellow-border)',
              }
            : {
                fg: 'var(--q-red-fg)',
                bg: 'var(--q-red-bg)',
                border: 'var(--q-red-border)',
              };

    const needleAngle =
      displayScore === null ? 0 : (Math.max(0, Math.min(100, displayScore)) / 100) * 180;
    const needleLen = GAUGE_RADIUS - 14;
    const inactiveArcOpacity = a11y.highContrast ? 0.88 : 0.74;
    void sleepLabel;

    return (
      <section
        aria-labelledby="burnout-gauge-heading"
        className="wb-surface flex h-full min-w-0 flex-col justify-between rounded-[24px] p-4 sm:p-5"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="wb-m3-eyebrow flex flex-wrap items-center gap-1.5 text-[var(--ink-muted)]">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--bio-mint)]" aria-hidden="true" />
                <span>Pattern Insight</span>
                <span aria-hidden="true">·</span>
                <span>{isPlain ? 'Stress & Recovery' : 'Autonomic Load'}</span>
              </div>
              <h2
                id="burnout-gauge-heading"
                className="wb-m3-headline mt-1 text-[18px] text-[var(--ink-primary)] sm:text-[19px]"
              >
                {isPlain ? 'Stress & Strain Gauge' : 'Autonomic Strain Gauge'}
              </h2>
            </div>

            {/* Interactive M3 Expressive Segmented Selector (2x2 on <=379px, 4-up pill >=380px) */}
            <div
              className="grid w-full grid-cols-2 items-center gap-1 rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-1 min-[380px]:grid-cols-4 min-[380px]:rounded-full sm:flex sm:w-auto sm:flex-wrap"
              role="group"
              aria-label="Preview strain zones"
            >
              {PREVIEW_OPTIONS.map((opt) => {
                const active = preview === opt.id;
                return (
                  <m.button
                    key={opt.id}
                    type="button"
                    onClick={() => setPreview(opt.id)}
                    aria-pressed={active}
                    whileHover={reduceMotion ? undefined : { scale: 1.03 }}
                    whileTap={
                      reduceMotion
                        ? undefined
                        : { scale: 0.92, borderRadius: m3Shapes.selectedChip }
                    }
                    animate={{
                      borderRadius: active ? '12px' : m3Shapes.pill,
                    }}
                    transition={fastSpring}
                    className="wb-m3-label-strong min-h-[44px] min-w-0 select-none px-2 text-xs transition-colors sm:px-3"
                    style={{
                      backgroundColor: active ? 'var(--accent-primary)' : 'transparent',
                      color: active ? 'var(--accent-primary-ink)' : 'var(--ink-muted)',
                      cursor: 'pointer',
                    }}
                  >
                    {opt.label}
                  </m.button>
                );
              })}
            </div>
          </div>

          {heartRatePaused && (
            <div
              role="status"
              className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3.5 py-2 text-xs text-[var(--ink-secondary)]"
            >
              <span>
                {isPlain ? 'Heart Rate & Heart Rhythm' : 'Heart Rate & HRV'} sensor paused in
                Devices Settings · Excluded from strain score
              </span>
              {onOpenWearableSettings && (
                <ExpressiveButton
                  variant="tonal"
                  size="sm"
                  onClick={onOpenWearableSettings}
                  className="wb-m3-label-strong"
                >
                  Settings
                </ExpressiveButton>
              )}
            </div>
          )}

          {/* Radial 0-100 Segmented Gauge (expanded viewBox prevents top/edge clipping) */}
          <div className="mt-4 flex flex-col items-center">
            <svg
              viewBox="0 0 280 158"
              className="w-full max-w-[280px] overflow-visible"
              role="img"
              aria-label={
                displayScore === null
                  ? `Stress and strain index uncalibrated. ${biometricSummary.ariaSuffix}`
                  : `Stress and strain score ${displayScore} out of 100 in the ${displayZone} zone${preview !== 'live' ? ' preview' : ''}. ${biometricSummary.ariaSuffix}`
              }
            >
              <path
                d={ARC_BALANCED}
                fill="none"
                stroke="var(--q-green-solid)"
                strokeWidth={displayZone === 'Balanced' ? '14' : '10'}
                strokeLinecap="round"
                opacity={displayZone === 'Balanced' ? 1 : inactiveArcOpacity}
              />
              <path
                d={ARC_STRAINED}
                fill="none"
                stroke="var(--q-yellow-solid)"
                strokeWidth={displayZone === 'Strained' ? '14' : '10'}
                strokeLinecap={a11y.patternAssist ? 'butt' : 'round'}
                strokeDasharray={a11y.patternAssist ? '10 5' : undefined}
                opacity={displayZone === 'Strained' ? 1 : inactiveArcOpacity}
              />
              <path
                d={ARC_RISK}
                fill="none"
                stroke="var(--q-red-solid)"
                strokeWidth={displayZone === 'Burnout Risk' ? '14' : '10'}
                strokeLinecap={a11y.patternAssist ? 'butt' : 'round'}
                strokeDasharray={a11y.patternAssist ? '4 4' : undefined}
                opacity={displayZone === 'Burnout Risk' ? 1 : inactiveArcOpacity}
              />

              <g transform={`translate(${GAUGE_CX}, ${GAUGE_CY})`}>
                <m.g
                  initial={false}
                  animate={{ rotate: needleAngle }}
                  transition={spatialSpring}
                >
                  {/* Symmetric bounding circle keeps CSS/Motion fill-box center locked on pivot (0, 0) */}
                  <circle
                    cx={0}
                    cy={0}
                    r={needleLen}
                    fill="transparent"
                    stroke="none"
                    pointerEvents="none"
                  />
                  <line
                    x1={0}
                    y1={0}
                    x2={-needleLen}
                    y2={0}
                    stroke="var(--ink-primary)"
                    strokeWidth="2.75"
                    strokeLinecap="round"
                    opacity={displayScore === null ? 0.45 : 1}
                  />
                </m.g>
              </g>
              <circle cx={GAUGE_CX} cy={GAUGE_CY} r="5.5" fill="var(--ink-primary)" />

              <text
                x="14"
                y="148"
                fontSize="11"
                fontWeight="600"
                fill="var(--chart-axis)"
                className="tabular-nums"
              >
                0 · Balanced
              </text>
              <text
                x="140"
                y="18"
                textAnchor="middle"
                fontSize="11"
                fontWeight="600"
                fill="var(--chart-axis)"
              >
                Strained
              </text>
              <text
                x="266"
                y="148"
                textAnchor="end"
                fontSize="11"
                fontWeight="600"
                fill="var(--chart-axis)"
                className="tabular-nums"
              >
                100 · Risk
              </text>
            </svg>

            <div className="-mt-1 flex flex-col items-center text-center" aria-live="polite">
              <div className="flex items-baseline justify-center gap-1">
                <m.span
                  key={`${preview}-${displayScore ?? 'uncal'}`}
                  initial={reduceMotion ? false : { opacity: 0.45, y: 6, scale: 0.92 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={spatialSpring}
                  className="wb-m3-metric inline-block text-[40px] text-[var(--ink-primary)] sm:text-[42px]"
                >
                  {displayScore ?? '—'}
                </m.span>
                <span className="wb-m3-label-strong text-sm text-[var(--ink-muted)] tabular-nums">
                  /100
                </span>
              </div>

              <m.span
                key={`${preview}-${displayZone}`}
                initial={reduceMotion ? false : { opacity: 0.5, scale: 0.94 }}
                animate={{
                  opacity: 1,
                  scale: 1,
                  borderRadius: preview !== 'live' ? '11px' : m3Shapes.pill,
                }}
                transition={fastSpring}
                className="wb-m3-label-strong mt-2 inline-flex items-center px-3 py-1 text-xs"
                style={{
                  backgroundColor: zonePalette.bg,
                  color: zonePalette.fg,
                  border: `1px solid ${zonePalette.border}`,
                }}
              >
                {displayZone}
                {a11y.patternAssist &&
                  (displayZone === 'Uncalibrated'
                    ? ' · Pending'
                    : displayZone === 'Balanced'
                      ? ' · Low Load'
                      : displayZone === 'Strained'
                        ? ' · Moderate'
                        : ' · High Load')}
                {preview !== 'live' && ' · Preview'}
              </m.span>
            </div>
          </div>

          {/* Biometric Summary Strip (Live telemetry in Live mode; zone benchmarks in Preview mode) */}
          <dl className="mt-4 grid grid-cols-3 divide-x divide-[var(--border-hairline)] rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] py-3 text-center">
            <div className="min-w-0 px-1.5 sm:px-2">
              <dt className="wb-m3-eyebrow leading-tight text-[var(--ink-muted)]">
                {preview === 'live' ? 'Avg Sleep' : 'Target Sleep'}
              </dt>
              <m.dd
                key={`sleep-${preview}-${biometricSummary.sleep}`}
                initial={reduceMotion ? false : { opacity: 0.4, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                transition={effectsSpring}
                className="wb-m3-metric mt-1.5 text-[15px] text-[var(--ink-primary)]"
              >
                {biometricSummary.sleep}
              </m.dd>
            </div>
            <div className="min-w-0 px-1.5 sm:px-2">
              <dt className="wb-m3-eyebrow leading-tight text-[var(--ink-muted)]">
                <span>{isPlain ? 'Heart Rate' : 'Resting HR'}</span>
                {preview === 'live' && heartRatePaused && (
                  <span className="mt-0.5 block text-[10px] font-medium tracking-normal normal-case text-[var(--ink-secondary)]">
                    Paused
                  </span>
                )}
              </dt>
              <m.dd
                key={`rhr-${preview}-${biometricSummary.rhrShort}`}
                initial={reduceMotion ? false : { opacity: 0.4, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                transition={effectsSpring}
                className="wb-m3-metric mt-1.5 text-[15px] text-[var(--ink-primary)]"
              >
                {biometricSummary.rhrShort}
              </m.dd>
            </div>
            <div className="min-w-0 px-1.5 sm:px-2">
              <dt className="wb-m3-eyebrow leading-tight text-[var(--ink-muted)]">
                Low-energy
              </dt>
              <m.dd
                key={`low-${preview}-${biometricSummary.lowEnergy}`}
                initial={reduceMotion ? false : { opacity: 0.4, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                transition={effectsSpring}
                className="wb-m3-metric mt-1.5 text-[15px] text-[var(--ink-primary)]"
              >
                {biometricSummary.lowEnergy}
              </m.dd>
            </div>
          </dl>

          <m.p
            key={`guidance-${preview}-${displayZone}`}
            initial={reduceMotion ? false : { opacity: 0.45, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={effectsSpring}
            className="wb-prose mt-3.5 text-[12.5px] leading-relaxed text-[var(--ink-secondary)]"
          >
            {displayGuidance}
          </m.p>

          {preview === 'live' && displayScore !== null && (
            <p className="mt-2 text-xs text-[var(--ink-muted)] tabular-nums">
              Active drivers:{' '}
              {[
                hasSleep ? `Sleep ${safeSleepHours.toFixed(1)}h` : null,
                hasHr ? `RHR ${safeRestingHr} bpm` : null,
                analytics.hasMoodData && analytics.avgScore !== null
                  ? `Mood ${analytics.avgScore.toFixed(1)}/5`
                  : null,
                `${safeLowEnergyDays} low-energy ${safeLowEnergyDays === 1 ? 'day' : 'days'}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
        </div>

        {/* Routine Action: Navigate to Routines (M3 Expressive Filled Pill -> Squircle) */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--border-hairline)] pt-3.5">
          <span className="wb-m3-eyebrow text-[var(--ink-muted)]">
            {isPlain ? 'Guided calming exercises' : 'Vagal recovery modules'}
          </span>
          <ExpressiveButton
            variant="filled"
            size="md"
            onClick={onLaunchBreathingReset}
            leadingIcon={<Wind className="h-3.5 w-3.5" />}
            className="wb-m3-label-strong"
          >
            {isPlain ? 'Open Routines' : 'Start Reset in Routines'}
          </ExpressiveButton>
        </div>
      </section>
    );
  }
);
BurnoutGauge.displayName = 'BurnoutGauge';

