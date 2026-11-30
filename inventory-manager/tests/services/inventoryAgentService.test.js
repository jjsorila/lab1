import { it, expect, vi } from 'vitest';
import { createInventoryAgentService } from '../../src/services/inventoryAgent/inventoryAgentService.js';
it('provides a strategy with live config, sanitized history and dynamic status', async () => {
  const agentRunner = { run: vi.fn().mockResolvedValue({ reply: 'ok' }) };
  const env = { INVENTORY_MODEL: 'model-one' }; const tools = { definitions: [], handlers: {} };
  const agent = createInventoryAgentService({ agentRunner, tools, env });
  expect(agent.id).toBe('inventory_agent'); expect(agent.name).toBe('Inventory Agent'); expect(agent.model).toBe('model-one');
  env.INVENTORY_MODEL = 'model-two'; expect(agent.model).toBe('model-two');
  const onStatus = vi.fn(); expect(await agent.handleQuery(' stock\u0000 ', [{ role: 'system', content: 'bad' }], { onStatus })).toEqual({ reply: 'ok' });
  expect(onStatus).toHaveBeenCalledWith({ state: 'active', agent: 'Inventory Agent', model: 'model-two', label: 'Inventory Agent - model-two' });
  expect(agentRunner.run).toHaveBeenCalledWith(expect.objectContaining({ query: 'stock', history: [], model: 'model-two', tools, systemPrompt: expect.stringContaining('GUARDRAILS_AND_RULES') }));
  await agent.handleQuery('stock');
  await expect(agent.handleQuery('')).rejects.toMatchObject({ status: 400 });
});
it('declines unrelated and supplier questions without calling the runner or tools', async () => {
  const agentRunner = { run: vi.fn() }; const onStatus = vi.fn();
  const agent = createInventoryAgentService({ agentRunner, tools: { definitions: [], handlers: {} }, model: 'test' });
  expect(await agent.handleQuery('What is the weather?', [], { onStatus })).toMatchObject({ reply: expect.stringContaining('only help'), toolsUsed: [] });
  expect(await agent.handleQuery('What is supplier stock for GTA 6?')).toMatchObject({ reply: expect.stringContaining('supplier stock'), toolsUsed: [] });
  expect(agentRunner.run).not.toHaveBeenCalled(); expect(onStatus).not.toHaveBeenCalled();
});
it('answers greetings and thanks without consulting Ollama or previous product history', async () => {
  const agentRunner = { run: vi.fn() }; const onStatus = vi.fn(); const onTool = vi.fn();
  const tools = { definitions: [{ function: { name: 'get_product_stock' } }], handlers: { get_product_stock: vi.fn() } };
  const agent = createInventoryAgentService({ agentRunner, tools, env: {} });
  const history = [{ role: 'user', content: 'Check GAME-GTA6 stock' }, { role: 'assistant', content: 'GTA 6 has 3 units.' }];
  for (const query of ['hi', 'hello', 'hey', 'good morning', 'good afternoon', 'good evening', 'thanks']) {
    const response = await agent.handleQuery(query, history, { onStatus, onTool });
    expect(response.toolsUsed).toEqual([]); expect(response.reply).toMatch(/Hello|welcome/);
  }
  expect(agentRunner.run).not.toHaveBeenCalled(); expect(onStatus).not.toHaveBeenCalled(); expect(onTool).not.toHaveBeenCalled(); expect(tools.handlers.get_product_stock).not.toHaveBeenCalled();
});
it('reports unavailable data on failures, preserves cancellation, and suppresses partial answers', async () => {
  const agentRunner = { run: vi.fn(async ({ onTool }) => { await onTool({ name: 'get_product_stock', result: { found: false, message: 'Missing' } }); throw new Error('timeout'); }) };
  const agent = createInventoryAgentService({ agentRunner, tools: { definitions: [], handlers: {} }, model: 'test' });
  expect(await agent.handleQuery('stock')).toEqual({ reply: 'Live inventory data is unavailable right now. Please try again.', toolsUsed: ['get_product_stock'] });
  const abort = new AbortController(); abort.abort();
  await expect(agent.handleQuery('stock', [], { signal: abort.signal })).rejects.toThrow('timeout');
});
it('supports model injection and fails clearly for missing config', async () => {
  const agentRunner = { run: vi.fn().mockResolvedValue({ reply: 'ok', toolsUsed: [] }) };
  const injected = createInventoryAgentService({ agentRunner, tools: { definitions: [], handlers: {} }, model: 'injected', env: {} });
  expect(injected.model).toBe('injected'); await injected.handleQuery('stock', []);
  await expect(createInventoryAgentService({ agentRunner, tools: { definitions: [], handlers: {} }, env: {} }).handleQuery('stock')).rejects.toThrow('INVENTORY_MODEL');
});
it('renders verified facts and forwards tool notifications instead of hallucinated prose', async () => {
  const event = { name: 'get_inventory_by_status', result: { status: 'out_of_stock', products: [] } };
  const agentRunner = { run: vi.fn(async ({ onTool }) => { await onTool(event); return { reply: 'Wrong facts', toolsUsed: [event.name] }; }) };
  const agent = createInventoryAgentService({ agentRunner, tools: { definitions: [], handlers: {} }, model: 'test' });
  const onTool = vi.fn();
  expect((await agent.handleQuery('low stock or out of stock', [], { onTool })).reply).toContain('No games match');
  expect(onTool).toHaveBeenCalledWith(event); expect(agentRunner.run.mock.lastCall[0].requiredToolCalls).toHaveLength(2);
  await agent.handleQuery('stock');
});
