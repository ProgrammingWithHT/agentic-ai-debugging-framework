import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import { createApp } from './app';
import { StudyStore } from './store';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { ANTHROPIC_API_KEY, CLAUDE_MODEL, RESEARCHER_KEY, DATABASE_FILE, DAILY_TURNS, PORT } = process.env;
const model = CLAUDE_MODEL || 'claude-opus-5-6';
const file = DATABASE_FILE || path.join(root, 'data', 'study.sqlite');

const store = new StudyStore(file);
const app = createApp({
  store,
  claude: ANTHROPIC_API_KEY ? new Anthropic({ apiKey: ANTHROPIC_API_KEY, timeout: 120_000, maxRetries: 2 }) : null,
  model,
  researcherKey: RESEARCHER_KEY || null,
  web: path.join(root, 'web', 'dist'),
  dailyTurns: Number(DAILY_TURNS) || undefined,
});

const server = app.listen(Number(PORT) || 8080, () => {
  const address = server.address();
  console.log(`Ready on port ${typeof address === 'object' ? address?.port : address}`);
  console.log(ANTHROPIC_API_KEY ? `Agent: ${model}` : 'Agent: repair engine only (set ANTHROPIC_API_KEY to use Claude)');
  console.log(`Study data: ${file}, ${store.count('observations')} observations${RESEARCHER_KEY ? '' : '. Set RESEARCHER_KEY to be able to read them'}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close(() => {
      store.close();
      process.exit(0);
    });
    server.closeAllConnections();
  });
}
