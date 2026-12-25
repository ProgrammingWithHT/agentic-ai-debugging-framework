/** Claude for the agent: through the page's host on claude.ai, or through this project's own server. */
import { LlmError, type LlmClient, type LlmTool } from '@aadf/core';
import { onClaudePage, use, type Sample } from './claudePage';

const MOST_TURNS = 14;

class PageClaude implements LlmClient {
  readonly via = 'your Claude account';
  constructor(private readonly sample: Sample) {}

  async run(prompt: string, tools: LlmTool[], signal: AbortSignal): Promise<string> {
    try {
      const { text } = await this.sample(prompt, {
        signal,
        ...(tools.length
          ? { tools: tools.map(({ name, description, inputSchema, execute }) => ({ name, description, inputSchema, execute: (input) => execute(input) })) }
          : { cache: false }),
      });
      return text;
    } catch (error) {
      const { code = '', message = '' } = (error ?? {}) as { code?: string; message?: string };
      if (code === 'empty_completion') return '';
      if (['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed', 'tools_unavailable'].includes(code)) {
        throw new LlmError('This page may not use Claude here. Choose the repair engine instead.', 'unavailable');
      }
      if (code === 'rate_limited') throw new LlmError('Your Claude limit is used up for now. Try again later, or choose the repair engine.', 'busy');
      if (code === 'session_expired') throw new LlmError('Sign in to Claude again, then retry.', 'busy');
      throw new LlmError(message || 'Claude did not answer. Try again.', 'failed');
    }
  }
}

/** The part of the Messages API that travels between this page and the server. */
interface Block {
  type: string;
  text?: string;
  id?: string;
  name?: string;
  input?: Record<string, unknown>;
}

class ServerClaude implements LlmClient {
  constructor(readonly via: string) {}

  async run(prompt: string, tools: LlmTool[], signal: AbortSignal): Promise<string> {
    const messages: { role: 'user' | 'assistant'; content: unknown }[] = [{ role: 'user', content: prompt }];
    for (let turn = 0; turn < MOST_TURNS; turn++) {
      const response = await fetch('api/agent/turn', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages, tools: tools.length > 0 }),
        signal,
      });
      const body = (await response.json().catch(() => ({}))) as { content?: Block[]; stop?: string; error?: string };
      if (!response.ok || !body.content) {
        const kind = response.status === 429 ? 'busy' : response.status === 503 ? 'unavailable' : 'failed';
        throw new LlmError(body.error ?? 'The server did not answer. Try again.', kind);
      }
      const { content } = body;
      const calls = content.filter((block) => block.type === 'tool_use');
      if (body.stop !== 'tool_use' || !calls.length) return content.map((block) => block.text ?? '').join('');

      // The answer goes back unchanged, together with the result of every tool call.
      messages.push({ role: 'assistant', content });
      const results = await Promise.all(
        calls.map(async (call) => {
          const tool = tools.find(({ name }) => name === call.name);
          try {
            if (!tool) throw new Error(`There is no tool called ${call.name}`);
            const result = await tool.execute(call.input ?? {});
            return { type: 'tool_result', tool_use_id: call.id, content: typeof result === 'string' ? result : JSON.stringify(result) };
          } catch (error) {
            return { type: 'tool_result', tool_use_id: call.id, is_error: true, content: error instanceof Error ? error.message : String(error) };
          }
        }),
      );
      signal.throwIfAborted();
      messages.push({ role: 'user', content: results });
    }
    return '';
  }
}

export interface ServerInfo {
  claude: boolean;
  model: string;
}

/** Asks this project's server what it can do. Null when the app is hosted without one. */
export async function findServer(): Promise<ServerInfo | null> {
  if (onClaudePage() || import.meta.env.VITE_HOST === 'static') return null;
  try {
    const response = await fetch('api/health', { signal: AbortSignal.timeout(4000) });
    const type = response.headers.get('content-type') ?? '';
    return response.ok && type.includes('json') ? ((await response.json()) as ServerInfo) : null;
  } catch {
    return null;
  }
}

export async function findClaude(server: ServerInfo | null): Promise<LlmClient | null> {
  if (server?.claude) return new ServerClaude(server.model);
  const sample = await use('sample');
  return sample ? new PageClaude(sample) : null;
}
