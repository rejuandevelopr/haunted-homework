/**
 * The Claude side of pack generation. Handlers talk to the small `PackModel` interface, so tests use a fake
 * and never reach the network. The real model asks Claude to call one tool whose input is the pack.
 */
import type Anthropic from '@anthropic-ai/sdk';
import type { GenerateRequestParts } from '@hlk/kit';

/** Longest wait for one Claude call, in milliseconds. Two calls (first try and repair) fit in 60 seconds. */
export const MODEL_TIMEOUT_MS = 25_000;
/** Most tokens Claude may write for one pack. */
export const MODEL_MAX_TOKENS = 8000;

/** What Claude returned from one call: the tool call that holds the pack. */
export interface ModelTurn {
  /** Id of the tool call, needed to answer it in a repair request. */
  readonly toolUseId: string;
  /** The pack as written by the model. Not checked yet. */
  readonly input: unknown;
}

/** One request to the model. */
export interface ModelRequest {
  /** The prompt and tool definition from the kit. */
  readonly parts: GenerateRequestParts;
  /** Set for the repair call: the failed answer and what was wrong with it. */
  readonly previous?: { readonly turn: ModelTurn; readonly repairMessage: string };
}

/** Anything that can write a pack. */
export interface PackModel {
  /**
   * @param request The prompt, and the failed answer when repairing.
   * @throws ModelUnavailableError when the model cannot answer (timeout, rate limit, outage, no tool call).
   */
  generate(request: ModelRequest): Promise<ModelTurn>;
}

/** The model could not answer. The message is safe to log: it never holds the prompt or a key. */
export class ModelUnavailableError extends Error {}

/** The part of the Anthropic client this file uses. Tests pass a fake. */
export interface ClaudeClient {
  messages: {
    create(params: Anthropic.MessageCreateParamsNonStreaming): Promise<{
      readonly content: ReadonlyArray<{ readonly type: string; readonly id?: string; readonly name?: string; readonly input?: unknown }>;
      readonly stop_reason?: string | null;
    }>;
  };
}

/** Builds the message list: the request, and for a repair the failed tool call with an error result. */
export function buildMessages(request: ModelRequest): Anthropic.MessageParam[] {
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: request.parts.user }];
  const previous = request.previous;
  if (previous) {
    messages.push(
      {
        role: 'assistant',
        content: [{ type: 'tool_use', id: previous.turn.toolUseId, name: request.parts.toolName, input: previous.turn.input }],
      },
      {
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: previous.turn.toolUseId, is_error: true, content: previous.repairMessage }],
      },
    );
  }
  return messages;
}

/**
 * @param options The client, and the model id (`ANTHROPIC_MODEL`).
 * @returns A `PackModel` that forces Claude to answer through the pack tool.
 */
export function createClaudeModel(options: { readonly client: ClaudeClient; readonly model: string }): PackModel {
  return {
    async generate(request) {
      const { parts } = request;
      let response: Awaited<ReturnType<ClaudeClient['messages']['create']>>;
      try {
        response = await options.client.messages.create({
          model: options.model,
          max_tokens: MODEL_MAX_TOKENS,
          system: parts.system,
          messages: buildMessages(request),
          tools: [
            {
              name: parts.toolName,
              description: parts.toolDescription,
              input_schema: parts.inputSchema as Anthropic.Tool.InputSchema,
            },
          ],
          tool_choice: { type: 'tool', name: parts.toolName },
        });
      } catch (error) {
        // Log the kind of failure only. The error text can echo request details.
        const status = typeof error === 'object' && error !== null && 'status' in error ? String(error.status) : 'none';
        console.error(`Claude call failed (${error instanceof Error ? error.name : 'unknown'}, status ${status})`);
        throw new ModelUnavailableError('The model did not answer.');
      }
      const block = response.content.find((item) => item.type === 'tool_use' && item.name === parts.toolName);
      if (!block || typeof block.id !== 'string') throw new ModelUnavailableError('The model did not return a pack.');
      return { toolUseId: block.id, input: block.input };
    },
  };
}
