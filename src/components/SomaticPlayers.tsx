import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronRight,
  Music,
  Pause,
  Phone,
  Play,
  RotateCcw,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AppSettings, ResetProtocol } from '../types/wellbe';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useDragToScroll } from '../hooks/useDragToScroll';
import { useAccessibility } from '../context/AccessibilityContext';
import {
  prefetchCalmFemaleVoice,
  speakCalmFemaleVoice,
  stopCalmVoice,
} from '../utils/voiceover';
import { SoothingAmbientEngine } from '../utils/soothingAmbientEngine';

interface ProtocolPlayerProps {
  protocols: ResetProtocol[];
  titleOverride?: string;
  settings: AppSettings;
  onClose: () => void;
  onCompleteSession: () => void;
  onSaveGratitude: (note: string) => void;
}

type BreathPhase = 'Inhale' | 'Hold' | 'Exhale';

/** Pure deterministic 4-7-8 cadence calculation from elapsed seconds (19s cycle) */
function get478State(elapsedSec: number): { phase: BreathPhase; remainingInPhase: number } {
  const mod = elapsedSec % 19;
  if (mod < 4) return { phase: 'Inhale', remainingInPhase: 4 - mod };
  if (mod < 11) return { phase: 'Hold', remainingInPhase: 11 - mod };
  return { phase: 'Exhale', remainingInPhase: 19 - mod };
}

/** Pure deterministic 4-4-6 panic anchor cadence from elapsed seconds (14s cycle) */
function get446State(elapsedSec: number): {
  phase: BreathPhase;
  remainingInPhase: number;
  cycleIndex: number;
} {
  const cycleIndex = Math.floor(elapsedSec / 14);
  const mod = elapsedSec % 14;
  if (mod < 4) return { phase: 'Inhale', remainingInPhase: 4 - mod, cycleIndex };
  if (mod < 8) return { phase: 'Hold', remainingInPhase: 8 - mod, cycleIndex };
  return { phase: 'Exhale', remainingInPhase: 14 - mod, cycleIndex };
}

/* ==========================================================================
   In-App Procedural Calming Ambient Audio (100% Local Web Audio Synthesis)
   Warm pastoral chord pads + gentle felt-piano motifs + stereo hall reverb.
   Zero external YouTube embeds, redirects, or network dependencies.
   ========================================================================== */
const AMBIENT_TRACK_TITLE = 'Soothing Sanctuary';
const AMBIENT_TRACK_SUBTITLE = 'Warm Piano & Pad';

interface SoothingRelaxationAudioProps {
  /** Whether the parent meditation / panic session is currently running */
  sessionRunning: boolean;
  /** Respects Quiet Visual-Only Cues unless user unmutes for this session */
  mutedByQuietMode?: boolean;
  /** Optional callback when user unmutes music while Quiet Mode is active */
  onRequestUnmuteSession?: () => void;
  /** Visual variant for modal vs full-screen sanctuary */
  variant?: 'modal' | 'sanctuary';
}

