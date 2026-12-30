import { GoogleGenAI, ThinkingLevel } from '@google/genai';

export interface CoachRequestBody {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  contextSummary?: {
    rangeLabel?: string;
    totalLogged?: number;
    avgScore?: number | null;
    avgState?: string;
    streakDays?: number;
    burnoutScore?: number | null;
    burnoutZone?: string;
    avgSleepHours?: number | null;
    avgSleepQuality?: number | null;
    avgHrv?: number | null;
    avgRestingHr?: number | null;
    wearableDevice?: string | null;
    pausedSensors?: string[];
    topDriver?: string;
    recentEntries?: Array<{
      date: string;
      emotion: string;
      score: number;
      tags: string[];
      note: string;
      source: string;
    }>;
  };
}

export interface ApiResult {
  status: number;
  json: Record<string, unknown>;
}

const TTS_CACHE_MAX = 48;
const ttsCache = new Map<string, { audioBase64: string; mimeType: string }>();

function getGeminiClient(apiVersion?: string): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function fmtNum(val: unknown, digits = 1, fallback = 'N/A'): string {
  return typeof val === 'number' && Number.isFinite(val) ? val.toFixed(digits) : fallback;
}

function safeText(val: unknown, maxLen: number, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const cleaned = val.replace(/\s+/g, ' ').trim();
  return cleaned ? cleaned.slice(0, maxLen) : fallback;
}

function resolveUpstreamStatus(err: unknown, fallbackStatus = 500): number {
  if (!err || typeof err !== 'object') return fallbackStatus;
  const e = err as {
    status?: unknown;
    statusCode?: unknown;
    cause?: { status?: unknown; statusCode?: unknown };
  };
  const candidates = [e.status, e.statusCode, e.cause?.status, e.cause?.statusCode];
  for (const code of candidates) {
    if (typeof code === 'number' && Number.isInteger(code) && code >= 400 && code < 600) {
      return code;
    }
  }
  return fallbackStatus;
}

