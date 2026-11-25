import { buildGenerateRequest, parseGenerateInput } from '@hlk/kit';
import { describe, expect, it, vi } from 'vitest';
import { MODEL_MAX_TOKENS, ModelUnavailableError, createClaudeModel, type ClaudeClient } from './claude';

const parsed = parseGenerateInput({
  topic: 'Rivers',
  gradeBand: '5-6',
  count: 8,
  source: { title: 'Book', url: 'https://example.org/book' },
});
if (!parsed.ok) throw new Error('bad test input');
const parts = buildGenerateRequest(parsed.input);

function clientReturning(content: unknown[]): { client: ClaudeClient; create: ReturnType<typeof vi.fn> } {
  const create = vi.fn(async () => ({ content, stop_reason: 'tool_use' }));
  return { client: { messages: { create } } as unknown as ClaudeClient, create };
}

describe('createClaudeModel', () => {
  it('sends a forced tool call with the kit prompt and returns the tool input', async () => {
    const { client, create } = clientReturning([{ type: 'tool_use', id: 'tu_1', name: parts.toolName, input: { title: 'x' } }]);
    const turn = await createClaudeModel({ client, model: 'claude-haiku-5-5' }).generate({ parts });
    expect(turn).toEqual({ toolUseId: 'tu_1', input: { title: 'x' } });
    const params = create.mock.calls[0]?.[0];
    expect(params).toMatchObject({
      model: 'claude-haiku-5-5',
      max_tokens: MODEL_MAX_TOKENS,
      system: parts.system,
      tool_choice: { type: 'tool', name: parts.toolName },
      messages: [{ role: 'user', content: parts.user }],
    });
    expect(params.tools[0]).toMatchObject({ name: parts.toolName, input_schema: parts.inputSchema });
  });

  it('answers the failed tool call with an error result when repairing', async () => {
    const { client, create } = clientReturning([{ type: 'tool_use', id: 'tu_2', name: parts.toolName, input: {} }]);
    await createClaudeModel({ client, model: 'm' }).generate({
      parts,
      previous: { turn: { toolUseId: 'tu_1', input: { bad: true } }, repairMessage: 'Fix it.' },
    });
    const { messages } = create.mock.calls[0]?.[0] as { messages: unknown[] };
    expect(messages).toEqual([
      { role: 'user', content: parts.user },
      { role: 'assistant', content: [{ type: 'tool_use', id: 'tu_1', name: parts.toolName, input: { bad: true } }] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu_1', is_error: true, content: 'Fix it.' }] },
    ]);
  });

  it('fails when the model returns no pack tool call', async () => {
    const text = clientReturning([{ type: 'text', text: 'Sure!' }]).client;
    await expect(createClaudeModel({ client: text, model: 'm' }).generate({ parts })).rejects.toBeInstanceOf(ModelUnavailableError);
    const wrongTool = clientReturning([{ type: 'tool_use', id: 't', name: 'other', input: {} }]).client;
    await expect(createClaudeModel({ client: wrongTool, model: 'm' }).generate({ parts })).rejects.toBeInstanceOf(ModelUnavailableError);
  });

  it('turns any client error into ModelUnavailableError and logs no request text', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failing = {
      messages: {
        create: async () => {
          throw Object.assign(new Error('secret prompt text and sk-ant-key'), { status: 429 });
        },
      },
    } as unknown as ClaudeClient;
    await expect(createClaudeModel({ client: failing, model: 'm' }).generate({ parts })).rejects.toThrow('The model did not answer.');
    const logged = JSON.stringify(spy.mock.calls);
    expect(logged).toContain('429');
    expect(logged).not.toContain('secret');
    expect(logged).not.toContain('sk-ant');
    spy.mockRestore();
  });
});
