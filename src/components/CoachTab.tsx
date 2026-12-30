import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import {
  AlertCircle,
  Check,
  Copy,
  MessageSquare,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  Watch,
  Wind,
} from 'lucide-react';
import {
  AppSettings,
  CoachMessage,
  DailyBiometrics,
  MoodEntry,
  ResetProtocol,
} from '../types/wellbe';
import { RESET_PROTOCOLS } from '../data/wellbeData';
import { TrendsAnalytics, computeAnalytics } from '../utils/analytics';
import {
  WearableDeviceId,
  WearableSensors,
  getWearableDeviceInfo,
} from '../utils/wearablesStorage';
import { useDragToScroll } from '../hooks/useDragToScroll';
import {
  useAccessibility,
  useEffectiveReduceMotion,
} from '../context/AccessibilityContext';
import { speakCalmFemaleVoice, stopCalmVoice } from '../utils/voiceover';
import { safeCopyText } from '../utils/browser';
import { getM3Spring, m3Shapes } from '../design/m3ExpressiveTokens';
import {
  ExpressiveMorphLoader,
  ExpressiveSkeletonBone,
} from './ExpressiveLoaders';
import { ExpressiveButton } from './ExpressiveControls';

interface CoachTabProps {
  isActive?: boolean;
  todayDateKey?: string;
  messages: CoachMessage[];
  biometrics: DailyBiometrics[];
  entries: MoodEntry[];
  settings: AppSettings;
  wearableSensors?: WearableSensors;
  pairedDeviceId?: WearableDeviceId | null;
  onAddMessage: (msg: CoachMessage) => void;
  onRemoveMessage?: (id: string) => void;
  onClearChat: () => void;
  onLaunchProtocol: (protocol: ResetProtocol) => void;
  onOpenTherapistSummary: () => void;
}

const PROMPT_SETS: string[][] = [
  [
    'Unpack my recent 7-day mood trends',
    'Suggest a 3-minute reset for work stress',
    'Help me label mixed emotions right now',
  ],
  [
    'How did my sleep hours affect my afternoon mood?',
    'Design a calm wind-down for higher resting HR nights',
    'Why do my lower-energy check-ins cluster in certain windows?',
  ],
  [
    'Reflect on my most uplifting context drivers this week',
    'Prepare 3 grounded talking points for my therapist',
    'Walk me through releasing physical shoulder and jaw tension',
  ],
];

const BREATHING_PROTOCOL = RESET_PROTOCOLS[0];
const GROUNDING_PROTOCOL = RESET_PROTOCOLS[2];

function extractProtocolSuggestions(content: string): ResetProtocol[] {
  const lower = content.toLowerCase();
  const matched: ResetProtocol[] = [];
  const pushType = (type: ResetProtocol['type']) => {
    if (matched.length >= 2) return;
    const found = RESET_PROTOCOLS.find((p) => p.type === type);
    if (found && !matched.some((m) => m.id === found.id)) {
      matched.push(found);
    }
  };

  if (/\b(4-7-8|calm breathing|coherent breath|exhale|paced breath)\b/.test(lower)) {
    pushType('breathing');
  }
  if (/\b(5-4-3-2-1|grounding|sensory scan|mindful grounding)\b/.test(lower)) {
    pushType('grounding');
  }
  if (/\b(shoulder|jaw|pmr|progressive muscle|neck release|stretch)\b/.test(lower)) {
    pushType('stretch');
  }
  if (/\b(savoring|positive savoring|linger|joy)\b/.test(lower)) {
    pushType('savoring');
  }
  if (/\b(three good moments|gratitude|appreciat)\b/.test(lower)) {
    pushType('gratitude');
  }
  return matched;
}

interface CoachContextSummaryPayload {
  rangeLabel: string;
  totalLogged: number;
  avgScore: number | null;
  avgState: string;
  streakDays: number;
  burnoutScore: number | null;
  burnoutZone: string;
  avgSleepHours: number | null;
  avgHrv: number | null;
  avgRestingHr: number | null;
  topDriver: string;
  recentEntries: Array<{
    date: string;
    emotion: string;
    score: number;
  }>;
}

