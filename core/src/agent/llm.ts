/** The one thing the Claude agent needs from its host: a chat that can call tools. */
export interface LlmTool {
  name: string;
  description: string;
  inputSchema: { type: 'object'; properties: Record<string, unknown>; required?: string[] };
  /** Return text or plain data. Throw to tell the model what went wrong. */
  execute(input: Record<string, unknown>): Promise<unknown> | unknown;
}

export interface LlmClient {
  /** Shown next to the agent's name, such as "your Claude account". */
  readonly via: string;
  /** Runs until the model has finished, calling tools on the way. */
  run(prompt: string, tools: LlmTool[], signal: AbortSignal): Promise<string>;
}

export class LlmError extends Error {
  constructor(
    message: string,
    /** `unavailable`: no use trying again in this session. */
    readonly kind: 'unavailable' | 'busy' | 'failed',
  ) {
    super(message);
    this.name = 'LlmError';
  }
}