const SoothingRelaxationAudio: React.FC<SoothingRelaxationAudioProps> = React.memo(
  ({
    sessionRunning,
    mutedByQuietMode = false,
    onRequestUnmuteSession,
    variant = 'modal',
  }) => {
    const a11y = useAccessibility();
    const engineRef = useRef<SoothingAmbientEngine | null>(null);
    const isMountedRef = useRef(true);
    const lastNonZeroVolumeRef = useRef(50);
    const gestureStartedRef = useRef(false);
    const prevMutedByQuietRef = useRef(mutedByQuietMode);
    const [musicEnabled, setMusicEnabled] = useState(!mutedByQuietMode);
    const [isMuted, setIsMuted] = useState(mutedByQuietMode);
    const [volume, setVolume] = useState(50);
    const [needsTapToUnlock, setNeedsTapToUnlock] = useState(false);
    const preQuietMusicRef = useRef(!mutedByQuietMode);
    const preQuietMutedRef = useRef(mutedByQuietMode);
    const volumeRef = useRef(volume);
    volumeRef.current = volume;

    const getOrCreateEngine = useCallback(() => {
      if (!engineRef.current) {
        engineRef.current = new SoothingAmbientEngine();
      }
      return engineRef.current;
    }, []);

    // Graceful fade-out (~450ms) and full disposal when leaving Panic Anchor or switching views
    useEffect(() => {
      isMountedRef.current = true;
      return () => {
        isMountedRef.current = false;
        gestureStartedRef.current = false;
        if (engineRef.current) {
          engineRef.current.stopAndDispose();
          engineRef.current = null;
        }
      };
    }, []);

    // Sync quiet-mode transitions cleanly without clobbering prior manual music pause/mute state
    useEffect(() => {
      const wasMutedByQuiet = prevMutedByQuietRef.current;
      prevMutedByQuietRef.current = mutedByQuietMode;
      if (mutedByQuietMode === wasMutedByQuiet) return;

      if (mutedByQuietMode) {
        preQuietMusicRef.current = musicEnabled;
        preQuietMutedRef.current = isMuted;
        setIsMuted(true);
      } else {
        setIsMuted(preQuietMutedRef.current);
        setMusicEnabled(preQuietMusicRef.current);
        if (volumeRef.current === 0) {
          setVolume(lastNonZeroVolumeRef.current || 50);
        }
      }
    }, [mutedByQuietMode, musicEnabled, isMuted]);

    const shouldPlay = musicEnabled && sessionRunning && !mutedByQuietMode;
    const isAudiblyPlaying = shouldPlay && !isMuted && volume > 0 && !needsTapToUnlock;

    const startFromGesture = useCallback(
      (targetVol: number) => {
        gestureStartedRef.current = true;
        const engine = getOrCreateEngine();
        void engine.start(targetVol / 100, false).then((started) => {
          if (isMountedRef.current) setNeedsTapToUnlock(!started);
        });
      },
      [getOrCreateEngine]
    );

    // Drive procedural Web Audio engine smoothly on play/pause state changes
    useEffect(() => {
      let cancelled = false;

      if (shouldPlay) {
        if (gestureStartedRef.current) {
          gestureStartedRef.current = false;
          return () => {
            cancelled = true;
          };
        }
        const engine = getOrCreateEngine();
        void engine.start(volume / 100, isMuted).then((started) => {
          if (cancelled) return;
          setNeedsTapToUnlock(!started);
        });
      } else {
        gestureStartedRef.current = false;
        if (engineRef.current) {
          engineRef.current.pause();
        }
      }

      return () => {
        cancelled = true;
      };
      // Volume & mute updates are applied smoothly in the dedicated effect below
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [shouldPlay, getOrCreateEngine]);

    // Smoothly ramp gain when volume or mute changes while running
    useEffect(() => {
      if (!engineRef.current || !shouldPlay) return;
      engineRef.current.setVolume(volume / 100, isMuted || mutedByQuietMode);
    }, [volume, isMuted, mutedByQuietMode, shouldPlay]);

    const handleToggleMusic = useCallback(() => {
      const restoredVol = volume > 0 ? volume : Math.max(15, lastNonZeroVolumeRef.current || 45);
      // Explicit user gesture unlocks Web Audio immediately if autoplay was blocked
      if (mutedByQuietMode && onRequestUnmuteSession) {
        onRequestUnmuteSession();
        setIsMuted(false);
        setMusicEnabled(true);
        if (volume === 0) setVolume(restoredVol);
        if (sessionRunning) {
          startFromGesture(restoredVol);
        }
        return;
      }

      if (needsTapToUnlock) {
        setIsMuted(false);
        setMusicEnabled(true);
        if (volume === 0) setVolume(restoredVol);
        if (sessionRunning) {
          startFromGesture(restoredVol);
        }
        return;
      }

      const nextEnabled = !musicEnabled;
      setMusicEnabled(nextEnabled);
      if (nextEnabled) {
        if (volume === 0) setVolume(restoredVol);
        if (isMuted) setIsMuted(false);
        if (sessionRunning) {
          startFromGesture(restoredVol);
        }
      } else {
        gestureStartedRef.current = false;
        engineRef.current?.pause();
      }
    }, [
      mutedByQuietMode,
      onRequestUnmuteSession,
      needsTapToUnlock,
      musicEnabled,
      sessionRunning,
      volume,
      isMuted,
      startFromGesture,
    ]);

    const handleToggleMute = useCallback(() => {
      const restoredVol = volume > 0 ? volume : Math.max(15, lastNonZeroVolumeRef.current || 45);
      if (mutedByQuietMode && onRequestUnmuteSession) {
        onRequestUnmuteSession();
        setIsMuted(false);
        setMusicEnabled(true);
        if (volume === 0) setVolume(restoredVol);
        if (sessionRunning) {
          startFromGesture(restoredVol);
        }
        return;
      }

      const effectivelyMuted = isMuted || volume === 0;
      const nextMuted = !effectivelyMuted;
      setIsMuted(nextMuted);
      if (!nextMuted) {
        if (volume === 0) setVolume(restoredVol);
        if (needsTapToUnlock && shouldPlay) {
          startFromGesture(restoredVol);
        } else {
          engineRef.current?.setVolume(restoredVol / 100, false);
        }
      } else {
        engineRef.current?.setVolume(volume / 100, true);
      }
    }, [
      mutedByQuietMode,
      onRequestUnmuteSession,
      isMuted,
      needsTapToUnlock,
      sessionRunning,
      shouldPlay,
      volume,
      startFromGesture,
    ]);

    const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      if (mutedByQuietMode) return;
      const nextVol = Number(e.target.value);
      if (nextVol > 0) {
        lastNonZeroVolumeRef.current = nextVol;
      }
      setVolume(nextVol);
      const nextMuted = nextVol === 0;
      if (nextVol > 0 && isMuted) {
        setIsMuted(false);
      } else if (nextVol === 0 && !isMuted) {
        setIsMuted(true);
      }
      if (nextVol > 0 && needsTapToUnlock && shouldPlay) {
        startFromGesture(nextVol);
      } else {
        engineRef.current?.setVolume(nextVol / 100, nextMuted);
      }
    };

    const statusLabel = isAudiblyPlaying
      ? 'Playing'
      : needsTapToUnlock && shouldPlay
        ? 'Tap Play to start'
        : mutedByQuietMode || isMuted || volume === 0
          ? 'Muted'
          : musicEnabled && !sessionRunning
            ? 'Paused with timer'
            : 'Paused';

    return (
      <div
        data-no-drag-scroll="true"
        className={`relative overflow-hidden rounded-2xl border border-[var(--border-hairline)] ${
          variant === 'sanctuary'
            ? 'liquid-glass w-full max-w-md px-3 py-2'
            : 'bg-[var(--surface-subtle)] px-3 py-2'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-[205px] flex-1 items-center gap-2.5">
            <button
              type="button"
              onClick={handleToggleMusic}
              aria-pressed={isAudiblyPlaying}
              aria-label={
                isAudiblyPlaying
                  ? 'Pause calming ambient audio'
                  : 'Play calming ambient audio'
              }
              style={{
                backgroundColor: isAudiblyPlaying
                  ? 'var(--accent-soft)'
                  : 'var(--surface-card)',
                color: isAudiblyPlaying ? 'var(--accent-primary)' : 'var(--ink-muted)',
                border: '1px solid var(--border-hairline)',
                touchAction: 'manipulation',
                WebkitTapHighlightColor: 'transparent',
              }}
              className="flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              {isAudiblyPlaying ? (
                <Pause className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4 translate-x-[0.5px]" aria-hidden="true" />
              )}
            </button>

            <div className="min-w-0 text-left">
              <div className="flex items-center gap-1.5">
                <Music className="h-3 w-3 shrink-0 text-[var(--bio-mint)]" aria-hidden="true" />
                <p className="truncate text-xs font-semibold text-[var(--ink-primary)]">
                  {AMBIENT_TRACK_TITLE}
                </p>
                {isAudiblyPlaying && (
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--bio-mint)] ${
                      a11y.reduceMotion ? '' : 'animate-pulse'
                    }`}
                  />
                )}
              </div>
              <p className="truncate text-xs text-[var(--ink-muted)]">
                {AMBIENT_TRACK_SUBTITLE} · {statusLabel}
              </p>
            </div>
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={handleToggleMute}
              aria-pressed={isMuted || volume === 0}
              aria-label={
                isMuted || volume === 0
                  ? 'Unmute calming ambient audio'
                  : 'Mute calming ambient audio'
              }
              style={{
                touchAction: 'manipulation',
                WebkitTapHighlightColor: 'transparent',
              }}
              className="flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4 text-[var(--bio-mint)]" aria-hidden="true" />
              )}
            </button>

            <div className="flex min-h-[44px] items-center px-1">
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={mutedByQuietMode || isMuted ? 0 : volume}
                disabled={mutedByQuietMode}
                onChange={handleVolumeChange}
                aria-label="Calming ambient audio volume"
                style={{
                  touchAction: 'manipulation',
                  WebkitTapHighlightColor: 'transparent',
                }}
                className="h-[44px] min-h-[44px] w-20 cursor-pointer accent-[var(--accent-primary)] disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
              />
            </div>
          </div>
        </div>
      </div>
    );
  }
);
SoothingRelaxationAudio.displayName = 'SoothingRelaxationAudio';

