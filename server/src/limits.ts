import type { RequestHandler } from 'express';

/** At most `most` requests per address and minute, and `daily` in all per day. Kept in memory. */
export function limit(most: number, daily = Infinity, clock = Date.now): RequestHandler {
  const recent = new Map<string, number[]>();
  let day = '';
  let today = 0;
  return (request, response, next) => {
    const now = clock();
    const date = new Date(now).toISOString().slice(0, 10);
    if (date !== day) [day, today] = [date, 0];
    const from = request.ip ?? 'unknown';
    const hits = (recent.get(from) ?? []).filter((at) => at > now - 60_000);
    if (hits.length >= most) {
      response.status(429).json({ error: 'Too many requests. Wait a minute and try again.' });
      return;
    }
    if (today >= daily) {
      response.status(429).json({ error: 'The daily limit of this server is used up. Try again tomorrow, or choose the repair engine.' });
      return;
    }
    today++;
    recent.set(from, [...hits, now]);
    if (recent.size > 5000) for (const [key, times] of recent) if (times.at(-1)! < now - 60_000) recent.delete(key);
    next();
  };
}
