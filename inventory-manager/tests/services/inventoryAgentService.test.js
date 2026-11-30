import { it, expect, vi } from 'vitest';
import { createInventoryAgentService } from '../../src/services/inventoryAgent/inventoryAgentService.js';
import { createAgentRunnerService } from '../../src/services/agentRunner.js';
import { createInventoryTools } from '../../src/tools/inventoryTools.js';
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
it('sends greetings and meta-questions to the runner without tools or prior inventory history', async () => {
  const agentRunner = { run: vi.fn().mockResolvedValue({ reply: 'Hi there, what would you like to check?', toolsUsed: [] }) }; const onStatus = vi.fn(); const onTool = vi.fn();
  const tools = { definitions: [{ function: { name: 'get_product_stock' } }], handlers: { get_product_stock: vi.fn() } };
  const agent = createInventoryAgentService({ agentRunner, tools, model: 'test' });
  const history = [{ role: 'user', content: 'Check GAME-GTA6 stock' }, { role: 'assistant', content: 'GTA 6 has 3 units.' }];
  for (const query of ['hi', 'hello', 'hey', 'good morning', 'good afternoon', 'good evening', 'thanks', 'who are you?', 'what can you do?']) {
    const response = await agent.handleQuery(query, history, { onStatus, onTool });
    expect(response.toolsUsed).toEqual([]); expect(response.reply).toBe('Hi there, what would you like to check?');
    expect(agentRunner.run.mock.lastCall[0]).toMatchObject({ allowedTools: [], history: [], tools: { definitions: [], handlers: {} }, toolTemperature: 0, replyTemperature: 0.25 });
    expect(agentRunner.run.mock.lastCall[0].systemPrompt).not.toContain('GAME-GTA6');
  }
  expect(agentRunner.run).toHaveBeenCalledTimes(9); expect(onStatus).toHaveBeenCalledTimes(9); expect(onTool).not.toHaveBeenCalled(); expect(tools.handlers.get_product_stock).not.toHaveBeenCalled();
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
it('renders inventory directly after one selection call and resolves a price follow-up with fresh data', async () => {
  const product = { name: 'GTA 6', sku: 'GAME-GTA6', price: 69.99, stock: 3, lowStockThreshold: 5 };
  const inventoryClient = { search: vi.fn().mockResolvedValueOnce([product]).mockResolvedValueOnce([{ ...product, price: 39.99, stock: 88 }]) };
  const ollamaService = { chat: vi.fn().mockResolvedValue({ content: 'Invented prose: 999 copies at $0.01.', tool_calls: [{ function: { name: 'get_product_stock', arguments: { productName: 'GTA 6' } } }] }) };
  const agent = createInventoryAgentService({ agentRunner: createAgentRunnerService({ ollamaService }), tools: createInventoryTools({ inventoryClient }), model: 'test' });
  const stock = await agent.handleQuery('How many GTA 6 copies are left?');
  expect(stock.reply).toBe('We have 3 copies of GTA 6 left—it’s running low.'); expect(stock.shortCircuited).toBe(true);
  const history = [{ role: 'user', content: 'How many GTA 6 copies are left?' }, { role: 'assistant', content: stock.reply }];
  const price = await agent.handleQuery('What’s the price?', history);
  expect(price.reply).toBe('GTA 6 costs $39.99 per copy.'); expect(price.shortCircuited).toBe(true);
  expect(ollamaService.chat).toHaveBeenCalledTimes(2); expect(inventoryClient.search).toHaveBeenCalledTimes(2);
  expect(ollamaService.chat.mock.lastCall[0].messages).toContainEqual(history[1]);
  expect(ollamaService.chat.mock.calls.every(([options]) => options.temperature === 0)).toBe(true);
  expect(stock.reply + price.reply).not.toMatch(/999|0\.01|GAME-GTA6|88/);
});
