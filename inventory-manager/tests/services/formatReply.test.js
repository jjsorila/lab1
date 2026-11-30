import { it, expect } from 'vitest';
import { formatInventoryReply, selectInventoryReply } from '../../src/services/inventoryAgent/formatReply.js';
const product = { name: 'Game', sku: 'GAME-001', price: 10, stock: 0, status: 'out_of_stock' };
const format = (name, result) => formatInventoryReply([{ name, result }]);
it('formats verified catalog, status and lookup results including empty and ambiguous matches', () => {
  expect(format('get_product_stock', { found: true, product })).toBe('Game (SKU: GAME-001) is Out of Stock with 0 units at $10.00 per unit.');
  expect(format('get_product_stock', { found: false, message: 'Missing' })).toBe('Missing');
  expect(format('get_product_stock', { found: false, message: 'Ambiguous', matches: ['A', 'B'] })).toContain('Options: A, B.');
  expect(format('list_products', { products: [product] })).toContain('Current catalog');
  expect(format('list_products', { products: [] })).toContain('empty');
  expect(format('list_all_inventory', { products: [product] })).toContain('SKU: GAME-001');
  expect(format('get_product_stock', { found: true, product: { ...product, status: 'low_stock', stock: 3 } })).toContain('In Stock (Low Stock)');
  expect(format('get_low_stock_items', { threshold: 10, products: [product] })).toContain('up to 10 units');
  expect(format('get_low_stock_items', { products: [] })).toContain('No games match this threshold');
  expect(format('get_inventory_by_status', { status: 'low_stock', products: [product] })).toContain('Low Stock:');
  expect(format('get_inventory_by_status', { status: 'in_stock', products: [] })).toContain('No games');
  expect(format('unknown', {})).toBe(''); expect(formatInventoryReply([])).toBe('');
});
it('uses precomputed comparison fields and explains incomplete comparisons', () => {
  const comparisons = [{ productNames: ['Game', 'Other'], higherStock: 'Other', lowerPrice: 'Game', stockDifference: 2, priceDifference: 1.02 }];
  expect(format('compare_inventory_products', { found: true, products: [product], comparisons })).toContain('price difference: $1.02');
  expect(format('compare_inventory_products', { found: false, message: 'Incomplete', results: [{ found: true }, { found: false, message: 'Missing' }] })).toContain('Missing');
});
it('formats totals and all ranking fields, including an empty catalog', () => {
  const result = { totalProducts: 1, totalUnits: 0, totalInventoryValue: 0, outOfStockCount: 1, highestStockItem: product, lowestStockItem: product, mostExpensiveItem: product, cheapestItem: product };
  const text = format('get_inventory_summary', result); expect(text).toContain('Total inventory value: $0.00'); expect(text).toContain('Game ($10.00)'); expect(text).toContain('Game (0 units)');
  for (const key of ['highestStockItem', 'lowestStockItem', 'mostExpensiveItem', 'cheapestItem']) result[key] = null;
  expect(format('get_inventory_summary', result)).toContain('Highest stock: None');
});
it('retains natural single-item wording when all lookup facts match the tool', () => {
  const product = { name: 'GTA 6', sku: 'GAME-GTA6', stock: 3, price: 69.99, status: 'low_stock' };
  const executed = [{ name: 'get_product_stock', result: { found: true, product } }];
  const reply = 'We have 3 units of GTA 6 (SKU: GAME-GTA6) at $69.99 each — in stock, but low stock.';
  expect(selectInventoryReply(reply, executed)).toBe(reply);
  expect(selectInventoryReply('Hello, how can I help?', [])).toBe('Hello, how can I help?');
  const namedGame = [{ name: 'get_product_stock', result: { found: true, product: { name: 'Game', sku: 'GAME-001', stock: 0, price: 10, status: 'out_of_stock' } } }];
  const shortReply = 'Game (GAME-001) has 0 units and is out of stock at $10.00 per unit.';
  expect(selectInventoryReply(shortReply, namedGame)).toBe(shortReply);
  const zero = [{ name: 'get_product_stock', result: { found: true, product: { ...product, stock: 0, status: 'out_of_stock' } } }];
  const out = 'GTA 6 (GAME-GTA6) is out of stock: 0 units at $69.99 per unit.';
  expect(selectInventoryReply(out, zero)).toBe(out);
  const stocked = [{ name: 'get_product_stock', result: { found: true, product: { ...product, stock: 1000, status: 'in_stock' } } }];
  const inStock = 'GTA 6 (GAME-GTA6) is in stock: 1,000 units at $69.99 per unit.';
  expect(selectInventoryReply(inStock, stocked)).toBe(inStock);
});
it('falls back for incorrect counts, prices, identifiers, statuses or ungrounded numbers', () => {
  const product = { name: 'GTA 6', sku: 'GAME-GTA6', stock: 3, price: 69.99, status: 'low_stock' };
  const executed = [{ name: 'get_product_stock', result: { found: true, product } }];
  const good = 'GTA 6 (GAME-GTA6) is low stock with 3 units at $69.99 each.';
  for (const reply of [undefined, '{"stock":3}', '```json\n{}\n```', good.replace('GTA 6', 'Other Game'), good.replace('GAME-GTA6', 'OTHER-SKU'), good.replace('3 units', '999 units'), good.replace('$69.99', '$9.99'), good.replace('low stock', 'out of stock'), good.replace('low stock', 'in stock'), `${good} Another 999 arrive soon.`, good.replace('3 units', '-3 units')]) {
    expect(selectInventoryReply(reply, executed)).toBe(formatInventoryReply(executed));
  }
  const zero = [{ name: 'get_product_stock', result: { found: true, product: { ...product, stock: 0, status: 'out_of_stock' } } }];
  expect(selectInventoryReply(good.replace('3 units', '0 units'), zero)).toBe(formatInventoryReply(zero));
  const stocked = [{ name: 'get_product_stock', result: { found: true, product: { ...product, status: 'in_stock' } } }];
  for (const status of ['low stock', 'not in stock', 'out of stock']) expect(selectInventoryReply(good.replace('low stock', status), stocked)).toBe(formatInventoryReply(stocked));
});
it('keeps missing-product and aggregate replies grounded in precomputed fields', () => {
  const missing = [{ name: 'get_product_stock', result: { found: false, message: 'Not found in the inventory database.' } }];
  expect(selectInventoryReply('It is available!', missing)).toBe('Not found in the inventory database.');
  const catalog = [{ name: 'list_all_inventory', result: { products: [product] } }];
  expect(selectInventoryReply('Everything is in stock.', catalog)).toBe(formatInventoryReply(catalog));
  expect(selectInventoryReply('invented', [...catalog, ...catalog])).toBe(formatInventoryReply([...catalog, ...catalog]));
});
