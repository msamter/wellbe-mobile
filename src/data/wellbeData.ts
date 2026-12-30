import {
  AppSettings,
  ContextTag,
  DayWindow,
  EmotionDef,
  MoodBucket,
  NudgeWindow,
  ResetProtocol,
  ScheduledRoutine,
} from '../types/wellbe';

export const CONTEXT_TAGS: ContextTag[] = [
  'Rest',
  'Work',
  'Social',
  'Movement',
  'Focus',
  'Sleep',
];

export const MOOD_BUCKETS: Array<{
  id: MoodBucket;
  label: string;
  shortLabel: string;
  quadrant: EmotionDef['quadrant'];
}> = [
  { id: 'happy', label: 'Happy / Joyful', shortLabel: 'Joyful', quadrant: 'yellow' },
  { id: 'calm', label: 'Calm / Content', shortLabel: 'Calm', quadrant: 'green' },
  { id: 'steady', label: 'Steady / Neutral', shortLabel: 'Steady', quadrant: 'balanced' },
  { id: 'low', label: 'Low / Drained', shortLabel: 'Low', quadrant: 'blue' },
  { id: 'upset', label: 'Upset / Stressed', shortLabel: 'Stressed', quadrant: 'red' },
];

export const DAY_WINDOWS: Array<{
  id: DayWindow;
  shortLabel: string;
  fullLabel: string;
  rangeLabel: string;
}> = [
  { id: 'morn', shortLabel: 'Morn', fullLabel: 'Morning', rangeLabel: '6:00 AM to 11:59 AM' },
  { id: 'mid', shortLabel: 'Mid', fullLabel: 'Midday', rangeLabel: '12:00 PM to 3:59 PM' },
  { id: 'aft', shortLabel: 'Aft', fullLabel: 'Afternoon', rangeLabel: '4:00 PM to 7:59 PM' },
  { id: 'eve', shortLabel: 'Eve', fullLabel: 'Evening', rangeLabel: '8:00 PM to 5:59 AM' },
];

/**
 * 16-Emotion Circumplex Matrix (4x4)
 * Order preserved for quadrant grouping:
 * Yellow (High-Energy Pleasant), Green (Low-Energy Pleasant),
 * Blue (Low-Energy Unpleasant), Red (High-Energy Unpleasant)
 */
