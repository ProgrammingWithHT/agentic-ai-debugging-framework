import { createHash, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { TOOL_SPECS } from '@aadf/core/claude';
import Anthropic from '@anthropic-ai/sdk';
import express, { type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import { limit } from './limits';
import { observation, rating, turn } from './schema';
import type { StudyStore } from './store';

export interface Options {
  store: StudyStore;
  /** Null when no API key is set. The app then offers the repair engine only. */
  claude: Pick<Anthropic, 'messages'> | null;
  model: string;
  /** Needed to read or delete results. Null leaves them closed to everybody. */
  researcherKey: string | null;
  /** Folder with the built web app. */
  web?: string;
  dailyTurns?: number;
}

const SYSTEM =
  'You are the debugging agent of a research prototype. You only work on the Python debugging task in the first message. Refuse anything else in one sentence.';
const MOST_TOKENS = 16_000;

const same = (a: string, b: string): boolean => {
  const hash = (text: string) => createHash('sha256').update(text).digest();
  return timingSafeEqual(hash(a), hash(b));
};

export function createApp({ store, claude, model, researcherKey, web, dailyTurns = 2000 }: Options) {
  const app = express();
  app.disable('x-powered-by');
  // Hosts such as Render put one proxy in front, which reports the real address.
  app.set('trust proxy', 1);
  app.use((_request, response, next) => {
    response.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy':
        "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval' blob:; worker-src 'self' blob:; connect-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'",
    });
    next();
  });

  const api = express.Router();
  api.use(express.json({ limit: '1mb' }));

  api.get('/health', (_request, response) => {
    response.json({ ok: true, claude: !!claude, model });
  });

  // -- agent ------------------------------------------------------------------

  api.post('/agent/turn', limit(40, dailyTurns), async (request, response) => {
    if (!claude) {
      response.status(503).json({ error: 'This server has no API key for Claude. Choose the repair engine.' });
      return;
    }
    const body = turn.safeParse(request.body);
    if (!body.success) {
      response.status(400).json({ error: 'The request does not have the right form.' });
      return;
    }
    const stop = new AbortController();
    response.on('close', () => stop.abort());
    try {
      const answer = await claude.messages.create(
        {
          model,
          max_tokens: MOST_TOKENS,
          system: SYSTEM,
          messages: body.data.messages as Anthropic.MessageParam[],
          // The tools are fixed here. The browser decides only whether they are offered.
          ...(body.data.tools
            ? { tools: Object.values(TOOL_SPECS).map(({ name, description, inputSchema }) => ({ name, description, input_schema: inputSchema })) }
            : {}),
        },
        { signal: stop.signal },
      );
      if (answer.stop_reason === 'refusal') {
        response.status(422).json({ error: 'Claude declined this task.' });
        return;
      }
      response.json({ content: answer.content, stop: answer.stop_reason });
    } catch (error) {
      if (stop.signal.aborted) return;
      const status = error instanceof Anthropic.APIError ? error.status : undefined;
      console.error('Claude request failed:', status ?? '', error instanceof Error ? error.message : error);
      if (status === 429 || status === 529) response.status(429).json({ error: 'Claude is busy. Wait a moment and try again.' });
      else if (status === 401 || status === 403) response.status(503).json({ error: 'The API key of this server does not work. Choose the repair engine.' });
      else response.status(502).json({ error: 'Claude could not be reached. Try again.' });
    }
  });

  // -- study data ---------------------------------------------------------------

  const researcher: RequestHandler = (request, response, next) => {
    const given = request.get('authorization')?.replace(/^Bearer /, '') ?? '';
    if (researcherKey && same(given, researcherKey)) return next();
    response.status(401).json({
      error: researcherKey ? 'The researcher key is missing or wrong.' : 'Set RESEARCHER_KEY on the server to open the results.',
    });
  };

  const add =
    (table: 'observations' | 'ratings', schema: typeof observation | typeof rating): RequestHandler =>
    (request, response) => {
      const row = schema.safeParse(request.body);
      if (!row.success) {
        response.status(400).json({ error: `The server did not accept the results: ${row.error.issues[0]?.path.join('.')} is not valid.` });
        return;
      }
      const added = store.add(table, row.data as { id: string; participant: number });
      // Sending the same row twice is normal after a lost connection.
      response.status(added ? 201 : 200).json({ ok: true, added });
    };
  api.post('/observations', limit(60), add('observations', observation));
  api.post('/ratings', limit(60), add('ratings', rating));
  api.get('/dataset', limit(30), researcher, (_request, response) => {
    response.json({ observations: store.all('observations'), ratings: store.all('ratings') });
  });
  api.delete('/dataset', limit(30), researcher, (_request, response) => {
    store.clear();
    response.json({ ok: true });
  });
  api.use((_request, response) => {
    response.status(404).json({ error: 'There is nothing here.' });
  });
  app.use('/api', api);

  // -- web app ------------------------------------------------------------------

  if (web && existsSync(path.join(web, 'index.html'))) {
    app.use('/assets', express.static(path.join(web, 'assets'), { immutable: true, maxAge: '1y' }));
    app.use(express.static(web, { maxAge: '1h', setHeaders: (response, file) => file.endsWith('index.html') && response.set('Cache-Control', 'no-cache') }));
  }

  app.use((error: Error & { status?: number }, _request: Request, response: Response, _next: NextFunction) => {
    const status = error.status && error.status < 500 ? error.status : 500;
    if (status === 500) console.error(error);
    response.status(status).json({ error: status === 413 ? 'That is too much data for one request.' : 'The request could not be handled.' });
  });
  return app;
}
