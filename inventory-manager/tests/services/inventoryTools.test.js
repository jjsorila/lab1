import { it, expect, vi } from 'vitest';
import { createInventoryTools, inventoryToolDefinitions } from '../../src/tools/inventoryTools.js';
const game = (name, stock, price = 10) => ({ name, sku: `SKU-${name}`, stock, price, lowStockThreshold: 5 });
function setup() {
  const inventoryClient = { list: vi.fn(), search: vi.fn(), byStatus: vi.fn(), summary: vi.fn() };
  return { inventoryClient, handlers: createInventoryTools({ inventoryClient }).handlers };
}
it('defines all seven tool definitions including the compatibility alias and returns status and missing or ambiguous results', async () => {
  expect(inventoryToolDefinitions).toHaveLength(7);
  const { inventoryClient, handlers } = setup();
  for (const [stock, status] of [[0, 'out_of_stock'], [3, 'low_stock'], [10, 'in_stock']]) {
    inventoryClient.search.mockResolvedValue([game('Game', stock)]); expect(await handlers.get_product_stock({ productName: ' game ' }, {})).toMatchObject({ found: true, product: { status } });
  }
  inventoryClient.search.mockResolvedValue([game('Other', 2)]); expect(await handlers.get_product_stock({ productName: 'oth' }, {})).toMatchObject({ found: true });
  inventoryClient.search.mockResolvedValue([]); expect(await handlers.get_product_stock({ productName: 'Missing' }, {})).toMatchObject({ found: false, message: expect.stringContaining('not found in the inventory database') });
  inventoryClient.search.mockResolvedValue([game('Game A', 2), game('Game B', 3)]);
  expect(await handlers.get_product_stock({ productName: 'Game' }, {})).toMatchObject({ found: false, ambiguous: true, matches: ['Game A (SKU: SKU-Game A)', 'Game B (SKU: SKU-Game B)'] });
  inventoryClient.search.mockResolvedValue([game('Game A', 2), game('Game', 3)]); expect(await handlers.get_product_stock({ productName: 'Game' }, {})).toMatchObject({ product: { name: 'Game' } });
  for (const productName of [undefined, '', 'a'.repeat(201)]) await expect(handlers.get_product_stock({ productName }, {})).rejects.toThrow('productName');
});
it('supports the new catalog alias and optional low-stock thresholds', async () => {
  const { inventoryClient, handlers } = setup();
  inventoryClient.list.mockResolvedValue([game('A', 3)]);
  expect(await handlers.list_all_inventory({}, {})).toEqual(await handlers.list_products({}, {}));
  inventoryClient.byStatus.mockResolvedValue([game('B', 8)]);
  const signal = new AbortController().signal;
  expect(await handlers.get_low_stock_items({ threshold: 10 }, { signal })).toMatchObject({ status: 'low_stock', threshold: 10, products: [{ name: 'B', status: 'in_stock' }] });
  expect(inventoryClient.byStatus).toHaveBeenLastCalledWith('low_stock', signal, 10);
  await handlers.get_low_stock_items({}, {}); expect(inventoryClient.byStatus).toHaveBeenLastCalledWith('low_stock', undefined, undefined);
  for (const threshold of [-1, 1.5, '10', null, 2147483648]) await expect(handlers.get_low_stock_items({ threshold }, {})).rejects.toThrow('threshold');
});
it('resolves names, partial SKUs and exact case-insensitive SKUs without false ambiguity', async () => {
  const { inventoryClient, handlers } = setup();
  const exact = { ...game('GTA 6', 3), sku: 'GAME-GTA6' };
  const other = { ...game('GAME-GTA6', 8), sku: 'GAME-GTA6-DELUXE' };
  inventoryClient.search.mockResolvedValue([other, exact]);
  expect(await handlers.get_product_stock({ productName: ' game-gta6 ' }, {})).toMatchObject({ found: true, product: { name: 'GTA 6', sku: 'GAME-GTA6', stock: 3 } });
  expect(inventoryClient.search).toHaveBeenLastCalledWith('game-gta6', undefined);
  inventoryClient.search.mockResolvedValue([exact]); expect(await handlers.get_product_stock({ productName: 'GTA6' }, {})).toMatchObject({ found: true, product: { sku: 'GAME-GTA6' } });
});
it('compares SKU and mixed identifiers, and rejects two aliases for the same product', async () => {
  const { inventoryClient, handlers } = setup();
  const a = { ...game('GTA 6', 3, 69.99), sku: 'GAME-GTA6' }, b = { ...game('Elden Ring', 25, 59.99), sku: 'GAME-ELDEN' };
  inventoryClient.search.mockImplementation(async (name) => [a, b].filter((item) => [item.name, item.sku].some((value) => value.toLowerCase() === name.toLowerCase())));
  for (const productNames of [['game-gta6', 'GAME-ELDEN'], ['GTA 6', 'GAME-ELDEN']]) {
    expect(await handlers.compare_inventory_products({ productNames }, {})).toMatchObject({ found: true, comparisons: [{ higherStock: 'Elden Ring', lowerPrice: 'Elden Ring', stockDifference: 22, priceDifference: 10 }] });
  }
  await expect(handlers.compare_inventory_products({ productNames: ['GTA 6', 'GAME-GTA6'] }, {})).rejects.toThrow('same game');
  expect(await handlers.compare_inventory_products({ productNames: ['GAME-GTA6', 'MISSING-SKU'] }, {})).toMatchObject({ found: false });
});
it('asks for clarification when identical names identify different SKUs', async () => {
  const { inventoryClient, handlers } = setup();
  inventoryClient.search.mockResolvedValue([{ ...game('Game', 3), sku: 'GAME-A' }, { ...game('Game', 9), sku: 'GAME-B' }]);
  expect(await handlers.get_product_stock({ productName: 'Game' }, {})).toMatchObject({ found: false, ambiguous: true, message: expect.stringContaining('Which product'), matches: ['Game (SKU: GAME-A)', 'Game (SKU: GAME-B)'] });
  expect(await handlers.get_product_stock({ productName: 'GAME-B' }, {})).toMatchObject({ found: true, product: { sku: 'GAME-B', stock: 9 } });
});
it('rejects incomplete data instead of inventing fields or prices', async () => {
  const { inventoryClient, handlers } = setup();
  for (const item of [null, {}, { ...game('A', 3), name: '' }, { ...game('A', 3), sku: '' }, { ...game('A', 3), price: NaN }, { ...game('A', 3), price: -1 }, { ...game('A', 3), stock: -1 }, { ...game('A', 3), lowStockThreshold: -1 }]) {
    inventoryClient.search.mockResolvedValue([item]); await expect(handlers.get_product_stock({ productName: 'A' }, {})).rejects.toThrow('unavailable or incomplete');
  }
  inventoryClient.list.mockResolvedValue(null); await expect(handlers.list_all_inventory({}, {})).rejects.toThrow('unavailable');
  for (const result of [null, {}, { totalProducts: 1, totalUnits: 1, outOfStockCount: 0, totalInventoryValue: -1 }]) {
    inventoryClient.summary.mockResolvedValue(result); await expect(handlers.get_inventory_summary({}, {})).rejects.toThrow('unavailable');
  }
  const summary = { totalProducts: 1, totalUnits: 3, outOfStockCount: 0, totalInventoryValue: 30, highestStockItem: game('A', 3), lowestStockItem: game('A', 3), mostExpensiveItem: game('A', 3), cheapestItem: game('A', 3) };
  inventoryClient.summary.mockResolvedValue(summary); expect(await handlers.get_inventory_summary({}, {})).toEqual(summary);
  inventoryClient.summary.mockResolvedValue({ ...summary, cheapestItem: undefined }); await expect(handlers.get_inventory_summary({}, {})).rejects.toThrow('unavailable');
});
it('lists products and filters only accepted statuses', async () => {
  const { inventoryClient, handlers } = setup(); inventoryClient.list.mockResolvedValue([game('One', 3)]); inventoryClient.byStatus.mockResolvedValue([]);
  expect(await handlers.list_products({}, {})).toMatchObject({ products: [{ status: 'low_stock' }] });
  expect(await handlers.get_inventory_by_status({ status: 'low_stock' }, {})).toEqual({ status: 'low_stock', products: [] });
  await expect(handlers.get_inventory_by_status({ status: 'unknown' }, {})).rejects.toThrow('Invalid stock');
  const emptySummary = { totalProducts: 0, totalUnits: 0, totalInventoryValue: 0, outOfStockCount: 0, highestStockItem: null, lowestStockItem: null, mostExpensiveItem: null, cheapestItem: null }; inventoryClient.summary.mockResolvedValue(emptySummary); expect(await handlers.get_inventory_summary({}, {})).toEqual(emptySummary);
});
it('computes all comparison pairs and handles ties, missing names and invalid requests', async () => {
  const { inventoryClient, handlers } = setup();
  const catalog = [game('A', 1, 0.1), game('B', 4, 0.3), game('C', 4, 0.3)];
  inventoryClient.search.mockImplementation(async (name) => catalog.filter((item) => item.name === name));
  const compare = (productNames) => handlers.compare_inventory_products({ productNames }, {});
  const result = await compare(['A', 'B', 'C']);
  expect(result.comparisons).toHaveLength(3);
  expect(result.comparisons[0]).toMatchObject({ higherStock: 'B', lowerPrice: 'A', stockDifference: 3, priceDifference: 0.2 });
  expect(result.comparisons[2]).toMatchObject({ higherStock: 'tie', lowerPrice: 'tie' });
  expect((await compare(['B', 'A'])).comparisons[0]).toMatchObject({ higherStock: 'B', lowerPrice: 'A' });
  expect(await compare(['A', 'missing'])).toMatchObject({ found: false });
  for (const names of [undefined, [], ['A'], Array(11).fill('A'), ['A', 'a'], ['A', '']]) await expect(compare(names)).rejects.toThrow();
});
