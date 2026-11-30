import { describe, it, expect, vi } from 'vitest';
import { createAgentRunnerService } from '../../src/services/agentRunner.js';
const call = (name = 'stock', args = {}) => ({ role: 'assistant', content: '', tool_calls: [{ function: { name, arguments: args } }] });
function setup() {
  const ollamaService = { chat: vi.fn() };
  const tools = { definitions: [{ type: 'function', function: { name: 'stock' } }], handlers: { stock: vi.fn().mockResolvedValue({ stock: 3 }) } };
  const run = (options = {}) => createAgentRunnerService({ ollamaService }).run({ model: 'test', systemPrompt: 'rules', query: 'stock', tools, ...options });
  return { ollamaService, tools, run };
}
describe('agent runner', () => {
  it('executes tools and includes results in the synthesis context', async () => {
    const { ollamaService, tools, run } = setup();
    ollamaService.chat.mockResolvedValueOnce(call('stock', '{"productName":"Game"}')).mockResolvedValueOnce({ content: '  Three units. ' });
    const onTool = vi.fn(); expect(await run({ history: [{ role: 'user', content: 'hello' }], onTool })).toEqual({ reply: 'Three units.', toolsUsed: ['stock'] });
    expect(tools.handlers.stock).toHaveBeenCalledWith({ productName: 'Game' }, { signal: undefined });
    expect(ollamaService.chat.mock.lastCall[0].messages.at(-1)).toEqual({ role: 'tool', tool_name: 'stock', content: '{"stock":3}' });
    expect(onTool).toHaveBeenCalledWith({ name: 'stock', result: { stock: 3 } });
    expect(ollamaService.chat.mock.calls.map(([options]) => options.temperature)).toEqual([0, 0.25]);
    expect(ollamaService.chat.mock.lastCall[0].tools).toBeUndefined();
  });
  it('short-circuits before a second model call', async () => {
    const { ollamaService, run } = setup(); ollamaService.chat.mockResolvedValue(call());
    const shortCircuit = vi.fn(() => 'Not found.'); expect(await run({ shortCircuit })).toEqual({ reply: 'Not found.', toolsUsed: ['stock'], shortCircuited: true });
    expect(shortCircuit).toHaveBeenCalledWith([{ name: 'stock', result: { stock: 3 } }]); expect(ollamaService.chat).toHaveBeenCalledTimes(1);
  });
  it('continues for an empty or non-string short-circuit result', async () => {
    for (const result of ['', null, 3]) {
      const { ollamaService, run } = setup(); ollamaService.chat.mockResolvedValueOnce(call()).mockResolvedValueOnce({ content: 'Grounded' });
      expect((await run({ shortCircuit: () => result })).reply).toBe('Grounded');
    }
  });
  it('rejects unregistered tools including prototype properties', async () => {
    for (const name of ['bad', '__proto__', 'constructor']) {
      const { ollamaService, tools, run } = setup(); ollamaService.chat.mockResolvedValue(call(name));
      expect((await run()).reply).toContain('unsupported'); expect(tools.handlers.stock).not.toHaveBeenCalled();
    }
  });
  it('rejects malformed arguments and excessive calls without tool execution', async () => {
    for (const args of ['{bad', 'null', '[]', null, 3]) {
      const { ollamaService, tools, run } = setup(); ollamaService.chat.mockResolvedValue(call('stock', args));
      expect((await run()).reply).toContain('invalid tool arguments'); expect(tools.handlers.stock).not.toHaveBeenCalled();
    }
    const { ollamaService, run } = setup(); ollamaService.chat.mockResolvedValue({ tool_calls: Array.from({ length: 11 }, () => call().tool_calls[0]) });
    expect((await run()).reply).toContain('Too many');
  });
  it('does not expose tool-free hallucinations', async () => {
    for (const response of [{ content: 'Stock is 999' }, { tool_calls: [] }]) {
      const { ollamaService, run } = setup(); ollamaService.chat.mockResolvedValue(response);
      expect(await run()).toMatchObject({ reply: expect.stringContaining('could not verify'), toolsUsed: [] });
    }
  });
  it('caps tool rounds, disables tools on final pass, and handles empty synthesis', async () => {
    const { ollamaService, tools, run } = setup(); ollamaService.chat.mockResolvedValue(call());
    expect((await run()).reply).toContain('tool limit'); expect(tools.handlers.stock).toHaveBeenCalledTimes(2);
    expect(ollamaService.chat.mock.lastCall[0].tools).toBeUndefined();
    for (const response of [{ content: '' }, {}]) {
      ollamaService.chat.mockReset().mockResolvedValueOnce(call()).mockResolvedValueOnce(response);
      expect((await run()).reply).toContain('no answer');
    }
  });
  it('propagates tool failure', async () => {
    const { ollamaService, tools, run } = setup(); ollamaService.chat.mockResolvedValue(call()); tools.handlers.stock.mockRejectedValue(new Error('database offline'));
    await expect(run()).rejects.toThrow('database offline');
  });
  it('uses a supplied domain-safe reply without exposing tool-free model content', async () => {
    const { ollamaService, run } = setup(); ollamaService.chat.mockResolvedValue({ content: 'Invented facts' });
    expect((await run({ noToolReply: 'Inventory questions only.' })).reply).toBe('Inventory questions only.');
  });
  it('supplements missing required calls and avoids duplicate calls', async () => {
    const { ollamaService, tools, run } = setup();
    ollamaService.chat.mockResolvedValueOnce(call()).mockResolvedValueOnce({ content: 'ok' });
    await run({ requiredToolCalls: [call().tool_calls[0], { function: { name: 'stock', arguments: { status: 'low_stock' } } }] });
    expect(tools.handlers.stock).toHaveBeenCalledTimes(2);
    ollamaService.chat.mockReset().mockResolvedValueOnce({ content: 'unverified' }).mockResolvedValueOnce({ content: 'ok' });
    expect((await run({ requiredToolCalls: [call().tool_calls[0]] })).toolsUsed).toEqual(['stock']);
    ollamaService.chat.mockReset().mockResolvedValue({ tool_calls: [null] });
    expect((await run({ requiredToolCalls: [call().tool_calls[0]] })).reply).toContain('unsupported');
  });
  it('runs tool-free conversations at reply temperature without executing fabricated calls', async () => {
    const { ollamaService, tools, run } = setup();
    ollamaService.chat.mockResolvedValue({ content: 'Hello! How can I help with inventory?' });
    expect(await run({ allowedTools: [], replyTemperature: 0.3, requiredToolCalls: [call().tool_calls[0]] })).toEqual({ reply: 'Hello! How can I help with inventory?', toolsUsed: [] });
    expect(ollamaService.chat.mock.lastCall[0]).toMatchObject({ temperature: 0.3 }); expect(ollamaService.chat.mock.lastCall[0].tools).toBeUndefined();
    for (const response of [call(), { content: '' }, {}, { content: '{"tool":"stock"}' }, { content: '```json\n{}\n```' }]) {
      ollamaService.chat.mockResolvedValue(response); expect((await run({ allowedTools: [] })).reply).toContain('What would you like to check?');
    }
    expect(tools.handlers.stock).not.toHaveBeenCalled();
  });
  it('honors nonempty allow-lists independently of registered handlers', async () => {
    const { ollamaService, tools, run } = setup(); ollamaService.chat.mockResolvedValue(call());
    expect((await run({ allowedTools: ['other'] })).reply).toContain('unsupported'); expect(tools.handlers.stock).not.toHaveBeenCalled();
    ollamaService.chat.mockReset().mockResolvedValueOnce(call()).mockResolvedValueOnce({ content: 'Grounded' });
    expect((await run({ allowedTools: ['stock'], toolTemperature: 0.05, replyTemperature: 0.4 })).reply).toBe('Grounded');
    expect(ollamaService.chat.mock.calls.map(([options]) => options.temperature)).toEqual([0.05, 0.4]);
  });
  it('reselects additional tools at tool temperature and never executes reply-pass arguments', async () => {
    const { ollamaService, tools, run } = setup();
    ollamaService.chat.mockResolvedValueOnce(call('stock', { id: 1 })).mockResolvedValueOnce(call('stock', { id: 999 }))
      .mockResolvedValueOnce(call('stock', { id: 2 })).mockResolvedValueOnce({ content: 'Done' });
    expect((await run()).reply).toBe('Done');
    expect(tools.handlers.stock.mock.calls.map(([args]) => args.id)).toEqual([1, 2]);
    expect(ollamaService.chat.mock.calls.map(([options]) => options.temperature)).toEqual([0, 0.25, 0, 0.25]);
    ollamaService.chat.mockReset().mockResolvedValueOnce(call()).mockResolvedValueOnce(call('bad'));
    expect((await run()).reply).toContain('unsupported');
    ollamaService.chat.mockReset().mockResolvedValueOnce(call()).mockResolvedValueOnce(call()).mockResolvedValueOnce({ content: 'Already enough data.' });
    expect((await run()).reply).toBe('Already enough data.');
  });
});
