import { it, expect, vi } from 'vitest';
import { createInventoryTools, inventoryToolDefinitions } from '../../src/tools/inventoryTools.js';
const game = (name, stock, price = 10) => ({ name, stock, price, lowStockThreshold: 5 });
function setup() {
  const inventoryClient = { list: vi.fn(), search: vi.fn(), byStatus: vi.fn(), summary: vi.fn() };
  return { inventoryClient, handlers: createInventoryTools({ inventoryClient }).handlers };
}
it('defines all five tools and returns status and missing or ambiguous results', async () => {
  expect(inventoryToolDefinitions).toHaveLength(5);
  const { inventoryClient, handlers } = setup();
  for (const [stock, status] of [[0, 'out_of_stock'], [3, 'low_stock'], [10, 'in_stock']]) {
    inventoryClient.search.mockResolvedValue([game('Game', stock)]); expect(await handlers.get_product_stock({ productName: ' game ' }, {})).toMatchObject({ found: true, product: { status } });
  }
  inventoryClient.search.mockResolvedValue([game('Other', 2)]); expect(await handlers.get_product_stock({ productName: 'oth' }, {})).toMatchObject({ found: true });
  inventoryClient.search.mockResolvedValue([]); expect(await handlers.get_product_stock({ productName: 'Missing' }, {})).toMatchObject({ found: false, message: expect.stringContaining('not in') });
  inventoryClient.search.mockResolvedValue([game('Game A', 2), game('Game B', 3)]);
  expect(await handlers.get_product_stock({ productName: 'Game' }, {})).toMatchObject({ found: false, ambiguous: true, matches: ['Game A', 'Game B'] });
  inventoryClient.search.mockResolvedValue([game('Game A', 2), game('Game', 3)]); expect(await handlers.get_product_stock({ productName: 'Game' }, {})).toMatchObject({ product: { name: 'Game' } });
  for (const productName of [undefined, '', 'a'.repeat(201)]) await expect(handlers.get_product_stock({ productName }, {})).rejects.toThrow('productName');
});
it('lists products and filters only accepted statuses', async () => {
  const { inventoryClient, handlers } = setup(); inventoryClient.list.mockResolvedValue([game('One', 3)]); inventoryClient.byStatus.mockResolvedValue([]);
  expect(await handlers.list_products({}, {})).toMatchObject({ products: [{ status: 'low_stock' }] });
  expect(await handlers.get_inventory_by_status({ status: 'low_stock' }, {})).toEqual({ status: 'low_stock', products: [] });
  await expect(handlers.get_inventory_by_status({ status: 'unknown' }, {})).rejects.toThrow('Invalid stock');
  inventoryClient.summary.mockResolvedValue({ totalUnits: 3 }); expect(await handlers.get_inventory_summary({}, {})).toEqual({ totalUnits: 3 });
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