export const ProtocolPlayerModal: React.FC<ProtocolPlayerProps> = ({
  protocols,
  titleOverride,
  settings,
  onClose,
  onCompleteSession,
  onSaveGratitude,
}) => {
  const a11y = useAccessibility();
  const dialogRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const handleSafeProtocolClose = useCallback(() => {
    stopCalmVoice();
    onClose();
  }, [onClose]);
  useFocusTrap(dialogRef, handleSafeProtocolClose, true);
  useDragToScroll(bodyRef, { axis: 'y' });

  const [stepIdx, setStepIdx] = useState(0);
  const [sessionMusicUnmuted, setSessionMusicUnmuted] = useState(false);
  const [sessionVoiceUnmuted, setSessionVoiceUnmuted] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState('');
  const current = protocols[stepIdx] ?? protocols[0];
  const hasProtocol = Boolean(current);
  const safeCurrent: ResetProtocol = current ?? {
    id: 'breathing',
    title: 'Somatic Reset',
    shortTitle: 'Reset',
    targetState: 'Steady',
    durationMin: 1,
    durationLabel: '1 min',
    type: 'breathing',
    steps: [],
  };
  const totalSeconds = Math.max(30, safeCurrent.durationMin * 60);
  const effectiveReduceMotion = a11y.reduceMotion || settings.reduceMotion;
  const effectiveQuietMusic = a11y.quietCues && !sessionMusicUnmuted;
  const effectiveVoiceOn = voiceEnabled && (!a11y.quietCues || sessionVoiceUnmuted);

  useEffect(() => {
    if (!hasProtocol) {
      onClose();
    }
  }, [hasProtocol, onClose]);

  // Drift-free elapsed second tracking
  const [isRunning, setIsRunning] = useState(safeCurrent.type !== 'gratitude');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [checkedGrounding, setCheckedGrounding] = useState<number[]>([]);
  const [gratitudeNote, setGratitudeNote] = useState('');
  const [gratitudeError, setGratitudeError] = useState('');
  const [gratitudeSaved, setGratitudeSaved] = useState(false);
  const [voiceReplayNonce, setVoiceReplayNonce] = useState(0);

  const gratitudeTimerRef = useRef<number | null>(null);
  const startTimestampRef = useRef<number>(Date.now());
  const accumulatedMsRef = useRef<number>(0);
  const completionSpokenRef = useRef<string | null>(null);

  // Reset cleanly whenever step changes
  useEffect(() => {
    if (gratitudeTimerRef.current) {
      window.clearTimeout(gratitudeTimerRef.current);
      gratitudeTimerRef.current = null;
    }
    accumulatedMsRef.current = 0;
    startTimestampRef.current = Date.now();
    completionSpokenRef.current = null;
    setElapsedSec(0);
    setCheckedGrounding([]);
    setGratitudeNote('');
    setGratitudeError('');
    setGratitudeSaved(false);
    setVoiceNotice('');
    setIsRunning(safeCurrent.type !== 'gratitude');
  }, [safeCurrent.id, safeCurrent.type, stepIdx]);

  useEffect(() => {
    return () => {
      if (gratitudeTimerRef.current) window.clearTimeout(gratitudeTimerRef.current);
      stopCalmVoice();
    };
  }, []);

  // Drift-free single interval (computes from monotonic wall clock delta)
  useEffect(() => {
    if (!hasProtocol || !isRunning || safeCurrent.type === 'gratitude') return;
    startTimestampRef.current = Date.now();
    let completedInEffect = false;

    const interval = window.setInterval(() => {
      const totalMs = accumulatedMsRef.current + (Date.now() - startTimestampRef.current);
      const nextElapsed = Math.floor(totalMs / 1000);
      if (nextElapsed >= totalSeconds) {
        completedInEffect = true;
        accumulatedMsRef.current = totalSeconds * 1000;
        setElapsedSec((prev) => (prev === totalSeconds ? prev : totalSeconds));
        setIsRunning(false);
      } else {
        setElapsedSec((prev) => (prev === nextElapsed ? prev : nextElapsed));
      }
    }, 250);

    return () => {
      if (!completedInEffect) {
        accumulatedMsRef.current = Math.min(
          totalSeconds * 1000,
          accumulatedMsRef.current + (Date.now() - startTimestampRef.current)
        );
      }
      window.clearInterval(interval);
    };
  }, [hasProtocol, isRunning, safeCurrent.type, totalSeconds]);

  const secondsLeft = Math.max(0, totalSeconds - elapsedSec);
  const mins = Math.floor(secondsLeft / 60);
  const secs = String(secondsLeft % 60).padStart(2, '0');
  const isLast = stepIdx >= protocols.length - 1;

  const isBreathingMode = safeCurrent.type === 'breathing' || safeCurrent.type === 'panic';
  const { phase: breathPhase, remainingInPhase: phaseSec } = useMemo(
    () => (safeCurrent.type === 'panic' ? get446State(elapsedSec) : get478State(elapsedSec)),
    [safeCurrent.type, elapsedSec]
  );

  const phaseTotalSec =
    safeCurrent.type === 'panic'
      ? breathPhase === 'Inhale'
        ? 4
        : breathPhase === 'Hold'
          ? 4
          : 6
      : breathPhase === 'Inhale'
        ? 4
        : breathPhase === 'Hold'
          ? 7
          : 8;
  const phaseProgressPct = Math.min(
    100,
    Math.max(0, Math.round(((phaseTotalSec - phaseSec + 1) / phaseTotalSec) * 100))
  );
  const sessionProgressPct = Math.min(
    100,
    Math.max(0, Math.round((elapsedSec / totalSeconds) * 100))
  );

  const activeSequenceStepIdx = useMemo(() => {
    if (safeCurrent.steps.length === 0) return -1;
    if (secondsLeft === 0) return safeCurrent.steps.length - 1;
    const stepWindow = Math.max(1, totalSeconds / safeCurrent.steps.length);
    return Math.min(safeCurrent.steps.length - 1, Math.floor(elapsedSec / stepWindow));
  }, [elapsedSec, safeCurrent.steps.length, secondsLeft, totalSeconds]);

  const breathingVisualCaption =
    secondsLeft === 0
      ? 'Breathing exercise complete. Notice how your body feels.'
      : !isRunning
        ? 'Paused. Resume whenever you are ready.'
        : breathPhase === 'Inhale'
          ? 'Inhale gently through your nose.'
          : breathPhase === 'Hold'
            ? 'Hold softly without tension.'
            : 'Exhale slowly and let your shoulders drop.';

  // Announce breathing phase transitions politely to screen readers (only when phase changes)
  const phaseAnnouncement =
    isBreathingMode && isRunning
      ? breathPhase === 'Inhale'
        ? 'Inhale gently for 4 seconds'
        : breathPhase === 'Hold'
          ? safeCurrent.type === 'panic'
            ? 'Hold gently for 4 seconds'
            : 'Hold breath for 7 seconds'
          : safeCurrent.type === 'panic'
            ? 'Exhale slowly for 6 seconds'
            : 'Exhale slowly for 8 seconds'
      : '';

  // Calm, gentle woman's voiceover for breathing phase cues & somatic exercise guidance
  const protocolSpokenCue = useMemo(() => {
    if (!hasProtocol || safeCurrent.type === 'gratitude') return '';
    if (isBreathingMode) {
      if (secondsLeft === 0) return 'Exercise complete. Notice how your body feels.';
      if (breathPhase === 'Inhale') return 'Inhale gently through your nose.';
      if (breathPhase === 'Hold') return 'Hold softly without tension.';
      return 'Exhale slowly and let your shoulders drop.';
    }
    if (safeCurrent.type === 'grounding') {
      const nextStepIdx = safeCurrent.steps.findIndex((_, idx) => !checkedGrounding.includes(idx));
      if (nextStepIdx === -1) {
        return 'All five grounding steps are complete. Take one slow breath.';
      }
      if (secondsLeft === 0) {
        return 'Exercise complete. Notice how your body feels.';
      }
      return safeCurrent.steps[nextStepIdx];
    }
    if (secondsLeft === 0) {
      return 'Exercise complete. Notice how your body feels.';
    }
    if (safeCurrent.steps.length > 0 && activeSequenceStepIdx >= 0) {
      return safeCurrent.steps[activeSequenceStepIdx];
    }
    return '';
  }, [
    activeSequenceStepIdx,
    breathPhase,
    checkedGrounding,
    hasProtocol,
    isBreathingMode,
    safeCurrent.steps,
    safeCurrent.type,
    secondsLeft,
  ]);

  // Pre-warm breathing phase clips when voice guidance is turned on
  useEffect(() => {
    if (!hasProtocol || !effectiveVoiceOn || !isBreathingMode) return;
    prefetchCalmFemaleVoice('Inhale gently through your nose.');
    prefetchCalmFemaleVoice('Hold softly without tension.');
    prefetchCalmFemaleVoice('Exhale slowly and let your shoulders drop.');
  }, [hasProtocol, effectiveVoiceOn, isBreathingMode]);

  const handleUnmuteMusicSession = useCallback(() => {
    setSessionMusicUnmuted(true);
  }, []);

  const allGroundingChecked =
    safeCurrent.type === 'grounding' &&
    safeCurrent.steps.length > 0 &&
    checkedGrounding.length >= safeCurrent.steps.length;
  const isCompletedCue =
    safeCurrent.type !== 'gratitude' && (secondsLeft === 0 || allGroundingChecked);
  const completionSignature = isCompletedCue
    ? `${stepIdx}:${safeCurrent.id}:${secondsLeft === 0 ? 'time' : 'ground'}`
    : null;

  useEffect(() => {
    if (!hasProtocol || !effectiveVoiceOn || !protocolSpokenCue) {
      stopCalmVoice();
      return;
    }
    if (!isRunning) {
      // Speak completion once if timer reached 0 (never replay while paused or when toggling checks while paused)
      const isNaturalTimerFinish = secondsLeft === 0;
      if (
        !isNaturalTimerFinish ||
        !completionSignature ||
        completionSpokenRef.current === completionSignature
      ) {
        stopCalmVoice();
        return;
      }
      completionSpokenRef.current = completionSignature;
    } else if (isCompletedCue && completionSignature) {
      if (completionSpokenRef.current === completionSignature) {
        return;
      }
      completionSpokenRef.current = completionSignature;
    }

    void speakCalmFemaleVoice(protocolSpokenCue, {
      onError: (msg) => {
        setVoiceNotice(msg);
        setVoiceEnabled(false);
      },
    });
  }, [
    hasProtocol,
    effectiveVoiceOn,
    isRunning,
    isCompletedCue,
    completionSignature,
    secondsLeft,
    protocolSpokenCue,
    voiceReplayNonce,
  ]);

  if (!hasProtocol) {
    return null;
  }

  const handleResetTimer = () => {
    stopCalmVoice();
    accumulatedMsRef.current = 0;
    startTimestampRef.current = Date.now();
    completionSpokenRef.current = null;
    if (safeCurrent.type === 'grounding' && checkedGrounding.length >= safeCurrent.steps.length) {
      setCheckedGrounding([]);
    }
    setElapsedSec(0);
    setIsRunning(true);
    setVoiceReplayNonce((n) => n + 1);
  };

  const handleToggleTimer = () => {
    if (!isRunning && secondsLeft === 0) {
      handleResetTimer();
      return;
    }
    setIsRunning((r) => !r);
  };

  const handleFinishOrNext = () => {
    stopCalmVoice();
    if (!isLast) {
      setStepIdx((i) => i + 1);
      return;
    }
    onCompleteSession();
    onClose();
  };

  const handleGratitudeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = gratitudeNote.trim();
    if (!trimmed) {
      setGratitudeError('Please enter a short gratitude note before saving.');
      document.getElementById('gratitude-textarea')?.focus();
      return;
    }
    setGratitudeError('');
    onSaveGratitude(trimmed);
    setGratitudeSaved(true);
    if (gratitudeTimerRef.current) window.clearTimeout(gratitudeTimerRef.current);
    gratitudeTimerRef.current = window.setTimeout(() => {
      if (!isLast) {
        setStepIdx((i) => i + 1);
      } else {
        onCompleteSession();
        onClose();
      }
    }, 750);
  };

  const orbScale =
    effectiveReduceMotion || !isRunning
      ? 1
      : breathPhase === 'Inhale'
        ? 1.18
        : breathPhase === 'Hold'
          ? 1.18
          : 0.86;

  const anySessionUnmuted = sessionMusicUnmuted || (voiceEnabled && sessionVoiceUnmuted);

  return (
    <div
      style={{ zIndex: 'var(--z-modal)', backgroundColor: 'var(--scrim-bg)' }}
      className="fixed inset-0 flex items-center justify-center p-3 sm:p-4"
      onClick={handleSafeProtocolClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="protocol-player-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="liquid-glass-strong flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl text-[var(--ink-primary)]"
      >
        {/* Pinned Top Bar */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[var(--ink-muted)] tabular-nums">
              {titleOverride
                ? `${titleOverride} · Step ${stepIdx + 1} of ${protocols.length}`
                : `${safeCurrent.targetState} · ${safeCurrent.durationLabel}`}
            </p>
            <h2 id="protocol-player-title" className="mt-1 text-lg font-semibold">
              {safeCurrent.title}
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {safeCurrent.type !== 'gratitude' && (
              <button
                type="button"
                onClick={() => {
                  setVoiceNotice('');
                  if (a11y.quietCues && !sessionVoiceUnmuted) {
                    setSessionVoiceUnmuted(true);
                    setVoiceEnabled(true);
                  } else {
                    setVoiceEnabled((v) => !v);
                  }
                }}
                aria-pressed={effectiveVoiceOn}
                aria-label={effectiveVoiceOn ? 'Turn voice guide off' : 'Turn gentle voice guide on'}
                className="inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--surface-hover)]"
              >
                {effectiveVoiceOn ? (
                  <Volume2 className="h-3.5 w-3.5 text-[var(--bio-mint)]" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                )}
                <span>{effectiveVoiceOn ? 'Voice On' : 'Voice'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleSafeProtocolClose}
              aria-label="Exit protocol player"
              className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Single polite screen-reader announcer combining phase cues and voice notices */}
        <div role="status" className="sr-only" aria-live="polite" aria-atomic="true">
          {voiceNotice || phaseAnnouncement}
        </div>

        {/* Internally Scrollable Body */}
        <div ref={bodyRef} className="flex-1 space-y-4 overflow-y-auto px-5 py-5 sm:px-6">
          {/* Quiet / Visual-Only Cues Inline Notice + Session Unmute */}
          {a11y.quietCues && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2 font-medium text-[var(--ink-secondary)]">
                {anySessionUnmuted ? (
                  <Volume2 className="h-4 w-4 shrink-0 text-[var(--bio-mint)]" />
                ) : (
                  <VolumeX className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                )}
                <span>
                  {anySessionUnmuted
                    ? 'Session cues unmuted for this exercise'
                    : 'Quiet Visual-Only Cues · Sound & haptics muted'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (anySessionUnmuted) {
                    setSessionMusicUnmuted(false);
                    setSessionVoiceUnmuted(false);
                    setVoiceEnabled(false);
                    stopCalmVoice();
                  } else {
                    setSessionMusicUnmuted(true);
                    setSessionVoiceUnmuted(true);
                  }
                }}
                className="min-h-[44px] rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3 text-xs font-semibold text-[var(--accent-primary)] hover:bg-[var(--surface-hover)]"
              >
                {anySessionUnmuted ? 'Return to quiet mode' : 'Unmute for this session'}
              </button>
            </div>
          )}

          {voiceNotice && (
            <p className="text-center text-xs text-[var(--ink-muted)]">
              {voiceNotice}
            </p>
          )}

          {/* Local Procedural Ambient Audio — Warm Piano & Pad */}
          <SoothingRelaxationAudio
            sessionRunning={safeCurrent.type === 'gratitude' ? true : isRunning}
            mutedByQuietMode={effectiveQuietMusic}
            onRequestUnmuteSession={handleUnmuteMusicSession}
            variant="modal"
          />

          {isBreathingMode && (
            <div className="flex flex-col items-center py-2 text-center">
              {effectiveReduceMotion ? (
                <div className="w-full space-y-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 text-left">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-widest text-[var(--accent-primary)] tabular-nums">
                      {secondsLeft === 0
                        ? 'Complete'
                        : isRunning
                          ? `${breathPhase} · ${phaseSec}s`
                          : 'Paused'}
                    </span>
                    <span className="font-mono-tabular text-xs text-[var(--ink-muted)]">
                      {mins}:{secs} left
                    </span>
                  </div>
                  <p className="text-center font-mono-tabular text-5xl font-semibold text-[var(--ink-primary)]">
                    {secondsLeft === 0 ? 'Done' : `${phaseSec}s`}
                  </p>

                  {/* Smooth Static Progress Bar for Current Phase (zero pulsing rings) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-muted)] tabular-nums">
                      <span>{breathPhase} progress</span>
                      <span>Session {sessionProgressPct}%</span>
                    </div>
                    <div
                      className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]"
                      role="progressbar"
                      aria-label="Breathing phase progress"
                      aria-valuenow={secondsLeft === 0 ? 100 : phaseProgressPct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <div
                        className="h-full w-full origin-left rounded-full"
                        style={{
                          transform: `scaleX(${(secondsLeft === 0 ? 100 : phaseProgressPct) / 100})`,
                          backgroundColor: 'var(--accent-primary)',
                        }}
                      />
                    </div>
                  </div>

                  <div
                    className="grid grid-cols-3 gap-2"
                    role="group"
                    aria-label={
                      safeCurrent.type === 'panic'
                        ? '4-4-6 breathing cadence phases'
                        : '4-7-8 breathing cadence phases'
                    }
                  >
                    {(safeCurrent.type === 'panic'
                      ? ([
                          { id: 'Inhale', dur: '4s' },
                          { id: 'Hold', dur: '4s' },
                          { id: 'Exhale', dur: '6s' },
                        ] as const)
                      : ([
                          { id: 'Inhale', dur: '4s' },
                          { id: 'Hold', dur: '7s' },
                          { id: 'Exhale', dur: '8s' },
                        ] as const)
                    ).map((seg) => {
                      const active = isRunning && secondsLeft > 0 && breathPhase === seg.id;
                      return (
                        <div
                          key={seg.id}
                          className="rounded-xl border px-2 py-2.5 text-center"
                          style={{
                            backgroundColor: active
                              ? 'var(--accent-primary)'
                              : 'var(--surface-subtle)',
                            color: active ? 'var(--accent-primary-ink)' : 'var(--ink-secondary)',
                            borderColor: active
                              ? 'var(--accent-primary)'
                              : 'var(--border-hairline)',
                          }}
                        >
                          <p className="text-xs font-semibold">{seg.id}</p>
                          <p className="font-mono-tabular text-xs opacity-90">{seg.dur}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="relative my-5 flex h-48 w-48 items-center justify-center">
                  <div
                    className="absolute inset-0 rounded-full transition-transform duration-1000"
                    style={{
                      transform: `scale(${orbScale})`,
                      backgroundColor: 'var(--accent-soft)',
                      border: '2px solid var(--accent-primary)',
                    }}
                  />
                  <div className="relative z-10 text-center">
                    <p className="text-xs font-semibold uppercase tracking-widest text-[var(--accent-primary)]">
                      {secondsLeft === 0 ? 'Complete' : isRunning ? breathPhase : 'Paused'}
                    </p>
                    <p className="mt-1 font-mono-tabular text-4xl font-semibold">
                      {secondsLeft === 0 ? 'Done' : `${phaseSec}s`}
                    </p>
                    <p className="mt-1 font-mono-tabular text-xs text-[var(--ink-muted)]">
                      {mins}:{secs} left
                    </p>
                  </div>
                </div>
              )}

              {/* Large Visual Caption for Quiet Mode & Easy Glancing */}
              <p className="mx-auto mt-5 max-w-sm text-center text-sm font-semibold text-[var(--ink-primary)]">
                {breathingVisualCaption}
              </p>
              <p className="mx-auto mt-1.5 max-w-sm text-center text-xs leading-relaxed text-[var(--ink-secondary)]">
                {safeCurrent.type === 'panic'
                  ? '4s gentle nasal inhale · 4s steady hold · 6s slow exhale through pursed lips.'
                  : '4s gentle nasal inhale · 7s quiet hold · 8s slow exhale through pursed lips.'}
              </p>
            </div>
          )}

          {safeCurrent.type === 'grounding' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-[var(--ink-muted)] tabular-nums">
                <span>
                  {a11y.plainLanguage
                    ? '5-4-3-2-1 Notice Your Surroundings'
                    : '5-4-3-2-1 Sensory Orientation'}
                </span>
                <span className="font-mono-tabular font-semibold text-[var(--ink-primary)]">
                  {checkedGrounding.length}/{safeCurrent.steps.length} · {mins}:{secs}
                </span>
              </div>
              {effectiveReduceMotion && (
                <div
                  className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]"
                  role="progressbar"
                  aria-label="Grounding steps completed"
                  aria-valuenow={Math.round(
                    (checkedGrounding.length / Math.max(1, safeCurrent.steps.length)) * 100
                  )}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="h-full w-full origin-left rounded-full"
                    style={{
                      transform: `scaleX(${
                        checkedGrounding.length / Math.max(1, safeCurrent.steps.length)
                      })`,
                      backgroundColor: 'var(--q-green-solid)',
                    }}
                  />
                </div>
              )}
              {safeCurrent.steps.map((stepText, idx) => {
                const done = checkedGrounding.includes(idx);
                return (
                  <button
                    key={idx}
                    type="button"
                    aria-pressed={done}
                    onClick={() =>
                      setCheckedGrounding((prev) =>
                        prev.includes(idx)
                          ? prev.filter((x) => x !== idx)
                          : [...prev, idx]
                      )
                    }
                    className="flex min-h-[48px] w-full items-start gap-3 rounded-xl border p-3 text-left text-xs leading-relaxed transition-colors"
                    style={{
                      backgroundColor: done
                        ? 'var(--q-green-bg)'
                        : 'var(--surface-card)',
                      borderColor: done
                        ? 'var(--q-green-border)'
                        : 'var(--border-hairline)',
                      color: done ? 'var(--q-green-fg)' : 'var(--ink-primary)',
                    }}
                  >
                    <span
                      className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border"
                      style={{
                        backgroundColor: done ? 'var(--q-green-solid)' : 'transparent',
                        borderColor: done ? 'var(--q-green-solid)' : 'var(--border-strong)',
                        color: 'var(--q-green-ink)',
                      }}
                    >
                      {done && <Check className="h-3.5 w-3.5" />}
                    </span>
                    <span>{stepText}</span>
                  </button>
                );
              })}
            </div>
          )}

          {(safeCurrent.type === 'stretch' || safeCurrent.type === 'savoring') && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--surface-subtle)] p-4">
                <div>
                  <p className="text-xs text-[var(--ink-muted)]">Session Timer</p>
                  <p className="mt-0.5 font-mono-tabular text-3xl font-bold text-[var(--ink-primary)]">
                    {secondsLeft === 0 ? 'Done' : `${mins}:${secs}`}
                  </p>
                </div>
                <span
                  className="rounded-lg border px-2.5 py-1 text-xs font-semibold"
                  style={{
                    backgroundColor:
                      secondsLeft === 0
                        ? 'var(--q-green-bg)'
                        : isRunning
                          ? 'var(--accent-soft)'
                          : 'var(--surface-card)',
                    borderColor:
                      secondsLeft === 0
                        ? 'var(--q-green-border)'
                        : 'var(--border-hairline)',
                    color:
                      secondsLeft === 0
                        ? 'var(--q-green-fg)'
                        : isRunning
                          ? 'var(--accent-primary)'
                          : 'var(--ink-muted)',
                  }}
                >
                  {secondsLeft === 0 ? 'Complete' : isRunning ? 'Active' : 'Paused'}
                </span>
              </div>

              <ol className="space-y-2">
                {safeCurrent.steps.map((s, idx) => {
                  const isActiveStep = secondsLeft > 0 && idx === activeSequenceStepIdx;
                  return (
                    <li
                      key={idx}
                      aria-current={isActiveStep ? 'step' : undefined}
                      className="flex items-start gap-3 rounded-xl border p-3 text-xs leading-relaxed transition-colors"
                      style={{
                        backgroundColor: isActiveStep
                          ? 'var(--accent-soft)'
                          : 'var(--surface-card)',
                        borderColor: isActiveStep
                          ? 'var(--accent-primary)'
                          : 'var(--border-hairline)',
                        color: isActiveStep ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                      }}
                    >
                      <span className="font-mono-tabular font-semibold text-[var(--accent-primary)]">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span>{s}</span>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}

          {safeCurrent.type === 'gratitude' && (
            <form onSubmit={handleGratitudeSubmit} className="space-y-3" noValidate>
              <label htmlFor="gratitude-textarea" className="block text-xs leading-relaxed text-[var(--ink-secondary)]">
                Capture one concrete moment, person, or steady anchor from today. Saving adds
                a Grateful entry directly to your local Mood Log.
              </label>
              <textarea
                id="gratitude-textarea"
                data-autofocus="true"
                rows={4}
                value={gratitudeNote}
                onChange={(e) => {
                  setGratitudeNote(e.target.value);
                  if (gratitudeError) setGratitudeError('');
                }}
                placeholder="Today I'm grateful for…"
                aria-invalid={Boolean(gratitudeError)}
                aria-describedby={gratitudeError ? 'gratitude-textarea-error' : undefined}
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-3.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
              />
              {gratitudeError && (
                <p
                  id="gratitude-textarea-error"
                  role="alert"
                  className="text-xs font-medium text-[var(--q-red-fg)]"
                >
                  {gratitudeError}
                </p>
              )}
              <button
                type="submit"
                disabled={gratitudeSaved}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-opacity disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-primary-ink)',
                }}
              >
                <Check className="h-4 w-4" />
                <span>
                  {gratitudeSaved ? 'Saved to Mood Log' : 'Save Gratitude to Mood Log'}
                </span>
              </button>
            </form>
          )}
        </div>

        {/* Pinned Footer Controls: Pause/Resume, Reset, Skip (in multi-step), Finish/Next */}
        {safeCurrent.type !== 'gratitude' && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] sm:px-6">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleTimer}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3.5 text-xs font-semibold text-[var(--ink-primary)]"
              >
                {isRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{isRunning ? 'Pause' : secondsLeft === 0 ? 'Restart' : 'Resume'}</span>
              </button>
              <button
                type="button"
                onClick={handleResetTimer}
                aria-label="Restart step timer"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleFinishOrNext}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-primary-ink)',
                }}
              >
                <span>
                  {isLast
                    ? titleOverride
                      ? 'Finish Routine'
                      : a11y.plainLanguage
                        ? 'Finish Exercise'
                        : 'Finish Reset'
                    : secondsLeft > 0
                      ? 'Skip Step'
                      : 'Next Step'}
                </span>
                {!isLast && secondsLeft > 0 ? (
                  <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* ==========================================================================
   Voice Panic Anchor — Full-screen ultra-calm breathing & voice grounding sanctuary
   ========================================================================== */

interface PanicAnchorProps {
  settings: AppSettings;
  onClose: () => void;
  onComplete: () => void;
  onOpenCheckIn?: () => void;
}

const ANCHOR_PHRASES = [
  'You are safe in this room. Let your shoulders drop two inches.',
  'Feel the solid ground supporting both of your feet right now.',
  'Your nervous system is loud, not broken. Lengthen your exhale slowly.',
  'Name one quiet object in front of you and trace its edges.',
];

export const VoicePanicAnchorOverlay: React.FC<PanicAnchorProps> = ({
  settings,
  onClose,
  onComplete,
  onOpenCheckIn,
}) => {
  const a11y = useAccessibility();
  const overlayRef = useRef<HTMLDivElement>(null);

  const stopSpeech = useCallback(() => {
    stopCalmVoice();
  }, []);

  const handleSafeClose = useCallback(() => {
    stopSpeech();
    onClose();
  }, [onClose, stopSpeech]);

  const handleUnmuteMusicSession = useCallback(() => {
    setSessionMusicUnmuted(true);
  }, []);

  useFocusTrap(overlayRef, handleSafeClose, true);
  useDragToScroll(overlayRef, { axis: 'y' });

  const [isRunning, setIsRunning] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [manualPhraseOffset, setManualPhraseOffset] = useState(0);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [sessionMusicUnmuted, setSessionMusicUnmuted] = useState(false);
  const [sessionVoiceUnmuted, setSessionVoiceUnmuted] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState('');
  const [panicReplayNonce, setPanicReplayNonce] = useState(0);
  const prevManualOffsetRef = useRef(0);

  const effectiveReduceMotion = a11y.reduceMotion || settings.reduceMotion;
  const effectiveVoiceOn = voiceEnabled && (!a11y.quietCues || sessionVoiceUnmuted);
  const effectiveQuietMusic = a11y.quietCues && !sessionMusicUnmuted;
  const anySessionUnmuted = sessionMusicUnmuted || (voiceEnabled && sessionVoiceUnmuted);

  const startRef = useRef<number>(Date.now());
  const accMsRef = useRef<number>(0);

  // Drift-free breathing cadence timer
  useEffect(() => {
    if (!isRunning) return;
    startRef.current = Date.now();
    const timer = window.setInterval(() => {
      const ms = accMsRef.current + (Date.now() - startRef.current);
      const nextSec = Math.floor(ms / 1000);
      setElapsedSec((prev) => (prev === nextSec ? prev : nextSec));
    }, 250);
    return () => {
      accMsRef.current += Date.now() - startRef.current;
      window.clearInterval(timer);
    };
  }, [isRunning]);

  const { phase, remainingInPhase: sec, cycleIndex } = useMemo(
    () => get446State(elapsedSec),
    [elapsedSec]
  );

  const panicPhaseTotal = phase === 'Inhale' ? 4 : phase === 'Hold' ? 4 : 6;
  const panicPhasePct = Math.min(
    100,
    Math.max(0, Math.round(((panicPhaseTotal - sec + 1) / panicPhaseTotal) * 100))
  );

  const phraseIdx = (cycleIndex + manualPhraseOffset) % ANCHOR_PHRASES.length;

  useEffect(() => {
    return () => stopSpeech();
  }, [stopSpeech]);

  // Immediately silence speech if user toggles Quiet Cues ON
  useEffect(() => {
    if (a11y.quietCues && !sessionVoiceUnmuted) {
      stopSpeech();
    }
  }, [a11y.quietCues, sessionVoiceUnmuted, stopSpeech]);

  useEffect(() => {
    if (!effectiveVoiceOn) {
      stopSpeech();
      prevManualOffsetRef.current = manualPhraseOffset;
      return;
    }

    const manualChanged = prevManualOffsetRef.current !== manualPhraseOffset;
    prevManualOffsetRef.current = manualPhraseOffset;

    if (!isRunning) {
      if (manualChanged) {
        void speakCalmFemaleVoice(ANCHOR_PHRASES[phraseIdx], {
          profile: 'sanctuary',
          onError: (msg) => {
            setVoiceNotice(msg);
            setVoiceEnabled(false);
          },
        });
      } else {
        stopSpeech();
      }
      return;
    }

    // Pre-warm phase cadence & upcoming grounding phrase so transitions stay seamless
    prefetchCalmFemaleVoice('Breathe in gently.', 'sanctuary');
    prefetchCalmFemaleVoice('Hold softly.', 'sanctuary');
    prefetchCalmFemaleVoice('Exhale slowly.', 'sanctuary');
    prefetchCalmFemaleVoice(ANCHOR_PHRASES[(phraseIdx + 1) % ANCHOR_PHRASES.length], 'sanctuary');

    const cueToSpeak = manualChanged
      ? ANCHOR_PHRASES[phraseIdx]
      : phase === 'Inhale'
        ? 'Breathe in gently.'
        : phase === 'Hold'
          ? 'Hold softly.'
          : cycleIndex % 2 === 0
            ? `Exhale slowly. ${ANCHOR_PHRASES[phraseIdx]}`
            : 'Exhale slowly.';

    void speakCalmFemaleVoice(cueToSpeak, {
      profile: 'sanctuary',
      onError: (msg) => {
        setVoiceNotice(msg);
        setVoiceEnabled(false);
      },
    });
  }, [
    effectiveVoiceOn,
    isRunning,
    phase,
    phraseIdx,
    cycleIndex,
    manualPhraseOffset,
    panicReplayNonce,
    stopSpeech,
  ]);

  const handleRestartPanic = () => {
    stopSpeech();
    accMsRef.current = 0;
    startRef.current = Date.now();
    setElapsedSec(0);
    setIsRunning(true);
    setPanicReplayNonce((n) => n + 1);
  };

  const ringScale =
    effectiveReduceMotion || !isRunning
      ? 1
      : phase === 'Inhale'
        ? 1.24
        : phase === 'Hold'
          ? 1.24
          : 0.85;

  const singleLiveAnnouncement = voiceNotice
    ? voiceNotice
    : isRunning
      ? `${phase} slowly${manualPhraseOffset > 0 ? `. ${ANCHOR_PHRASES[phraseIdx]}` : ''}`
      : 'Breathing paused';

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label="Voice Panic Anchor grounding sanctuary"
      tabIndex={-1}
      style={{
        zIndex: 'var(--z-panic)',
        paddingTop: 'calc(env(safe-area-inset-top, 0px) + 1.25rem)',
        paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1.25rem)',
      }}
      className="fixed inset-0 flex flex-col justify-between overflow-y-auto bg-[var(--surface-canvas)] px-5 sm:px-8"
    >
      {/* Top Bar */}
      <div className="mx-auto flex w-full max-w-2xl shrink-0 items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[var(--ink-muted)]">
            WELLBE+ Sanctuary
          </p>
          <h2 className="text-base font-semibold text-[var(--ink-primary)]">
            {a11y.plainLanguage ? 'Panic Calm Guide' : 'Voice Panic Anchor'}
          </h2>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setVoiceNotice('');
              if (a11y.quietCues && !sessionVoiceUnmuted) {
                setSessionVoiceUnmuted(true);
                setVoiceEnabled(true);
              } else {
                setVoiceEnabled((v) => !v);
              }
            }}
            aria-pressed={effectiveVoiceOn}
            aria-label={effectiveVoiceOn ? 'Turn voice guide off' : 'Turn gentle voice guide on'}
            className="liquid-glass inline-flex min-h-[44px] items-center gap-2 rounded-xl px-3.5 text-xs font-semibold text-[var(--ink-primary)]"
          >
            {effectiveVoiceOn ? (
              <Volume2 className="h-4 w-4 text-[var(--bio-mint)]" />
            ) : (
              <VolumeX className="h-4 w-4 text-[var(--ink-muted)]" />
            )}
            <span>{effectiveVoiceOn ? 'Voice On' : 'Voice'}</span>
          </button>
          <button
            type="button"
            onClick={handleSafeClose}
            aria-label="Exit Voice Panic Anchor"
            className="liquid-glass flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--ink-primary)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Single unified polite announcer preventing interruptions between breathing, cues & notices */}
      <div role="status" className="sr-only" aria-live="polite" aria-atomic="true">
        {singleLiveAnnouncement}
      </div>

      {/* Center Somatic Breathing Visual (dead-center across aspect ratios) */}
      <div className="mx-auto my-auto flex w-full max-w-md flex-1 flex-col items-center justify-center py-6 text-center">
        {a11y.quietCues && (
          <div className="mb-5 flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-card)] px-4 py-2.5 text-xs text-[var(--ink-secondary)]">
            {anySessionUnmuted ? (
              <Volume2 className="h-3.5 w-3.5 shrink-0 text-[var(--bio-mint)]" />
            ) : (
              <VolumeX className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
            )}
            <span>
              {anySessionUnmuted
                ? 'Session audio unmuted for this sanctuary'
                : 'Quiet Cues Active · Visual-Only Mode'}
            </span>
            <button
              type="button"
              data-no-drag-scroll="true"
              onClick={() => {
                setVoiceNotice('');
                if (anySessionUnmuted) {
                  setSessionMusicUnmuted(false);
                  setSessionVoiceUnmuted(false);
                  setVoiceEnabled(false);
                  stopSpeech();
                } else {
                  setSessionMusicUnmuted(true);
                  setSessionVoiceUnmuted(true);
                  setVoiceEnabled(true);
                }
              }}
              className="inline-flex min-h-[44px] items-center rounded-lg px-2 font-semibold text-[var(--accent-primary)] underline underline-offset-2"
            >
              {anySessionUnmuted ? 'Return to quiet mode' : 'Unmute for this session'}
            </button>
          </div>
        )}

        {effectiveReduceMotion ? (
          <div className="w-full space-y-5 rounded-3xl border border-[var(--border-strong)] bg-[var(--surface-card)] p-6">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--bio-mint)] tabular-nums">
              {isRunning ? `${phase} · ${sec}s` : 'Paused'}
            </p>
            <p className="font-mono-tabular text-6xl font-semibold text-[var(--ink-primary)]">
              {sec}s
            </p>

            {/* Static Phase Progress Bar (replaces pulsing circle cleanly) */}
            <div
              className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]"
              role="progressbar"
              aria-label="Current breathing phase progress"
              aria-valuenow={panicPhasePct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full w-full origin-left rounded-full"
                style={{
                  transform: `scaleX(${panicPhasePct / 100})`,
                  backgroundColor: 'var(--bio-mint)',
                }}
              />
            </div>

            <div
              className="grid grid-cols-3 gap-2"
              role="group"
              aria-label="4-4-6 breathing cadence phases"
            >
              {(
                [
                  { id: 'Inhale', dur: '4s' },
                  { id: 'Hold', dur: '4s' },
                  { id: 'Exhale', dur: '6s' },
                ] as const
              ).map((seg) => {
                const active = isRunning && phase === seg.id;
                return (
                  <div
                    key={seg.id}
                    className="rounded-xl border px-2 py-2.5 text-center"
                    style={{
                      backgroundColor: active
                        ? 'var(--accent-primary)'
                        : 'var(--surface-subtle)',
                      color: active ? 'var(--accent-primary-ink)' : 'var(--ink-secondary)',
                      borderColor: active
                        ? 'var(--accent-primary)'
                        : 'var(--border-hairline)',
                    }}
                  >
                    <p className="text-xs font-semibold">{seg.id}</p>
                    <p className="font-mono-tabular text-xs opacity-90">{seg.dur}</p>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="relative my-6 flex h-56 w-56 items-center justify-center sm:my-7 sm:h-64 sm:w-64">
            <div
              className="liquid-glass absolute inset-0 rounded-full transition-transform duration-1000"
              style={{
                transform: `scale(${ringScale})`,
                borderColor: 'var(--bio-mint)',
              }}
            />
            <div className="relative z-10">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--bio-mint)]">
                {isRunning ? phase : 'Paused'}
              </p>
              <p className="mt-2 font-mono-tabular text-5xl font-bold text-[var(--ink-primary)]">
                {sec}
              </p>
              <p className="mt-2 text-xs text-[var(--ink-muted)]">
                4s in · 4s hold · 6s slow exhale
              </p>
            </div>
          </div>
        )}

        <p
          className="mx-auto mt-6 max-w-md text-center text-lg font-medium leading-relaxed text-[var(--ink-primary)]"
          style={{ textWrap: 'balance' }}
        >
          {ANCHOR_PHRASES[phraseIdx]}
        </p>

        {voiceNotice && (
          <p className="mt-2 text-xs text-[var(--ink-muted)]">
            {voiceNotice}
          </p>
        )}

        {/* Local Procedural Ambient Audio — Warm Piano & Pad */}
        <div className="mt-6 w-full max-w-md">
          <SoothingRelaxationAudio
            sessionRunning={isRunning}
            mutedByQuietMode={effectiveQuietMusic}
            onRequestUnmuteSession={handleUnmuteMusicSession}
            variant="sanctuary"
          />
        </div>
      </div>

      {/* Bottom Safe Controls + Calm Check-In & 988 Support */}
      <div className="mx-auto flex w-full max-w-md shrink-0 flex-col gap-2.5">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setIsRunning((r) => !r)}
            className="liquid-glass inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold text-[var(--ink-primary)]"
          >
            {isRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            <span>{isRunning ? 'Pause' : 'Resume'}</span>
          </button>
          <button
            type="button"
            onClick={handleRestartPanic}
            aria-label="Restart breathing cycle"
            className="liquid-glass inline-flex min-h-[46px] min-w-[46px] items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold text-[var(--ink-primary)]"
          >
            <RotateCcw className="h-4 w-4" />
            <span className="hidden sm:inline">Restart</span>
          </button>
          <button
            type="button"
            onClick={() => setManualPhraseOffset((o) => o + 1)}
            className="liquid-glass min-h-[46px] flex-1 rounded-xl px-4 text-xs font-semibold text-[var(--ink-primary)]"
          >
            Next Cue
          </button>
          <button
            type="button"
            onClick={() => {
              stopSpeech();
              onComplete();
              onClose();
            }}
            className="min-h-[46px] flex-1 rounded-xl px-4 text-xs font-semibold"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-primary-ink)',
            }}
          >
            I Feel Steadier
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          {onOpenCheckIn && (
            <button
              type="button"
              onClick={() => {
                stopSpeech();
                onComplete();
                onOpenCheckIn();
              }}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3.5 font-semibold text-[var(--ink-primary)] hover:bg-[var(--surface-hover)]"
            >
              How do you feel now? Check in
            </button>
          )}
          <a
            href="tel:988"
            data-no-drag-scroll="true"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3.5 font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            <Phone className="h-3.5 w-3.5 shrink-0 text-[var(--q-red-fg)]" aria-hidden="true" />
            <span>
              Talk to someone: <span className="font-mono-tabular font-semibold">988</span>
            </span>
          </a>
        </div>
      </div>
    </div>
  );
};
