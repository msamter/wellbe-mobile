import { handleCoachRequest } from '../server/aiHandlers.ts';

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

const MAX_BODY_BYTES = 1024 * 1024;

export async function POST(request: Request): Promise<Response> {
  try {
    const rawText = await request.text();
    if (new TextEncoder().encode(rawText).byteLength > MAX_BODY_BYTES) {
      return new Response(JSON.stringify({ error: 'Request payload too large.' }), {
        status: 413,
        headers: JSON_HEADERS,
      });
    }
    let body: unknown;
    try {
      body = rawText ? JSON.parse(rawText) : {};
    } catch {
      return new Response(JSON.stringify({ error: 'Invalid JSON request payload.' }), {
        status: 400,
        headers: JSON_HEADERS,
      });
    }

    const result = await handleCoachRequest(body);
    return new Response(JSON.stringify(result.json), {
      status: result.status,
      headers: JSON_HEADERS,
    });
  } catch {
    return new Response(
      JSON.stringify({ error: 'Unable to process Coach request right now.' }),
      { status: 500, headers: JSON_HEADERS }
    );
  }
}