function buildOfflineCoachFallback(
  prompt: string,
  summary: CoachContextSummaryPayload,
  errorReason: string
): { content: string; citations: string[] } {
  const lower = prompt.toLowerCase();
  const citations: string[] = [];
  const lines: string[] = [
    `Live Coach unavailable (${errorReason}). Here is an offline reflection grounded in your local data:`,
  ];

  if (summary.totalLogged > 0 && summary.avgScore !== null) {
    citations.push(`${summary.totalLogged} mood logs (${summary.avgScore.toFixed(1)}/5)`);
    const latest = summary.recentEntries[0];
    lines.push(
      `• Recent mood pattern: Across ${summary.totalLogged} recent check-ins, mood averaged ${summary.avgScore.toFixed(1)}/5 (${summary.avgState})${
        latest ? `, most recently logging ${latest.emotion}` : ''
      }.`
    );
  } else {
    lines.push(
      '• Check-in baseline: Log a quick RULER tile whenever you have a moment to calibrate personalized mood reflections.'
    );
  }

  if (summary.avgSleepHours !== null || summary.avgHrv !== null) {
    const bioParts: string[] = [];
    if (summary.avgSleepHours !== null) {
      bioParts.push(`sleep ~${summary.avgSleepHours.toFixed(1)}h`);
    }
    if (summary.avgHrv !== null) {
      bioParts.push(`HRV ~${summary.avgHrv} ms`);
    }
    if (summary.avgRestingHr !== null) {
      bioParts.push(`resting HR ~${summary.avgRestingHr} bpm`);
    }
    citations.push(bioParts.join(' · '));
    lines.push(
      `• Recovery cues: Biometric baseline shows ${bioParts.join(', ')}${
        summary.burnoutScore !== null ? ` (${summary.burnoutZone} strain index: ${summary.burnoutScore}/100)` : ''
      }.`
    );
  }

  if (/sleep|night|tired|hr|wind-down/.test(lower)) {
    lines.push(
      '• Gentle step: Try a 2-minute 4-7-8 Calm Breathing cycle tonight to lengthen your exhale and soften evening autonomic arousal.'
    );
  } else if (/shoulder|jaw|tension|body|stretch/.test(lower)) {
    lines.push(
      '• Gentle step: Try Shoulder & Jaw Release or a brief Mindful Grounding Scan to notice where tension softens on the exhale.'
    );
  } else if (/mixed|label|emotion/.test(lower)) {
    lines.push(
      '• Gentle step: Name energy (high vs. low) before pleasantness, then run a 5-4-3-2-1 Grounding check to anchor in present sensations.'
    );
  } else {
    lines.push(
      `• Helpful anchor: Your top logged driver is ${summary.topDriver}. Consider pairing today with a 2-minute 4-7-8 Calm Breathing or Mindful Grounding Scan reset.`
    );
  }

  return { content: lines.join('\n\n'), citations };
}

interface CoachMessageRowProps {
  msg: CoachMessage;
  isSpeaking: boolean;
  isSending: boolean;
  reduceMotion?: boolean;
  calmMode?: boolean;
  onToggleSpeak: (msg: CoachMessage) => void;
  onLaunchProtocol: (protocol: ResetProtocol) => void;
  onRetry?: (prompt: string, errorMsgId: string) => void;
}