export const EMOTIONS_16: EmotionDef[] = [
  // Yellow Quadrant — High-Energy Pleasant
  {
    id: 'ecstatic',
    label: 'Ecstatic',
    quadrant: 'yellow',
    quadrantLabel: 'Yellow',
    bucket: 'happy',
    score: 5.0,
    energy: 'high',
    pleasantness: 'pleasant',
    suggestedProtocolId: 'savoring',
    definition: 'Bursting with vivid excitement, delight, and unmistakable joy.',
    plainDefinition: 'Feeling super happy and full of bright energy.',
    physicalCues: ['Bright chest warmth', 'Bouncy energy', 'Wide smile'],
  },
  {
    id: 'joyful',
    label: 'Joyful',
    quadrant: 'yellow',
    quadrantLabel: 'Yellow',
    bucket: 'happy',
    score: 4.7,
    energy: 'high',
    pleasantness: 'pleasant',
    suggestedProtocolId: 'gratitude',
    definition: 'Bright, uplifted happiness that feels open and easy to share.',
    plainDefinition: 'Feeling genuinely happy, warm, and light inside.',
    physicalCues: ['Warm chest', 'Easy smile', 'Loose shoulders'],
  },
  {
    id: 'energized',
    label: 'Energized',
    quadrant: 'yellow',
    quadrantLabel: 'Yellow',
    bucket: 'happy',
    score: 4.4,
    energy: 'high',
    pleasantness: 'pleasant',
    suggestedProtocolId: 'savoring',
    definition: 'Charged with lively momentum and ready to move or create.',
    plainDefinition: 'Feeling awake, charged up, and ready to get things done.',
    physicalCues: ['Quick pulse', 'Alert posture', 'Restless hands'],
  },
  {
    id: 'inspired',
    label: 'Inspired',
    quadrant: 'yellow',
    quadrantLabel: 'Yellow',
    bucket: 'happy',
    score: 4.5,
    energy: 'high',
    pleasantness: 'pleasant',
    suggestedProtocolId: 'gratitude',
    definition: 'Sparked with fresh curiosity and excited to explore new ideas.',
    plainDefinition: 'Feeling excited by a new idea and eager to try it.',
    physicalCues: ['Sparked focus', 'Lifted chest', 'Forward lean'],
  },

  // Green Quadrant — Low-Energy Pleasant
  {
    id: 'grateful',
    label: 'Grateful',
    quadrant: 'green',
    quadrantLabel: 'Green',
    bucket: 'calm',
    score: 4.3,
    energy: 'low',
    pleasantness: 'pleasant',
    suggestedProtocolId: 'gratitude',
    definition: 'Warm appreciation for someone, something, or a quiet good moment.',
    plainDefinition: 'Feeling thankful and noticing what is going well.',
    physicalCues: ['Warm chest', 'Soft eyes', 'Easy exhale'],
  },
  {
    id: 'calm',
    label: 'Calm',
    quadrant: 'green',
    quadrantLabel: 'Green',
    bucket: 'calm',
    score: 4.1,
    energy: 'low',
    pleasantness: 'pleasant',
    suggestedProtocolId: 'savoring',
    definition: 'Peaceful and unhurried, with your mind and body at ease.',
    plainDefinition: 'Feeling quiet, safe, and relaxed with no rush.',
    physicalCues: ['Unclenched jaw', 'Steady breath', 'Heavy shoulders'],
  },
  {
    id: 'content',
    label: 'Content',
    quadrant: 'green',
    quadrantLabel: 'Green',
    bucket: 'calm',
    score: 3.9,
    energy: 'low',
    pleasantness: 'pleasant',
    suggestedProtocolId: 'grounding',
    definition: 'Quietly satisfied with things just as they are right now.',
    plainDefinition: 'Feeling good enough right where you are today.',
    physicalCues: ['Settled stomach', 'Relaxed brow', 'Unrushed breath'],
  },
  {
    id: 'rested',
    label: 'Rested',
    quadrant: 'green',
    quadrantLabel: 'Green',
    bucket: 'calm',
    score: 3.6,
    energy: 'low',
    pleasantness: 'pleasant',
    suggestedProtocolId: 'grounding',
    definition: 'Refreshed and restored after sleep, pause, or gentle recovery.',
    plainDefinition: 'Feeling recharged and clear-headed after resting.',
    physicalCues: ['Clear head', 'Loose limbs', 'Even heartbeat'],
  },

  // Blue Quadrant — Low-Energy Unpleasant
  {
    id: 'tired',
    label: 'Tired',
    quadrant: 'blue',
    quadrantLabel: 'Blue',
    bucket: 'low',
    score: 2.5,
    energy: 'low',
    pleasantness: 'unpleasant',
    suggestedProtocolId: 'stretch',
    definition: 'Low on physical or mental fuel and ready to slow down.',
    plainDefinition: 'Running low on energy and needing a break or sleep.',
    physicalCues: ['Heavy eyelids', 'Slowed limbs', 'Frequent yawning'],
  },
  {
    id: 'drained',
    label: 'Drained',
    quadrant: 'blue',
    quadrantLabel: 'Blue',
    bucket: 'low',
    score: 2.1,
    energy: 'low',
    pleasantness: 'unpleasant',
    suggestedProtocolId: 'stretch',
    definition: 'Running on empty after sustained effort, strain, or emotional load.',
    plainDefinition: 'Feeling totally worn out with very little left to give.',
    physicalCues: ['Empty energy', 'Slumped posture', 'Foggy focus'],
  },
  {
    id: 'sad',
    label: 'Sad',
    quadrant: 'blue',
    quadrantLabel: 'Blue',
    bucket: 'low',
    score: 1.9,
    energy: 'low',
    pleasantness: 'unpleasant',
    suggestedProtocolId: 'grounding',
    definition: 'A heavy ache from loss, disappointment, or feeling let down.',
    plainDefinition: 'Feeling down, hurt, or heavy-hearted right now.',
    physicalCues: ['Heavy chest', 'Throat tightness', 'Slowed pace'],
  },
  {
    id: 'lonely',
    label: 'Lonely',
    quadrant: 'blue',
    quadrantLabel: 'Blue',
    bucket: 'low',
    score: 1.8,
    energy: 'low',
    pleasantness: 'unpleasant',
    suggestedProtocolId: 'grounding',
    definition: 'Longing for closer connection, understanding, or company.',
    plainDefinition: 'Feeling disconnected and wishing someone were closer.',
    physicalCues: ['Hollow chest', 'Quiet restlessness', 'Slumped shoulders'],
  },

  // Red Quadrant — High-Energy Unpleasant
  {
    id: 'anxious',
    label: 'Anxious',
    quadrant: 'red',
    quadrantLabel: 'Red',
    bucket: 'upset',
    score: 2.0,
    energy: 'high',
    pleasantness: 'unpleasant',
    suggestedProtocolId: 'breathing',
    definition: 'On edge and braced for what might go wrong next.',
    plainDefinition: 'Feeling worried, jittery, and hard to settle down.',
    physicalCues: ['Fluttering stomach', 'Racing heart', 'Tense jaw'],
  },
  {
    id: 'stressed',
    label: 'Stressed',
    quadrant: 'red',
    quadrantLabel: 'Red',
    bucket: 'upset',
    score: 1.8,
    energy: 'high',
    pleasantness: 'unpleasant',
    suggestedProtocolId: 'breathing',
    definition: 'Stretched thin under pressure, deadlines, or competing demands.',
    plainDefinition: 'Feeling wound up because too much is pulling on you.',
    physicalCues: ['Raised shoulders', 'Tight neck', 'Short breaths'],
  },
  {
    id: 'frustrated',
    label: 'Frustrated',
    quadrant: 'red',
    quadrantLabel: 'Red',
    bucket: 'upset',
    score: 2.1,
    energy: 'high',
    pleasantness: 'unpleasant',
    suggestedProtocolId: 'breathing',
    definition: 'Blocked or irritated when things are not moving as expected.',
    plainDefinition: 'Feeling stuck and annoyed that something is not working.',
    physicalCues: ['Clenched jaw', 'Hot face', 'Tight hands'],
  },
  {
    id: 'overwhelmed',
    label: 'Overwhelmed',
    quadrant: 'red',
    quadrantLabel: 'Red',
    bucket: 'upset',
    score: 1.5,
    energy: 'high',
    pleasantness: 'unpleasant',
    suggestedProtocolId: 'breathing',
    definition: 'Flooded by more demands or feelings than you can hold at once.',
    plainDefinition: 'Feeling like everything is coming at you all at once.',
    physicalCues: ['Tight chest', 'Scattered focus', 'Shallow breath'],
  },
];