export async function handleCoachRequest(rawBody: unknown): Promise<ApiResult> {
  try {
    const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Partial<CoachRequestBody>;
    const sanitizedMessages = Array.isArray(body.messages)
      ? body.messages
          .filter(
            (m): m is { role: 'user' | 'assistant'; content: string } =>
              Boolean(m) &&
              (m.role === 'user' || m.role === 'assistant') &&
              typeof m.content === 'string' &&
              m.content.trim().length > 0
          )
          .slice(-20)
      : [];

    if (sanitizedMessages.length === 0) {
      return { status: 400, json: { error: 'A non-empty messages array is required.' } };
    }

    const ai = getGeminiClient();
    if (!ai) {
      return {
        status: 503,
        json: {
          error:
            'WELLBE+ Coach AI is temporarily unavailable because server AI credentials are not configured.',
        },
      };
    }

    const ctx = body.contextSummary;
    const rangeLabel = safeText(ctx?.rangeLabel, 64, 'Last 7 days');
    const avgState = safeText(ctx?.avgState, 64, 'Steady');
    const burnoutZone = safeText(ctx?.burnoutZone, 64, 'Balanced');
    const topDriver = safeText(ctx?.topDriver, 80, 'No tags yet');

    const recentList = (Array.isArray(ctx?.recentEntries) ? ctx.recentEntries : [])
      .slice(0, 8)
      .map((e) => {
        const scoreStr = fmtNum(e?.score, 1, '—');
        const tagsStr =
          Array.isArray(e?.tags) && e.tags.length > 0
            ? e.tags
                .slice(0, 8)
                .map((t) => safeText(t, 32, ''))
                .filter(Boolean)
                .join(', ') || 'No tags'
            : 'No tags';
        const cleanedNote = safeText(e?.note, 280, '');
        const noteStr = cleanedNote ? ` — "${cleanedNote}"` : '';
        return `- ${safeText(e?.date, 32, 'Unknown')}: ${safeText(e?.emotion, 48, 'Check-in')} (${scoreStr}/5.0) [${tagsStr}]${noteStr} (${safeText(e?.source, 24, 'manual')})`;
      })
      .join('\n');

    const avgScoreText =
      typeof ctx?.avgScore === 'number' && Number.isFinite(ctx.avgScore) && (ctx?.totalLogged ?? 0) > 0
        ? `${ctx.avgScore.toFixed(1)}/5.0 (${avgState})`
        : 'No check-ins logged in this window yet';

    const deviceLabel =
      ctx?.wearableDevice === null
        ? 'No wearable paired'
        : safeText(ctx?.wearableDevice, 48, 'Wearable');
    const pausedSensors = Array.isArray(ctx?.pausedSensors)
      ? ctx.pausedSensors.map((s: unknown) => safeText(s, 32, '')).filter(Boolean)
      : [];
    const sleepStr =
      typeof ctx?.avgSleepHours === 'number' && Number.isFinite(ctx.avgSleepHours)
        ? `${ctx.avgSleepHours.toFixed(1)}h (quality ${fmtNum(ctx?.avgSleepQuality, 0)}/100)`
        : pausedSensors.includes('Sleep')
          ? 'Paused in Devices Settings'
          : 'No synced sleep data';
    const hrStr =
      typeof ctx?.avgHrv === 'number' && Number.isFinite(ctx.avgHrv)
        ? `Est. HRV ${Math.round(ctx.avgHrv)} ms, Resting HR ${fmtNum(ctx?.avgRestingHr, 0)} bpm`
        : pausedSensors.includes('Heart Rate & HRV')
          ? 'Heart Rate & HRV paused in Devices Settings'
          : 'No synced HRV/HR data';

    const systemInstruction = `You are WELLBE+ Coach, a calm, evidence-informed emotional well-being and somatic regulation companion.
Your tone is warm, grounded, concise, adult-oriented, and non-clinical (you are a supportive wellness coach, not a diagnosing doctor).

USER'S LIVE TELEMETRY & LOGGED DATA (${rangeLabel}):
- Total check-ins logged: ${fmtNum(ctx?.totalLogged, 0, '0')}
- Active check-in streak: ${fmtNum(ctx?.streakDays, 0, '0')} days
- 7-Day Mood Average: ${avgScoreText}
- Burnout Resilience Index: ${fmtNum(ctx?.burnoutScore, 0, '—')}/100 (${burnoutZone})
- Wearable (${deviceLabel}) 7-day avg: Sleep ${sleepStr}, ${hrStr}
- Top Uplifting Driver: ${topDriver}

RECENT MOOD CHECK-INS:
${recentList || '- No recent entries logged yet.'}

GUIDELINES:
1. Ground every response in the user's actual logged emotions, tags, notes, and active wearable telemetry above. If a sensor is paused or no check-ins exist yet, acknowledge that honestly instead of guessing numbers.
2. When appropriate, recommend one of the user's built-in WELLBE+ somatic protocols by exact name: "4-7-8 Calm Breathing", "Sunlight & Stretch", "Mindful Grounding Scan", "Savoring Ritual", "Gratitude Capture", or "Voice Panic Anchor".
3. Keep responses scannable and calm (2–4 short paragraphs or a brief structured reflection with clear next steps, under 220 words). Avoid exclamation-mark hype, clichés, or emojis.
4. Clearly distinguish observed data ("Based on your last 7 days...") from supportive suggestions.`;

    const formattedContents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
    for (const m of sanitizedMessages) {
      const role: 'user' | 'model' = m.role === 'assistant' ? 'model' : 'user';
      const text = m.content.trim().slice(0, 4000);
      if (!text) continue;
      if (formattedContents.length === 0 && role === 'model') continue;
      const prev = formattedContents[formattedContents.length - 1];
      if (prev && prev.role === role) {
        prev.parts[0].text = `${prev.parts[0].text}\n\n${text}`.slice(0, 6000);
      } else {
        formattedContents.push({ role, parts: [{ text }] });
      }
    }

    if (formattedContents.length === 0) {
      return { status: 400, json: { error: 'At least one user message is required.' } };
    }

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: formattedContents,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const reply = response.text?.trim();
    if (!reply) {
      return { status: 502, json: { error: 'Received an empty response from the coach model.' } };
    }

    const avgCitation =
      typeof ctx?.avgScore === 'number' && Number.isFinite(ctx.avgScore) && (ctx?.totalLogged ?? 0) > 0
        ? `${ctx.avgScore.toFixed(1)}/5.0 avg`
        : 'No logs yet';

    const bioCitation =
      ctx?.wearableDevice === null
        ? 'No wearable paired'
        : pausedSensors.length > 0 && typeof ctx?.avgSleepHours !== 'number' && typeof ctx?.avgHrv !== 'number'
          ? `${deviceLabel} sensors paused`
          : `Sleep ${fmtNum(ctx?.avgSleepHours, 1, pausedSensors.includes('Sleep') ? 'Paused' : '—')}h · HRV ${fmtNum(ctx?.avgHrv, 0, pausedSensors.includes('Heart Rate & HRV') ? 'Paused' : '—')} ms`;

    return {
      status: 200,
      json: {
        reply,
        citations: [
          `${safeText(ctx?.rangeLabel, 64, '7-day window')} · ${avgCitation}`,
          bioCitation,
          `Burnout index ${fmtNum(ctx?.burnoutScore, 0, '—')}/100`,
        ],
      },
    };
  } catch (err: unknown) {
    console.error('WELLBE+ Coach error:', err);
    const status = resolveUpstreamStatus(err, 500);
    const error =
      status === 429
        ? 'WELLBE+ Coach is receiving too many requests right now. Please try again shortly.'
        : 'Unable to reach WELLBE+ Coach right now. Please try again.';
    return { status, json: { error } };
  }
}

