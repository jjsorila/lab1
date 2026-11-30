import { it, expect, vi } from 'vitest';
import { createInventoryQueryPolicyService } from '../../src/services/inventoryAgent/queryPolicy.js';
const policy = createInventoryQueryPolicyService();
it('declines unrelated topics and supplier requests before tools', () => {
  for (const query of ['What is the weather?', 'Tell me a history joke', 'What is 2+2?', 'Write code for my stock system']) expect(policy.evaluate(query)).toMatchObject({ reply: expect.stringContaining('only help') });
  for (const query of ['supplier stock of GTA 6', 'wholesale prices', 'vendor availability']) expect(policy.evaluate(query)).toMatchObject({ reply: expect.stringContaining('supplier stock') });
});
it('exposes only single-item lookup for specific product requests', () => {
  for (const query of ['Do you have Minecraft?', 'Do you have all GTA 6 copies?', 'How many GTA 6 copies are left?', 'What is the SKU of Elden Ring?', 'Is GTA 6 low stock?', 'Does GTA 6 have low stock?', 'GTA 6 out of stock?', 'Is Call of Duty out of stock?', 'GTA 6 price', 'Hogwarts Legacy']) {
    expect(policy.evaluate(query).names).toEqual(['get_product_stock']);
    expect(policy.evaluate(query).requiredToolCalls).toEqual([]);
  }
});
it('routes listings, comparisons and rankings without broad catalog substitutes', () => {
  for (const query of ['show all stock', 'list inventory', 'What games do you have?', 'show everything']) expect(policy.evaluate(query).names).toContain('list_all_inventory');
  for (const query of ['Compare A and B', 'Which one is cheaper?', 'What is the stock difference?']) expect(policy.evaluate(query).names).toEqual(['compare_inventory_products']);
  for (const query of ['inventory summary', 'highest stock item', 'most expensive game', 'total units']) expect(policy.evaluate(query).names).toEqual(['get_inventory_summary']);
});
it('requires each requested status and honors default or explicit thresholds', () => {
  expect(policy.evaluate('low stock or out of stock').requiredToolCalls).toEqual([
    { function: { name: 'get_low_stock_items', arguments: {} } },
    { function: { name: 'get_inventory_by_status', arguments: { status: 'out_of_stock' } } }
  ]);
  expect(policy.evaluate('which games are in stock').requiredToolCalls[0].function.arguments).toEqual({ status: 'in_stock' });
  expect(policy.evaluate('low stock').names).toEqual(['get_low_stock_items']);
  expect(policy.evaluate('out of stock').names).toEqual(['get_inventory_by_status']);
  for (const phrase of ['threshold 10', 'threshold: 10', 'threshold of 10', 'up to 10', 'at most 10']) expect(policy.evaluate(`low stock ${phrase}`).requiredToolCalls[0].function.arguments).toEqual({ threshold: 10 });
  expect(policy.evaluate('low stock under 5').requiredToolCalls[0].function.arguments.threshold).toBe(4);
  expect(policy.evaluate('At most 10 low stock').requiredToolCalls[0].function.arguments.threshold).toBe(10);
  expect(policy.evaluate('low stock below 0').requiredToolCalls[0].function.arguments.threshold).toBe(0);
  for (const threshold of ['-1', '1.5', '2147483648']) expect(policy.evaluate(`low stock threshold ${threshold}`).reply).toContain('nonnegative integer');
});
it('filters definitions and handlers and prevents later model threshold overrides', async () => {
  const handler = vi.fn();
  const tools = { definitions: ['get_product_stock', 'get_low_stock_items', 'list_all_inventory'].map((name) => ({ function: { name } })), handlers: { get_product_stock: vi.fn(), get_low_stock_items: handler, list_all_inventory: vi.fn() } };
  const scoped = policy.scopeTools(tools, ['get_product_stock']);
  expect(Object.keys(scoped.handlers)).toEqual(['get_product_stock']); expect(scoped.definitions).toHaveLength(1);
  const requirement = policy.evaluate('low stock threshold 10');
  const lowTools = policy.scopeTools(tools, requirement.names, requirement.requiredToolCalls);
  await lowTools.handlers.get_low_stock_items({ threshold: 999 }, { signal: 'signal' });
  expect(handler).toHaveBeenCalledWith({ threshold: 10 }, { signal: 'signal' });
  expect(policy.scopeTools({ definitions: [], handlers: {} }, requirement.names, requirement.requiredToolCalls).handlers).toEqual({});
});