export const STEADY_EMOTION: EmotionDef = {
  id: 'steady',
  label: 'Steady',
  quadrant: 'balanced',
  quadrantLabel: 'Balanced',
  bucket: 'steady',
  score: 3.4,
  energy: 'neutral',
  pleasantness: 'neutral',
  suggestedProtocolId: 'grounding',
  definition: 'Even-keeled and grounded, moving through the moment without big swings.',
  plainDefinition: 'Feeling balanced and okay, not too high or too low.',
  physicalCues: ['Even breath', 'Neutral posture', 'Grounded feet'],
};

export const ALL_EMOTIONS_MAP: Record<string, EmotionDef> = [
  ...EMOTIONS_16,
  STEADY_EMOTION,
].reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<string, EmotionDef>
);

export const RESET_PROTOCOLS: ResetProtocol[] = [
  {
    id: 'breathing',
    title: '4-7-8 Calm Breathing',
    shortTitle: '4-7-8 Calm Breathing',
    durationMin: 2,
    durationLabel: '2 min',
    targetState: 'For Upset',
    summary:
      'Extended exhalation cadence (4s inhale, 7s hold, 8s exhale) activates vagal tone and lowers acute sympathetic arousal.',
    scienceNote:
      'Longer exhales stimulate the parasympathetic vagus nerve, measurably slowing heart rate within 4 respiratory cycles.',
    type: 'breathing',
    ctaLabel: 'Start 4-7-8 Breathing',
    steps: [
      'Sit upright with shoulders dropped away from your ears.',
      'Inhale quietly through your nose for 4 seconds.',
      'Hold your breath gently for 7 seconds without tension.',
      'Exhale steadily through pursed lips for 8 seconds.',
    ],
  },
  {
    id: 'stretch',
    title: 'Sunlight & Stretch',
    shortTitle: 'Sunlight & Stretch',
    durationMin: 5,
    durationLabel: '5 min',
    targetState: 'For Low Energy',
    summary:
      'Step near natural light while cycling through gentle thoracic openers and shoulder releases to counter sluggishness.',
    scienceNote:
      'Natural daylight exposure paired with mild proprioceptive movement boosts alertness without elevating cortisol.',
    type: 'stretch',
    ctaLabel: 'Start Sunlight & Stretch',
    steps: [
      'Face a window or step outside toward ambient daylight.',
      'Roll your shoulders slowly backward 6 times with full inhales.',
      'Interlace fingers overhead and lengthen through both side ribs.',
      'Gently rotate neck ear-to-shoulder, holding 15 seconds per side.',
      'Finish with 30 seconds of relaxed standing and natural breathing.',
    ],
  },
  {
    id: 'grounding',
    title: 'Mindful Grounding Scan',
    shortTitle: 'Mindful Grounding Scan',
    durationMin: 3,
    durationLabel: '3 min',
    targetState: 'For Steady',
    summary:
      'Structured 5-4-3-2-1 sensory orientation anchored to sight, touch, sound, scent, and physical steadiness.',
    scienceNote:
      'Shifting attention to external sensory data interrupts rumination loops and stabilizes prefrontal focus.',
    type: 'grounding',
    ctaLabel: 'Start Grounding Scan',
    steps: [
      '5 things you can see right now: note shapes, light, and edges.',
      '4 textures you can physically feel against skin or feet.',
      '3 distinct ambient sounds in the near or far background.',
      '2 subtle scents or qualities of the air around you.',
      '1 deliberate full exhale, noticing the weight of your body supported.',
    ],
  },
  {
    id: 'savoring',
    title: 'Savoring Ritual',
    shortTitle: 'Savoring Ritual',
    durationMin: 2,
    durationLabel: '2 min',
    targetState: 'For Calm',
    summary:
      'Deliberately linger on one restorative micro-moment from today to consolidate positive emotional memory.',
    scienceNote:
      'Holding a pleasant experience in awareness for 20+ seconds strengthens neural pathways for emotional resilience.',
    type: 'savoring',
    ctaLabel: 'Start Savoring Ritual',
    steps: [
      'Recall one quiet or rewarding moment from the last 12 hours.',
      'Notice where that warmth or relief registers in your chest or shoulders.',
      'Breathe naturally and let the feeling stay present for 30 unhurried seconds.',
      'Name one small detail you want to remember about this moment.',
    ],
  },
  {
    id: 'gratitude',
    title: 'Gratitude Capture',
    shortTitle: 'Gratitude Capture',
    durationMin: 2,
    durationLabel: '1–2 min',
    targetState: 'For Happy',
    summary:
      'Record one specific person, anchor, or small win in a single sentence, saved directly into your local Mood Log.',
    scienceNote:
      'Specific, concrete gratitude notes correlate with improved evening sleep onset and sustained baseline mood.',
    type: 'gratitude',
    ctaLabel: 'Open Gratitude Capture',
    steps: [
      'Identify one concrete thing that supported you today.',
      'Write why it mattered in 1–2 honest sentences.',
      'Save it directly to your local WELLBE+ Mood Log.',
    ],
  },
  {
    id: 'panic',
    title: 'Voice Panic Anchor',
    shortTitle: 'Voice Panic Anchor',
    durationMin: 2,
    durationLabel: '2 min',
    targetState: 'For High-Energy Unpleasant',
    summary:
      'Slow 4-4-6 voice-paced breathing and steady visual orientation to settle racing heart rate, anxiety spikes, or acute overwhelm.',
    scienceNote:
      'Coordinated vocal pacing and extended 6-second exhales engage the vagal brake to down-regulate acute sympathetic arousal.',
    type: 'panic',
    ctaLabel: 'Start Voice Panic Anchor',
    steps: [
      'Plant both feet flat on the floor and unclench your jaw.',
      'Inhale smoothly through your nose for 4 seconds.',
      'Hold gently for 4 seconds without straining.',
      'Exhale slowly for 6 seconds while letting your shoulders drop.',
    ],
  },
];