export async function handleTtsRequest(rawBody: unknown): Promise<ApiResult> {
  try {
    const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as {
      text?: unknown;
      profile?: unknown;
    };
    const rawText = typeof body.text === 'string' ? body.text : '';
    const text = rawText.replace(/\s+/g, ' ').trim().slice(0, 1200);
    if (!text) {
      return { status: 400, json: { error: 'A non-empty text field is required.' } };
    }

    const profile = body.profile === 'sanctuary' ? 'sanctuary' : 'default';
    const cacheKey = `${profile}::${text}`;

    const cached = ttsCache.get(cacheKey);
    if (cached) {
      ttsCache.delete(cacheKey);
      ttsCache.set(cacheKey, cached);
      return { status: 200, json: cached };
    }

    const ai = getGeminiClient('v1beta');
    if (!ai) {
      return {
        status: 503,
        json: {
          error:
            'Voiceover synthesis AI service is temporarily unavailable because server credentials are not configured.',
        },
      };
    }

    const voiceStyle =
      profile === 'sanctuary'
        ? "Deeply calm, soft-spoken, gentle, and tender woman's voice; warm, hushed, reassuring mindfulness guide speaking slowly with unhurried pauses, soft breathy warmth, and zero sharpness or urgency"
        : "Calm, gentle, warm, soothing woman's voice speaking softly at a relaxed, reassuring pace";

    const voiceName = profile === 'sanctuary' ? 'Vindemiatrix' : 'Kore';

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text,
              speechMetadata: {
                style: voiceStyle,
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      },
    });

    const audioPart = response.candidates?.[0]?.content?.parts?.find((part) =>
      Boolean(part?.inlineData?.data)
    );
    const inlineData = audioPart?.inlineData;
    const audioBase64 = inlineData?.data;
    const mimeType = inlineData?.mimeType || 'audio/wav';

    if (!audioBase64) {
      return {
        status: 502,
        json: { error: 'No audio payload returned from speech synthesis model.' },
      };
    }

    const payload = { audioBase64, mimeType };
    if (ttsCache.size >= TTS_CACHE_MAX) {
      const oldestKey = ttsCache.keys().next().value;
      if (oldestKey !== undefined) ttsCache.delete(oldestKey);
    }
    ttsCache.set(cacheKey, payload);

    return { status: 200, json: payload };
  } catch (err: unknown) {
    console.error('WELLBE+ TTS error:', err);
    const status = resolveUpstreamStatus(err, 500);
    return { status, json: { error: 'Unable to generate voiceover audio right now.' } };
  }
}
