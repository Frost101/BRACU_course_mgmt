import { getEnv } from '@/lib/env';
import { runDailyJob, verifyBearer } from '@/server/services/daily-job';

// No session here: Vercel Cron calls this with `Authorization: Bearer <CRON_SECRET>`.
export const maxDuration = 60;

export async function GET(request: Request): Promise<Response> {
  const secret = getEnv().cronSecret;
  if (secret !== null && !verifyBearer(request.headers.get('authorization'), secret)) {
    return new Response('Unauthorized', { status: 401 });
  }
  try {
    const result = await runDailyJob();
    return Response.json({ ok: true, ...result }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('Daily job failed', error);
    return Response.json({ ok: false }, { status: 500, headers: { 'Cache-Control': 'private, no-store' } });
  }
}