export const INITIAL_ROUTINES: ScheduledRoutine[] = [
  {
    id: 'routine-midday',
    name: 'Midday Decompression',
    time: '14:00',
    timeLabel: '2:00 PM',
    weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    weekdayLabel: 'Mon–Fri',
    enabled: true,
    steps: [
      { protocolId: 'breathing', durationMin: 2 },
      { protocolId: 'stretch', durationMin: 3 },
    ],
  },
  {
    id: 'routine-evening',
    name: 'Evening Wind-Down',
    time: '20:30',
    timeLabel: '8:30 PM',
    weekdays: ['Mon', 'Wed', 'Fri', 'Sun'],
    weekdayLabel: 'Mon, Wed, Fri, Sun',
    enabled: true,
    steps: [
      { protocolId: 'grounding', durationMin: 3 },
      { protocolId: 'savoring', durationMin: 2 },
    ],
  },
];

export const INITIAL_NUDGES: NudgeWindow[] = [
  {
    id: 'nudge-morning',
    time: '09:00',
    timeLabel: '9:00 AM',
    title: 'Morning Energy Dip',
    historicalBasis: 'Based on 2.8/5.0 avg across 4 morning logs',
    avgScore: 2.8,
    enabled: true,
  },
  {
    id: 'nudge-afternoon',
    time: '15:30',
    timeLabel: '3:30 PM',
    title: 'Late-Afternoon Slump',
    historicalBasis: 'Based on 2.9/5.0 avg across 5 afternoon logs',
    avgScore: 2.9,
    enabled: true,
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  highContrast: false,
  reduceMotion: false,
  reduceTransparency: false,
  calmMode: false,
  readingComfort: false,
  focusMode: false,
  patternAssist: false,
  plainLanguage: false,
  dndEnabled: false,
  watchConnected: true,
  watchLastSync: new Date().toISOString(),
  breathingStreak: 4,
};

export function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDayWindowFromHour(hour: number): DayWindow {
  const normalized = Number.isFinite(hour) ? ((Math.floor(hour) % 24) + 24) % 24 : 12;
  if (normalized < 6) return 'eve';
  if (normalized < 12) return 'morn';
  if (normalized < 16) return 'mid';
  if (normalized < 20) return 'aft';
  return 'eve';
}