const CoachMessageRow: React.FC<CoachMessageRowProps> = React.memo(
  ({
    msg,
    isSpeaking,
    isSending,
    reduceMotion = false,
    calmMode = false,
    onToggleSpeak,
    onLaunchProtocol,
    onRetry,
  }) => {
    const isUser = msg.role === 'user';
    const [copied, setCopied] = useState(false);
    const copyTimerRef = useRef<number | null>(null);

    useEffect(() => {
      return () => {
        if (copyTimerRef.current !== null) {
          window.clearTimeout(copyTimerRef.current);
        }
      };
    }, []);

    const handleCopy = async () => {
      const ok = await safeCopyText(msg.content);
      if (ok) {
        setCopied(true);
        if (copyTimerRef.current !== null) {
          window.clearTimeout(copyTimerRef.current);
        }
        copyTimerRef.current = window.setTimeout(() => {
          setCopied(false);
          copyTimerRef.current = null;
        }, 2000);
      }
    };

    const suggestedProtocols = useMemo(
      () => (isUser ? [] : extractProtocolSuggestions(msg.content)),
      [isUser, msg.content]
    );

    const entranceTransition = getM3Spring('defaultSpatial', {
      reduceMotion,
      calmMode,
    });
    return (
      <m.div
        initial={reduceMotion ? false : { opacity: 0, y: 14, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={entranceTransition}
        role={msg.isError ? 'alert' : undefined}
        className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
      >
        <div
          className="min-w-0 max-w-[90%] select-text rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed"
          style={
            isUser
              ? {
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-primary-ink)',
                }
              : msg.isError
                ? {
                    backgroundColor: 'var(--q-red-bg)',
                    color: 'var(--q-red-fg)',
                    border: '1px solid var(--q-red-border)',
                  }
                : {
                    backgroundColor: 'var(--surface-subtle)',
                    color: 'var(--ink-primary)',
                    border: '1px solid var(--border-hairline)',
                  }
          }
        >
          {!isUser && (
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold opacity-95">
              <div className="flex items-center gap-1.5">
                {msg.isError ? (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <Sparkles className="h-3 w-3 shrink-0 text-[var(--bio-mint)]" />
                )}
                <span>{msg.isError ? 'Offline Snapshot · Connection Notice' : 'AI Coach'}</span>
              </div>
              {!msg.isError && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    data-no-drag-scroll="true"
                    onClick={handleCopy}
                    aria-label={copied ? 'Copied coach reply' : 'Copy coach reply'}
                    className="-my-2.5 inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-lg px-2 text-xs font-semibold text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)]"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3 w-3 text-[var(--accent-primary)]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    data-no-drag-scroll="true"
                    onClick={() => onToggleSpeak(msg)}
                    aria-pressed={isSpeaking}
                    aria-label={isSpeaking ? 'Stop voiceover' : 'Listen with gentle voice'}
                    className="-my-2.5 inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-lg px-2 text-xs font-semibold text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)]"
                  >
                    {isSpeaking ? (
                      <>
                        <VolumeX className="h-3 w-3 text-[var(--bio-mint)]" />
                        <span>Stop</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="h-3 w-3" />
                        <span>Listen</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
          <div className="wb-prose overflow-x-auto whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
            {msg.content}
          </div>
          {!isUser && (suggestedProtocols.length > 0 || (msg.isError && msg.retryPrompt)) && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {msg.isError && msg.retryPrompt && onRetry && (
                <button
                  type="button"
                  data-no-drag-scroll="true"
                  disabled={isSending}
                  onClick={() => onRetry(msg.retryPrompt!, msg.id)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-current/30 bg-[var(--surface-card)] px-3 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--surface-hover)] disabled:opacity-60"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Retry Live Coach</span>
                </button>
              )}
              {suggestedProtocols.map((proto) => (
                <button
                  key={proto.id}
                  type="button"
                  data-no-drag-scroll="true"
                  onClick={() => onLaunchProtocol(proto)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3 text-xs font-semibold text-[var(--accent-primary)] transition-colors hover:bg-[var(--accent-soft)]"
                >
                  <Wind className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Launch {proto.shortTitle || proto.title}</span>
                </button>
              ))}
            </div>
          )}
          {msg.citations && msg.citations.length > 0 && (
            <p className="mt-2 break-words border-t border-[var(--border-hairline)] pt-1.5 text-xs text-[var(--ink-muted)] tabular-nums">
              Grounded in: {msg.citations.join(' · ')}
            </p>
          )}
        </div>
      </m.div>
    );
  }
);
CoachMessageRow.displayName = 'CoachMessageRow';

interface CoachTelemetrySidebarProps {
  analytics: TrendsAnalytics;
  plainLanguage: boolean;
  mobileVisible: boolean;
  deviceName: string;
  isPaired: boolean;
  wearableSensors: WearableSensors;
  onLaunchProtocol: (protocol: ResetProtocol) => void;
  onOpenTherapistSummary: () => void;
}

const CoachTelemetrySidebar: React.FC<CoachTelemetrySidebarProps> = React.memo(
  ({
    analytics,
    plainLanguage,
    mobileVisible,
    deviceName,
    isPaired,
    wearableSensors,
    onLaunchProtocol,
    onOpenTherapistSummary,
  }) => {
    const sidebarScrollRef = useRef<HTMLElement>(null);
    useDragToScroll(sidebarScrollRef, { axis: 'y' });

    const sleepValue = !isPaired
      ? 'Unpaired'
      : !wearableSensors.sleep
        ? 'Paused'
        : analytics.hasBiometricData
          ? `${analytics.avgSleepHours.toFixed(1)}h · Q${analytics.avgSleepQuality}`
          : 'No data';

    const hrValue = !isPaired
      ? 'Unpaired'
      : !wearableSensors.heartRateHrv
        ? 'Paused'
        : analytics.hasBiometricData
          ? `${analytics.avgHrvMs} ms · ${analytics.avgRestingHr} bpm`
          : 'No data';

    return (
      <aside
        ref={sidebarScrollRef}
        aria-label="Live telemetry context shared with coach"
        className={`wb-surface hide-scrollbar min-h-0 min-w-0 flex-1 flex-col justify-between gap-3 overflow-y-auto overscroll-contain rounded-2xl p-4 lg:flex lg:w-[328px] lg:flex-none xl:w-[376px] ${
          mobileVisible ? 'flex' : 'hidden'
        }`}
      >
        <div className="space-y-3">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--bio-mint)]">
              <Watch className="h-3.5 w-3.5 shrink-0" />
              <span>
                {plainLanguage
                  ? isPaired
                    ? `Your Recent ${deviceName} & Mood Summary`
                    : 'Your Recent Mood Summary'
                  : isPaired
                    ? `Factual Telemetry · ${deviceName}`
                    : 'Factual Telemetry · No Wearable Paired'}
              </span>
            </div>
            <h2 className="mt-0.5 text-sm font-semibold text-[var(--ink-primary)]">
              Live 7-Day Reference
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              Metrics passed to WELLBE+ Coach so advice stays grounded in your real logs.
            </p>
          </div>

          <dl className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)] text-xs">
            <div className="flex justify-between gap-2 py-2">
              <dt className="text-[var(--ink-muted)]">Mood average</dt>
              <dd className="text-right font-mono-tabular font-semibold text-[var(--ink-primary)]">
                {analytics.avgScore !== null
                  ? `${analytics.avgScore.toFixed(1)}/5.0 · ${analytics.avgStateLabel}`
                  : 'No logs yet'}
              </dd>
            </div>
            <div className="flex justify-between gap-2 py-2">
              <dt className="text-[var(--ink-muted)]">
                {plainLanguage ? 'Stress & strain score' : 'Autonomic strain index'}
              </dt>
              <dd className="text-right font-mono-tabular font-semibold text-[var(--ink-primary)]">
                {analytics.burnoutScore !== null
                  ? `${analytics.burnoutScore}/100 · ${analytics.burnoutZone}`
                  : 'Uncalibrated'}
              </dd>
            </div>
            <div className="flex justify-between gap-2 py-2">
              <dt className="text-[var(--ink-muted)]">
                Avg Sleep ({isPaired ? deviceName : 'Wearable'})
              </dt>
              <dd className="text-right font-mono-tabular font-semibold text-[var(--ink-primary)]">
                {sleepValue}
              </dd>
            </div>
            <div className="flex justify-between gap-2 py-2">
              <dt className="text-[var(--ink-muted)]">
                {plainLanguage
                  ? 'Heart Rate Variability / Resting HR'
                  : 'Est. HRV / Resting HR'}
              </dt>
              <dd className="shrink-0 text-right font-mono-tabular font-semibold text-[var(--ink-primary)]">
                {hrValue}
              </dd>
            </div>
            <div className="flex justify-between gap-2 py-2">
              <dt className="text-[var(--ink-muted)]">Top uplifting driver</dt>
              <dd className="font-semibold text-[var(--ink-primary)]">
                {analytics.topUpliftingDriver?.tag ?? '—'}
              </dd>
            </div>
          </dl>
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-[var(--ink-muted)]">
            {plainLanguage ? 'Quick Calming Exercises' : 'Quick Somatic Shortcuts'}
          </p>
          <button
            type="button"
            onClick={() => onLaunchProtocol(BREATHING_PROTOCOL)}
            className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--surface-hover)]"
          >
            <span className="flex items-center gap-2">
              <Wind className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              <span>4-7-8 Calm Breathing</span>
            </span>
            <span className="text-[var(--ink-muted)]">Launch</span>
          </button>
          <button
            type="button"
            onClick={() => onLaunchProtocol(GROUNDING_PROTOCOL)}
            className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--surface-hover)]"
          >
            <span>Mindful Grounding Scan</span>
            <span className="text-[var(--ink-muted)]">Launch</span>
          </button>
          <button
            type="button"
            onClick={onOpenTherapistSummary}
            className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--surface-hover)]"
          >
            <span>Generate Therapist Summary</span>
            <span className="text-[var(--ink-muted)]">Open</span>
          </button>
        </div>
      </aside>
    );
  }
);
CoachTelemetrySidebar.displayName = 'CoachTelemetrySidebar';

