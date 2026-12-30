import {
  ContextTag,
  DailyBiometrics,
  DayWindow,
  MoodEntry,
} from '../types/wellbe';
import {
  ALL_EMOTIONS_MAP,
  STEADY_EMOTION,
  getDayWindowFromHour,
  toLocalDateKey,
} from './wellbeData';

function makeTimestamp(
  daysAgo: number,
  hour: number,
  minute: number,
  anchorNow: Date = new Date()
): { iso: string; dateKey: string } {
  const d = new Date(
    anchorNow.getFullYear(),
    anchorNow.getMonth(),
    anchorNow.getDate(),
    12,
    0,
    0,
    0
  );
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  if (daysAgo === 0 && d.getTime() > anchorNow.getTime()) {
    d.setTime(anchorNow.getTime());
  }
  return { iso: d.toISOString(), dateKey: toLocalDateKey(d) };
}

/**
 * Generates realistic, clinically coherent 30-day mood entries and Pixel Watch biometrics
 * anchored to today so all 7D/30D analytics, D3 7x4 heatmap cells, correlation cards,
 * and ranked context triggers work richly immediately on first visit or demo reset.
 */
export function buildSeedData(): { entries: MoodEntry[]; biometrics: DailyBiometrics[] } {
  const anchorNow = new Date();
  const entries: MoodEntry[] = [];
  const biometrics: DailyBiometrics[] = [];

  const pushEntry = (
    daysAgo: number,
    hour: number,
    minute: number,
    emotionId: string,
    tags: ContextTag[],
    note: string,
    source: 'app' | 'watch' = 'app'
  ) => {
    const def = ALL_EMOTIONS_MAP[emotionId] ?? STEADY_EMOTION;
    const { iso, dateKey } = makeTimestamp(daysAgo, hour, minute, anchorNow);
    entries.push({
      id: `seed-${daysAgo}-${hour}-${minute}-${emotionId}`,
      timestamp: iso,
      dateKey,
      emotionId: def.id,
      emotionLabel: def.label,
      quadrant: def.quadrant,
      quadrantLabel: def.quadrantLabel,
      bucket: def.bucket,
      score: def.score,
      tags,
      note,
      source,
      dayWindow: getDayWindowFromHour(hour),
    });
  };

  // Last 7 days (daysAgo = 6 down to 0) — Rich multi-window logs for 7x4 heatmap
  // Day 6 ago
  pushEntry(6, 9, 10, 'tired', ['Sleep', 'Work'], 'Slow start after staying up late finishing slides.', 'watch');
  pushEntry(6, 13, 25, 'steady', ['Focus', 'Work'], 'Found a rhythm after lunch and two deep-work blocks.', 'watch');
  pushEntry(6, 17, 45, 'calm', ['Movement', 'Rest'], '25-minute brisk walk outside cleared the fog.', 'app');
  pushEntry(6, 21, 15, 'content', ['Rest', 'Social'], 'Cooked dinner and talked with Maya on the phone.', 'app');

  // Day 5 ago
  pushEntry(5, 8, 45, 'rested', ['Sleep', 'Rest'], 'Solid 7.6 hours of sleep; woke before the alarm.', 'watch');
  pushEntry(5, 12, 50, 'energized', ['Focus', 'Movement'], 'Morning mobility session carried cleanly into design reviews.', 'app');
  pushEntry(5, 16, 40, 'joyful', ['Social', 'Work'], 'Great feedback from the team on the prototype walkthrough.', 'app');
  pushEntry(5, 20, 55, 'grateful', ['Rest', 'Social'], 'Quiet evening reading with chamomile tea.', 'app');

  // Day 4 ago
  pushEntry(4, 9, 20, 'anxious', ['Work', 'Focus'], 'Back-to-back sprint planning meetings stacked all morning.', 'app');
  pushEntry(4, 14, 15, 'stressed', ['Work'], 'Tight deadline shift; noticed jaw clenching during calls.', 'watch');
  pushEntry(4, 17, 30, 'steady', ['Movement', 'Rest'], 'Did 4-7-8 breathing and stretched by the window.', 'app');
  pushEntry(4, 21, 10, 'tired', ['Sleep', 'Work'], 'Ready for an early lights-out tonight.', 'watch');

  // Day 3 ago
  pushEntry(3, 8, 55, 'drained', ['Sleep', 'Work'], 'Woke up twice overnight; energy feels muted.', 'watch');
  pushEntry(3, 13, 10, 'frustrated', ['Work', 'Focus'], 'Context-switching between three threads slowed progress.', 'app');
  pushEntry(3, 18, 5, 'calm', ['Movement', 'Social'], 'Evening yoga class helped reset my shoulders.', 'app');
  pushEntry(3, 21, 30, 'rested', ['Rest', 'Sleep'], 'Screens off by 9 PM, felt much more settled.', 'app');

  // Day 2 ago
  pushEntry(2, 9, 5, 'calm', ['Sleep', 'Rest'], 'Restorative night; heart rate settled nicely.', 'watch');
  pushEntry(2, 13, 40, 'inspired', ['Focus', 'Work'], 'Deep uninterrupted 90-minute creative session.', 'app');
  pushEntry(2, 17, 20, 'joyful', ['Social', 'Movement'], 'Met friends for a sunset walk by the park.', 'app');
  pushEntry(2, 20, 50, 'grateful', ['Rest', 'Social'], 'Grateful for unhurried conversation and clear air.', 'app');

  // Day 1 ago (Yesterday)
  pushEntry(1, 9, 15, 'steady', ['Sleep', 'Focus'], 'Neutral start; easing into the inbox slowly.', 'watch');
  pushEntry(1, 14, 20, 'stressed', ['Work', 'Focus'], 'Afternoon budget review ran long and spiked tension.', 'app');
  pushEntry(1, 17, 50, 'content', ['Movement', 'Rest'], 'Took a 20-minute decompressing walk without headphones.', 'app');
  pushEntry(1, 21, 20, 'calm', ['Rest', 'Sleep'], 'Completed Evening Wind-Down sequence before bed.', 'app');

  // Day 0 (Today) — clamped so early-morning or midnight loads stay realistic and future-free
  const seedNowMins = anchorNow.getHours() * 60 + anchorNow.getMinutes();
  const day0FirstMins =
    seedNowMins >= 15
      ? Math.min(8 * 60 + 35, seedNowMins - 15)
      : Math.max(0, seedNowMins - 2);
  pushEntry(
    0,
    Math.floor(day0FirstMins / 60),
    day0FirstMins % 60,
    'rested',
    ['Sleep', 'Rest'],
    'Woke feeling clear-headed after 7.4h sleep.',
    'watch'
  );
  if (seedNowMins >= 30) {
    const day0SecondMins = Math.max(
      day0FirstMins + 5,
      Math.min(10 * 60 + 10, seedNowMins - 1)
    );
    pushEntry(
      0,
      Math.floor(day0SecondMins / 60),
      day0SecondMins % 60,
      'steady',
      ['Focus', 'Work'],
      'Settled into morning planning with steady pacing.',
      'app'
    );
  }

  // Days 7 to 29 ago (for 30D analytics richness)
  const historicalTemplates: Array<{
    emotionId: string;
    tags: ContextTag[];
    note: string;
    source: 'app' | 'watch';
    hour: number;
  }> = [
    { emotionId: 'calm', tags: ['Rest', 'Sleep'], note: 'Quiet morning before notifications started.', source: 'app', hour: 9 },
    { emotionId: 'energized', tags: ['Movement', 'Focus'], note: 'Strong post-run clarity during morning work.', source: 'watch', hour: 11 },
    { emotionId: 'stressed', tags: ['Work'], note: 'Dense calendar afternoon without breaks.', source: 'app', hour: 15 },
    { emotionId: 'grateful', tags: ['Social', 'Rest'], note: 'Good catch-up call with family.', source: 'app', hour: 20 },
    { emotionId: 'tired', tags: ['Sleep', 'Work'], note: 'Short sleep window showed up by mid-afternoon.', source: 'watch', hour: 16 },
    { emotionId: 'joyful', tags: ['Social', 'Movement'], note: 'Weekend trail hike in crisp weather.', source: 'app', hour: 13 },
    { emotionId: 'steady', tags: ['Focus', 'Rest'], note: 'Balanced energy across tasks.', source: 'watch', hour: 14 },
    { emotionId: 'anxious', tags: ['Work', 'Focus'], note: 'Pre-presentation jitters eased after breathing reset.', source: 'app', hour: 10 },
    { emotionId: 'content', tags: ['Rest', 'Sleep'], note: 'Slow evening routine paid off.', source: 'app', hour: 21 },
  ];

  for (let d = 7; d < 30; d++) {
    const t1 = historicalTemplates[d % historicalTemplates.length];
    const t2 = historicalTemplates[(d + 4) % historicalTemplates.length];
    pushEntry(d, t1.hour, 15, t1.emotionId, t1.tags, t1.note, t1.source);
    if (d % 2 === 0) {
      // Keep template timestamp aligned with its daytime/evening window instead of wrapping past midnight into 4–5 AM
      let secondHour = t2.hour;
      if (secondHour === t1.hour) {
        secondHour = secondHour < 18 ? secondHour + 3 : secondHour - 2;
      }
      pushEntry(d, secondHour, 30, t2.emotionId, t2.tags, t2.note, t2.source);
    }
  }

  // Biometric series for 30 days (index 0 = 29 days ago ... index 29 = today)
  // Carefully crafted for last 7 days so Sleep, HRV, RHR, Steps correlate realistically
  const last7Bio: Array<{
    sleepHours: number;
    sleepQuality: number;
    hrvMs: number;
    restingHr: number;
    steps: number;
  }> = [
    { sleepHours: 6.4, sleepQuality: 68, hrvMs: 42, restingHr: 68, steps: 6420 }, // 6 days ago
    { sleepHours: 7.7, sleepQuality: 86, hrvMs: 56, restingHr: 61, steps: 9480 }, // 5 days ago (Optimal HRV)
    { sleepHours: 6.1, sleepQuality: 62, hrvMs: 37, restingHr: 72, steps: 5120 }, // 4 days ago (Stress spike)
    { sleepHours: 6.5, sleepQuality: 66, hrvMs: 40, restingHr: 70, steps: 7180 }, // 3 days ago
    { sleepHours: 7.9, sleepQuality: 89, hrvMs: 58, restingHr: 60, steps: 10240 }, // 2 days ago (Peak Sync Day)
    { sleepHours: 7.1, sleepQuality: 78, hrvMs: 49, restingHr: 64, steps: 8340 }, // 1 day ago (Optimal HRV)
    { sleepHours: 7.4, sleepQuality: 82, hrvMs: 52, restingHr: 62, steps: 5890 }, // Today (Optimal HRV)
  ];

  const bioNoonAnchor = new Date(
    anchorNow.getFullYear(),
    anchorNow.getMonth(),
    anchorNow.getDate(),
    12,
    0,
    0,
    0
  );
  for (let daysAgo = 29; daysAgo >= 0; daysAgo--) {
    const d = new Date(bioNoonAnchor);
    d.setDate(d.getDate() - daysAgo);
    const dateKey = toLocalDateKey(d);

    let sleepHours: number;
    let sleepQuality: number;
    let hrvMs: number;
    let restingHr: number;
    let steps: number;

    if (daysAgo <= 6) {
      const preset = last7Bio[6 - daysAgo];
      sleepHours = preset.sleepHours;
      sleepQuality = preset.sleepQuality;
      hrvMs = preset.hrvMs;
      restingHr = preset.restingHr;
      steps = preset.steps;
    } else {
      // Deterministic gentle wave for days 7..29
      const wave = Math.sin(daysAgo * 0.7);
      sleepHours = Number((7.0 + wave * 0.85).toFixed(1));
      sleepQuality = Math.round(74 + wave * 12);
      hrvMs = Math.round(47 + wave * 9);
      restingHr = Math.round(65 - wave * 4);
      steps = Math.round(7600 + wave * 2100);
    }

    const optimalHrv = hrvMs >= 48 && sleepQuality >= 76;

    const makeWin = (w: DayWindow, hrvOffset: number, rhrOffset: number, stepRatio: number) => {
      const wHrv = Math.max(28, Math.round(hrvMs + hrvOffset));
      const wRhr = Math.max(54, Math.round(restingHr + rhrOffset));
      const recoveryStatus: 'Optimal HRV' | 'Balanced' | 'Strained' =
        wHrv >= 49 ? 'Optimal HRV' : wHrv >= 41 ? 'Balanced' : 'Strained';
      return {
        window: w,
        hrvMs: wHrv,
        restingHr: wRhr,
        steps: Math.round(steps * stepRatio),
        recoveryStatus,
      };
    };

    biometrics.push({
      dateKey,
      sleepHours,
      sleepQuality,
      hrvMs,
      restingHr,
      steps,
      optimalHrv,
      windows: {
        morn: makeWin('morn', 3, -2, 0.24),
        mid: makeWin('mid', -3, 2, 0.31),
        aft: makeWin('aft', -1, 1, 0.32),
        eve: makeWin('eve', 2, -1, 0.13),
      },
    });
  }

  // Sort entries newest first
  entries.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  return { entries, biometrics };
}
