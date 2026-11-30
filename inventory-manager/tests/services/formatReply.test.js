import { it, expect } from 'vitest';
import { formatInventoryReply } from '../../src/services/inventoryAgent/formatReply.js';
const product = { name: 'GTA 6', sku: 'GAME-GTA6', price: 69.99, stock: 3, status: 'low_stock' };
const format = (name, result, query = '') => formatInventoryReply([{ name, result }], { query });
it('answers stock questions with verified counts and no unrequested price or SKU', () => {
  expect(format('get_product_stock', { found: true, product }, 'How many GTA 6 copies?')).toBe('We have 3 copies of GTA 6 left—it’s running low.');
  expect(format('get_product_stock', { found: true, product: { ...product, stock: 1, status: 'in_stock' } }, 'stock')).toBe('We have 1 copy of GTA 6 left.');
  expect(format('get_product_stock', { found: true, product: { ...product, stock: 0, status: 'out_of_stock' } }, 'stock')).toBe('GTA 6 is out of stock (0 copies).');
});
it('answers price and SKU questions without dumping the rest of the record', () => {
  expect(format('get_product_stock', { found: true, product }, 'What is the price?')).toBe('GTA 6 costs $69.99 per copy.');
  expect(format('get_product_stock', { found: true, product }, 'What is the SKU?')).toBe('GTA 6’s SKU is GAME-GTA6.');
  expect(format('get_product_stock', { found: true, product }, 'stock and price with SKU')).toBe('We have 3 copies of GTA 6 (SKU: GAME-GTA6) at $69.99 per copy—it’s running low.');
  expect(format('get_product_stock', { found: true, product: { ...product, stock: 0, status: 'out_of_stock' } })).toContain('0 copies), priced at $69.99');
});
it('states missing products and asks one clarification for ambiguous matches', () => {
  expect(format('get_product_stock', { found: false, message: 'Missing is not found in the inventory database.' })).toContain('not found in the inventory database');
  const ambiguous = { found: false, message: 'Which product do you mean?', matches: ['Game (SKU: A)', 'Game (SKU: B)'] };
  expect(format('get_product_stock', ambiguous)).toBe('Which product do you mean? Options: Game (SKU: A), Game (SKU: B).');
});
it('keeps catalog and status lists compact and shows SKUs only when requested', () => {
  for (const name of ['list_products', 'list_all_inventory']) {
    const text = format(name, { products: [product] }, 'show all stock');
    expect(text).toContain('3 copies (Low Stock)'); expect(text).not.toContain('$'); expect(text).not.toContain('GAME-GTA6');
    expect(format(name, { products: [] })).toContain('empty');
  }
  expect(format('list_all_inventory', { products: [product] }, 'all prices and SKUs')).toContain('SKU: GAME-GTA6');
  expect(format('list_all_inventory', { products: [product] }, 'list SKUs')).toContain('GAME-GTA6');
  expect(format('get_low_stock_items', { threshold: 10, products: [product] }, 'low stock')).toContain('up to 10 units');
  expect(format('get_low_stock_items', { products: [] })).toContain('No games match this threshold');
  expect(format('get_inventory_by_status', { status: 'out_of_stock', products: [] })).toContain('No games match this status');
  expect(format('get_inventory_by_status', { status: 'low_stock', products: [product] })).toContain('Low Stock:');
});
it('uses precomputed comparison values and only the requested comparison fields', () => {
  const result = { found: true, products: [product], comparisons: [{ productNames: ['GTA 6', 'Elden Ring'], higherStock: 'Elden Ring', lowerPrice: 'Elden Ring', stockDifference: 21, priceDifference: 10 }] };
  const stock = format('compare_inventory_products', result, 'Compare stock'); expect(stock).toContain('stock difference: 21 copies'); expect(stock).not.toContain('$');
  const price = format('compare_inventory_products', result, 'Compare prices'); expect(price).toContain('price difference: $10.00'); expect(price).not.toContain('copies ('); expect(price).not.toContain('stock difference');
  expect(format('compare_inventory_products', result)).toContain('Higher stock: Elden Ring');
  expect(format('compare_inventory_products', result, 'Compare SKUs')).toContain('GAME-GTA6');
  expect(format('compare_inventory_products', { found: false, message: 'Incomplete', results: [{ found: true }, { found: false, message: 'Missing' }] })).toContain('Missing');
});
it('answers rankings and totals without an unrequested complete summary', () => {
  const result = { totalProducts: 1, totalUnits: 3, totalInventoryValue: 209.97, outOfStockCount: 0, highestStockItem: product, lowestStockItem: product, mostExpensiveItem: product, cheapestItem: product };
  expect(format('get_inventory_summary', result, 'Which game is cheapest?')).toBe('- Cheapest: GTA 6 ($69.99)');
  expect(format('get_inventory_summary', result, 'highest stock')).toBe('- Highest stock: GTA 6 (3 copies)');
  expect(format('get_inventory_summary', result, 'total units')).toBe('- Total units: 3');
  expect(format('get_inventory_summary', result, 'How many products total?')).toBe('- Products: 1');
  expect(format('get_inventory_summary', result, 'total inventory value')).toBe('- Total inventory value: $209.97');
  expect(format('get_inventory_summary', result, 'inventory summary')).toContain('Total inventory value: $209.97');
  expect(format('get_inventory_summary', result)).toContain('Lowest stock: GTA 6 (3 copies)');
  for (const key of ['highestStockItem', 'lowestStockItem', 'mostExpensiveItem', 'cheapestItem']) result[key] = null;
  expect(format('get_inventory_summary', result)).toContain('Highest stock: None');
});
it('deduplicates repeated tool results and handles an empty set safely', () => {
  const event = { name: 'get_product_stock', result: { found: true, product } };
  expect(formatInventoryReply([event, event], { query: 'stock' })).toBe(formatInventoryReply([event], { query: 'stock' }));
  expect(formatInventoryReply([])).toBe(''); expect(format('unknown', {})).toBe('');
});