interface CoachComposerFormProps {
  isSending: boolean;
  plainLanguage: boolean;
  onSendPrompt: (text: string) => void;
}

const CoachComposerForm: React.FC<CoachComposerFormProps> = React.memo(
  ({ isSending, plainLanguage, onSendPrompt }) => {
    const [input, setInput] = useState('');

    const handleSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      const trimmed = input.trim();
      if (!trimmed || isSending) return;
      setInput('');
      onSendPrompt(trimmed);
    };

    const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
      const inputEl = e.currentTarget;
      window.setTimeout(() => {
        try {
          inputEl.scrollIntoView({ block: 'nearest' });
        } catch {
          // Ignore scrollIntoView errors in restricted sandboxes
        }
      }, 120);
    };

    return (
      <form
        onSubmit={handleSubmit}
        className="mt-2 flex shrink-0 items-center gap-2 border-t border-[var(--border-hairline)] pt-2.5 sm:mt-2.5"
      >
        <label htmlFor="coach-composer-input" className="sr-only">
          Message WELLBE+ Coach
        </label>
        <input
          id="coach-composer-input"
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onFocus={handleFocus}
          readOnly={isSending}
          aria-busy={isSending || undefined}
          placeholder={
            isSending ? 'Coach is drafting a reflection…' : 'Ask about moods, sleep, or a quick reset...'
          }
          className={`min-h-[44px] min-w-0 flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] ${
            isSending ? 'opacity-75' : ''
          }`}
        />
        <ExpressiveButton
          type="submit"
          variant="filled"
          size="md"
          disabled={isSending || !input.trim()}
          leadingIcon={<Send className="h-4 w-4" />}
          aria-label="Send message to WELLBE+ Coach"
        >
          <span className={plainLanguage ? 'inline' : 'hidden sm:inline'}>Send</span>
        </ExpressiveButton>
      </form>
    );
  }
);
CoachComposerForm.displayName = 'CoachComposerForm';

export const CoachTab: React.FC<CoachTabProps> = React.memo(
  ({
    isActive = true,
    todayDateKey,
    messages,
    biometrics,
    entries,
    settings,
    wearableSensors,
    pairedDeviceId,
    onAddMessage,
    onRemoveMessage,
    onClearChat,
    onLaunchProtocol,
    onOpenTherapistSummary,
  }) => {
    const activeDeviceName = useMemo(
      () =>
        pairedDeviceId === null
          ? 'No wearable paired'
          : (getWearableDeviceInfo(pairedDeviceId)?.name ?? 'Pixel Watch'),
      [pairedDeviceId]
    );
    const activeSensors: WearableSensors = wearableSensors ?? {
      heartRateHrv: true,
      sleep: true,
      steps: true,
    };

    const lastAnalyticsRef = useRef<TrendsAnalytics | null>(null);
    const analytics = useMemo(() => {
      if (!isActive && lastAnalyticsRef.current) {
        return lastAnalyticsRef.current;
      }
      const next = computeAnalytics(entries, biometrics, 7, todayDateKey, {
        sensors: activeSensors,
      });
      lastAnalyticsRef.current = next;
      return next;
    }, [isActive, entries, biometrics, todayDateKey, activeSensors]);

    const coachA11y = useAccessibility();
    const appEffectiveReduceMotion = useEffectiveReduceMotion();
    const effectiveReduceMotion = coachA11y.hasReduceMotionOverride
      ? appEffectiveReduceMotion
      : Boolean(appEffectiveReduceMotion || settings.reduceMotion);
    const [promptSetIdx, setPromptSetIdx] = useState(0);
    const [isSending, setIsSending] = useState(false);
    const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
    const [ttsNotice, setTtsNotice] = useState<string | null>(null);
    const speakingMsgIdRef = useRef<string | null>(null);
    speakingMsgIdRef.current = speakingMsgId;
    const sendingRef = useRef(false);
    const msgSeqRef = useRef(0);
    const [mobileView, setMobileView] = useState<'chat' | 'context'>('chat');
    const scrollRef = useRef<HTMLDivElement>(null);
    const quickChipsRef = useRef<HTMLDivElement>(null);
    const abortControllerRef = useRef<AbortController | null>(null);
    const requestGenRef = useRef(0);
    const latestSendStateRef = useRef({
      messages,
      analytics,
      entries,
      isSending,
      activeDeviceName,
      activeSensors,
      pairedDeviceId,
      onAddMessage,
      onRemoveMessage,
    });
    latestSendStateRef.current = {
      messages,
      analytics,
      entries,
      isSending,
      activeDeviceName,
      activeSensors,
      pairedDeviceId,
      onAddMessage,
      onRemoveMessage,
    };
    useDragToScroll(scrollRef, { axis: 'y' });
    useDragToScroll(quickChipsRef, { axis: 'x' });

    useEffect(() => {
      if (!isActive && speakingMsgIdRef.current !== null) {
        stopCalmVoice();
        setSpeakingMsgId(null);
      }
    }, [isActive]);

    // Track mobile virtual keyboard height via visualViewport (ignoring pinch-zoom) so Coach composer stays visible
    useEffect(() => {
      if (!isActive || typeof window === 'undefined' || !window.visualViewport) return;
      const vv = window.visualViewport;
      const root = document.documentElement;
      const syncHeight = () => {
        const isZoomed = typeof vv.scale === 'number' && vv.scale > 1.05;
        if (!isZoomed && vv.height > 0 && vv.height < window.innerHeight - 60) {
          root.style.setProperty('--wb-vvh', `${Math.round(vv.height)}px`);
          root.setAttribute('data-keyboard-open', 'true');
          if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
          }
        } else {
          root.style.removeProperty('--wb-vvh');
          root.removeAttribute('data-keyboard-open');
        }
      };
      syncHeight();
      vv.addEventListener('resize', syncHeight);
      return () => {
        vv.removeEventListener('resize', syncHeight);
        root.style.removeProperty('--wb-vvh');
        root.removeAttribute('data-keyboard-open');
      };
    }, [isActive]);

    useEffect(() => {
      return () => {
        requestGenRef.current += 1;
        abortControllerRef.current?.abort();
        abortControllerRef.current = null;
        stopCalmVoice();
        sendingRef.current = false;
      };
    }, []);

    useEffect(() => {
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    }, [messages, isSending, mobileView]);

    const handleToggleSpeakMessage = useCallback((msg: CoachMessage) => {
      if (speakingMsgIdRef.current === msg.id) {
        stopCalmVoice();
        setSpeakingMsgId(null);
        setTtsNotice(null);
        return;
      }
      setSpeakingMsgId(msg.id);
      if (msg.content.trim().length > 1200) {
        setTtsNotice('Voice playback covers the first 1,200 characters of longer replies.');
      } else {
        setTtsNotice(null);
      }
      void speakCalmFemaleVoice(msg.content, {
        onEnd: () => {
          setSpeakingMsgId((curr) => (curr === msg.id ? null : curr));
        },
        onError: (reason) => {
          setSpeakingMsgId((curr) => (curr === msg.id ? null : curr));
          setTtsNotice(
            reason && reason.trim().length > 0
              ? `Voice playback unavailable: ${reason}`
              : 'Voice playback is unavailable right now.'
          );
        },
      });
    }, []);

    const handleClearThread = () => {
      requestGenRef.current += 1;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      stopCalmVoice();
      sendingRef.current = false;
      setSpeakingMsgId(null);
      setTtsNotice(null);
      setIsSending(false);
      onClearChat();
      window.requestAnimationFrame(() => {
        const inputEl = document.getElementById('coach-composer-input');
        if (inputEl instanceof HTMLElement && !inputEl.closest('[hidden], [inert]')) {
          inputEl.focus({ preventScroll: true });
        }
      });
    };

    const sendPrompt = useCallback(async (text: string, retryErrorId?: string) => {
      const trimmed = text.trim();
      const snap = latestSendStateRef.current;
      if (!trimmed || sendingRef.current) return;
      sendingRef.current = true;

      if (retryErrorId) {
        snap.onRemoveMessage?.(retryErrorId);
      }

      setMobileView('chat');
      requestGenRef.current += 1;
      const myGen = requestGenRef.current;
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const cleanHistory = snap.messages.filter((m) => !m.isError && m.id !== retryErrorId);
      const lastClean = cleanHistory[cleanHistory.length - 1];
      const shouldAppendUserMsg = !(
        retryErrorId &&
        lastClean?.role === 'user' &&
        lastClean.content === trimmed
      );

      const userMsg: CoachMessage = {
        id: `user-${Date.now()}-${++msgSeqRef.current}`,
        role: 'user',
        content: trimmed,
        timestamp: new Date().toISOString(),
      };
      if (shouldAppendUserMsg) {
        snap.onAddMessage(userMsg);
      }
      setIsSending(true);

      const historyPayload = (shouldAppendUserMsg ? [...cleanHistory, userMsg] : cleanHistory)
        .slice(-10)
        .map((m) => ({ role: m.role, content: m.content }));

      const {
        analytics: curAnalytics,
        entries: curEntries,
        activeDeviceName: curDevice,
        activeSensors: curSensors,
        pairedDeviceId: curDeviceId,
      } = snap;
      const pausedSensorNames = [
        !curSensors.heartRateHrv ? 'Heart Rate & HRV' : null,
        !curSensors.sleep ? 'Sleep' : null,
        !curSensors.steps ? 'Steps' : null,
      ].filter((x): x is string => x !== null);

      const contextSummary = {
        rangeLabel: curAnalytics.rangeLabel,
        totalLogged: curAnalytics.totalLoggedInRange,
        avgScore: curAnalytics.avgScore,
        avgState: curAnalytics.avgStateLabel,
        streakDays: curAnalytics.activeStreak,
        burnoutScore: curAnalytics.burnoutScore,
        burnoutZone: curAnalytics.burnoutZone,
        avgSleepHours: curSensors.sleep && curAnalytics.hasBiometricData ? curAnalytics.avgSleepHours : null,
        avgSleepQuality: curSensors.sleep && curAnalytics.hasBiometricData ? curAnalytics.avgSleepQuality : null,
        avgHrv: curSensors.heartRateHrv && curAnalytics.hasBiometricData ? curAnalytics.avgHrvMs : null,
        avgRestingHr: curSensors.heartRateHrv && curAnalytics.hasBiometricData ? curAnalytics.avgRestingHr : null,
        wearableDevice: curDeviceId === null ? null : curDevice,
        pausedSensors: pausedSensorNames,
        topDriver:
          curAnalytics.topUpliftingDriver && curAnalytics.topUpliftingDriver.avgScore !== null
            ? `${curAnalytics.topUpliftingDriver.tag} (${curAnalytics.topUpliftingDriver.avgScore.toFixed(1)}/5.0 across ${curAnalytics.topUpliftingDriver.count} logs)`
            : 'No context drivers logged yet',
        recentEntries: curEntries.slice(0, 8).map((e) => ({
          date: e.dateKey,
          emotion: e.emotionLabel,
          score: e.score,
          tags: e.tags,
          note: e.note,
          source: e.source === 'watch' ? curDevice : 'App',
        })),
      };

      try {
        const res = await fetch('/api/coach', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            messages: historyPayload,
            contextSummary,
          }),
        });
        let data: { reply?: string; citations?: string[]; error?: string } = {};
        try {
          data = (await res.json()) as { reply?: string; citations?: string[]; error?: string };
        } catch {
          data = {};
        }
        if (requestGenRef.current !== myGen) return;
        const cleanReply = typeof data.reply === 'string' ? data.reply.trim() : '';
        if (!res.ok || Boolean(data.error) || !cleanReply) {
          throw new Error(
            (typeof data.error === 'string' && data.error.trim()) ||
              (res.ok ? 'Empty response from WELLBE+ Coach' : `Service returned status ${res.status}`)
          );
        }

        latestSendStateRef.current.onAddMessage({
          id: `assistant-${Date.now()}-${++msgSeqRef.current}`,
          role: 'assistant',
          content: cleanReply,
          timestamp: new Date().toISOString(),
          citations: data.citations,
        });
      } catch (err: unknown) {
        if (
          requestGenRef.current !== myGen ||
          (err instanceof DOMException && err.name === 'AbortError')
        ) {
          return;
        }
        const errorMessage =
          err instanceof Error && err.message.trim()
            ? err.message.trim()
            : 'Unable to reach live Coach service';
        const fallback = buildOfflineCoachFallback(trimmed, contextSummary, errorMessage);
        latestSendStateRef.current.onAddMessage({
          id: `error-${Date.now()}-${++msgSeqRef.current}`,
          role: 'assistant',
          content: fallback.content,
          citations: fallback.citations,
          timestamp: new Date().toISOString(),
          isError: true,
          retryPrompt: trimmed,
        });
      } finally {
        if (requestGenRef.current === myGen) {
          abortControllerRef.current = null;
          sendingRef.current = false;
          setIsSending(false);
        }
      }
    }, []);

    const handleSendPrompt = useCallback(
      (text: string) => {
        void sendPrompt(text);
      },
      [sendPrompt]
    );

    const activeSuggestions = PROMPT_SETS[promptSetIdx];

    return (
      <div className="wb-coach-viewport flex min-h-0 flex-1 flex-col gap-2 overflow-hidden sm:gap-2.5">
        {/* Header: WELLBE+ Coach title on top, date range & log count subheader beneath, full-size Context button */}
        <section className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="min-w-0">
            <h1
              className="text-2xl font-semibold tracking-tight text-[var(--ink-primary)] sm:text-[28px]"
              style={{ textWrap: 'balance' }}
            >
              WELLBE+ Coach
            </h1>
            <p className="mt-0.5 flex items-center gap-1.5 text-sm font-normal text-[var(--ink-muted)] tabular-nums">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--bio-mint)]" aria-hidden="true" />
              <span className="truncate">
                {analytics.rangeLabel}
                {analytics.totalLoggedInRange > 0
                  ? ` · ${analytics.totalLoggedInRange} ${analytics.totalLoggedInRange === 1 ? 'log' : 'logs'}`
                  : ''}
              </span>
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {/* Full-Size Mobile/Tablet Context Switcher */}
            <ExpressiveButton
              variant="outlined"
              size="md"
              selected={mobileView === 'context'}
              onClick={() =>
                setMobileView((v) => (v === 'chat' ? 'context' : 'chat'))
              }
              aria-pressed={mobileView === 'context'}
              leadingIcon={
                mobileView === 'chat' ? (
                  <Watch className="h-4 w-4 shrink-0 text-[var(--bio-mint)]" />
                ) : (
                  <MessageSquare className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                )
              }
              className="lg:hidden"
            >
              {mobileView === 'chat' ? 'Context' : 'Chat'}
            </ExpressiveButton>

            {messages.length > 0 && (
              <ExpressiveButton
                variant="outlined"
                size="md"
                onClick={handleClearThread}
                leadingIcon={<Trash2 className="h-4 w-4 shrink-0" />}
                className="text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)]"
              >
                New Thread
              </ExpressiveButton>
            )}
          </div>
        </section>

        {/* Single-Viewport Flexbox Workspace: Chat Window (flex-1) + Live Factual Telemetry Context */}
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden lg:flex-row lg:items-stretch lg:gap-4">
          {/* Conversation Panel (flexbox flex-1 + min-h-0 fills remaining vertical space without overflow) */}
          <section
            aria-label="WELLBE+ Coach conversation"
            className={`wb-surface wb-coach-chat-window min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl p-3 sm:p-4 lg:flex ${
              mobileView === 'chat' ? 'flex' : 'hidden'
            }`}
          >
            <div
              ref={scrollRef}
              className="hide-scrollbar min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pb-2 pr-0.5"
              aria-live="polite"
              aria-relevant="additions"
            >
              {messages.length === 0 ? (
                <div className="flex min-h-full flex-col py-1.5">
                  <div className="my-auto w-full">
                    <div
                      className={`mx-auto max-w-md ${
                        coachA11y.readingComfort ? 'text-left' : 'text-center'
                      }`}
                    >
                      <div
                        className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                          coachA11y.readingComfort ? '' : 'mx-auto'
                        }`}
                        style={{
                          backgroundColor: 'var(--accent-soft)',
                          color: 'var(--accent-primary)',
                        }}
                      >
                        <Sparkles className="h-4 w-4" />
                      </div>
                      <h2 className="mt-2 text-lg font-semibold text-[var(--ink-primary)]">
                        What&apos;s on your mind?
                      </h2>
                      <p className="wb-prose mt-1 text-xs leading-relaxed text-[var(--ink-secondary)] sm:text-sm">
                        Reflections are grounded directly in your local mood entries and{' '}
                        {pairedDeviceId === null ? 'wearable' : activeDeviceName} sleep, HRV, and
                        resting heart rate telemetry.
                      </p>
                    </div>

                    {/* 3 Clickable Starter Prompts (compact to fit cleanly in one viewport) */}
                    <div className="mx-auto mt-3 w-full max-w-md space-y-1.5 sm:mt-4 sm:space-y-2">
                      {activeSuggestions.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          disabled={isSending}
                          onClick={() => void sendPrompt(prompt)}
                          className="flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3.5 py-2 text-left text-xs font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-60 sm:text-sm"
                        >
                          <span>{prompt}</span>
                          <Send className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                        </button>
                      ))}

                      <div className="pt-0.5 text-center">
                        <ExpressiveButton
                          variant="text"
                          size="sm"
                          disabled={isSending}
                          onClick={() =>
                            setPromptSetIdx((i) => (i + 1) % PROMPT_SETS.length)
                          }
                          leadingIcon={<RefreshCw className="h-3.5 w-3.5" />}
                          className="hover:bg-[var(--accent-soft)]"
                        >
                          Show 3 other suggestions
                        </ExpressiveButton>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <CoachMessageRow
                    key={msg.id}
                    msg={msg}
                    isSpeaking={speakingMsgId === msg.id}
                    isSending={isSending}
                    reduceMotion={effectiveReduceMotion}
                    calmMode={settings.calmMode}
                    onToggleSpeak={handleToggleSpeakMessage}
                    onLaunchProtocol={onLaunchProtocol}
                    onRetry={(prompt, errId) => void sendPrompt(prompt, errId)}
                  />
                ))
              )}

              <AnimatePresence>
                {isSending && (
                  <m.div
                    key="coach-thinking"
                    initial={effectiveReduceMotion ? false : { opacity: 0, y: 10, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={effectiveReduceMotion ? undefined : { opacity: 0, scale: 0.96 }}
                    transition={getM3Spring('defaultEffects', {
                      reduceMotion: effectiveReduceMotion,
                      calmMode: settings.calmMode,
                    })}
                    className="flex items-start"
                    role="status"
                    aria-live="polite"
                  >
                    <div
                      className="w-full max-w-[85%] space-y-2.5 border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-3.5"
                      style={{ borderRadius: m3Shapes.large }}
                    >
                      <div className="flex items-center gap-3">
                        <ExpressiveMorphLoader
                          size={34}
                          label="WELLBE+ Coach is reflecting"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-[var(--ink-primary)]">
                            Reviewing your 7-day logs &amp; biometrics
                          </p>
                          <p className="text-xs text-[var(--ink-muted)]">
                            Drafting a grounded reflection…
                          </p>
                        </div>
                      </div>
                      <div className="space-y-1.5 pl-1">
                        <ExpressiveSkeletonBone width="92%" height={10} />
                        <ExpressiveSkeletonBone width="68%" height={10} />
                      </div>
                    </div>
                  </m.div>
                )}
              </AnimatePresence>
            </div>

            {ttsNotice && (
              <div
                role="status"
                aria-live="polite"
                className="mb-1.5 flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 py-1 text-xs text-[var(--ink-secondary)]"
              >
                <span className="py-1">{ttsNotice}</span>
                <button
                  type="button"
                  data-no-drag-scroll="true"
                  onClick={() => setTtsNotice(null)}
                  className="-mr-1 inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg px-2.5 font-semibold text-[var(--ink-primary)] underline-offset-2 hover:bg-[var(--surface-hover)] hover:underline"
                >
                  Dismiss
                </button>
              </div>
            )}

            {messages.length > 0 && !settings.focusMode && (
              <div
                ref={quickChipsRef}
                role="region"
                aria-label="Follow-up prompt suggestions"
                className="hide-scrollbar mt-1.5 flex shrink-0 items-center gap-1.5 overflow-x-auto pb-0.5 [html[data-keyboard-open='true']_&]:hidden"
              >
                {activeSuggestions.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    data-no-drag-scroll="true"
                    disabled={isSending}
                    onClick={() => void sendPrompt(prompt)}
                    className="inline-flex min-h-[44px] shrink-0 items-center rounded-full border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3.5 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] disabled:opacity-55"
                  >
                    {prompt}
                  </button>
                ))}
                <button
                  type="button"
                  data-no-drag-scroll="true"
                  disabled={isSending}
                  onClick={() => setPromptSetIdx((i) => (i + 1) % PROMPT_SETS.length)}
                  aria-label="Cycle prompt suggestions"
                  className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3 text-xs font-semibold text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] disabled:opacity-55"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>More</span>
                </button>
              </div>
            )}

            {/* Pinned Message Composer (isolated state so keystrokes never re-render chat history) */}
            <CoachComposerForm
              isSending={isSending}
              plainLanguage={settings.plainLanguage}
              onSendPrompt={handleSendPrompt}
            />
          </section>

          {/* Live Factual Telemetry Context Sidebar (memoized against message/input updates) */}
          <CoachTelemetrySidebar
            analytics={analytics}
            plainLanguage={settings.plainLanguage}
            mobileVisible={mobileView === 'context'}
            deviceName={activeDeviceName}
            isPaired={pairedDeviceId !== null}
            wearableSensors={activeSensors}
            onLaunchProtocol={onLaunchProtocol}
            onOpenTherapistSummary={onOpenTherapistSummary}
          />
        </div>
      </div>
    );
  }
);
CoachTab.displayName = 'CoachTab';
