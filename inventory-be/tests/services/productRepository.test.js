import { describe, it, expect, vi } from 'vitest';
import { Op } from 'sequelize';
import { createProductRepository, PRODUCT_ATTRIBUTES } from '../../src/repositories/productRepository.js';
const row = (id, stock = 3, price = '10.05') => ({ id, sku: `SKU-${id}`, name: `Game ${id}`, category: 'RPG', stock, price, lowStockThreshold: 5 });
function setup() {
  const Product = { findAll: vi.fn().mockResolvedValue([]), findOne: vi.fn().mockResolvedValue(null), sequelize: { transaction: vi.fn((_options, fn) => fn('snapshot')) } };
  return { Product, repository: createProductRepository({ Product }) };
}
describe('product repository', () => {
  it('returns numeric prices and projected, bounded keyset pages', async () => {
    const { Product, repository } = setup(); Product.findAll.mockResolvedValue([row(4)]);
    expect((await repository.list({ limit: 100000, after: 3 }))[0].price).toBe(10.05);
    expect(Product.findAll).toHaveBeenCalledWith(expect.objectContaining({ attributes: PRODUCT_ATTRIBUTES, raw: true, limit: 100, where: { id: { [Op.gt]: 3 } }, order: [['id', 'ASC']] }));
    for (const limit of [-1, 'bad', 1.1, 0]) { await repository.list({ limit }); expect(Product.findAll.mock.lastCall[0].limit).toBe(50); }
    await repository.list(); expect(Product.findAll.mock.lastCall[0].limit).toBe(50);
    await repository.list({ limit: '2' }); expect(Product.findAll.mock.lastCall[0].limit).toBe(2);
  });
  it('escapes wildcard input in partial name searches', async () => {
    const { Product, repository } = setup(); Product.findAll.mockResolvedValue([row(1)]);
    const result = await repository.search('50%_\\', { limit: 3 });
    expect(result[0].price).toBe(10.05);
    const alternatives = Product.findAll.mock.lastCall[0].where[Op.or];
    expect(alternatives).toEqual([{ name: { [Op.iLike]: '%50\\%\\_\\\\%' } }, { sku: { [Op.iLike]: '%50\\%\\_\\\\%' } }]);
    await repository.search('game'); expect(Product.findAll.mock.lastCall[0].limit).toBe(50);
  });
  it('searches both game names and SKUs with bounded lean reads', async () => {
    const { Product, repository } = setup(); Product.findAll.mockResolvedValue([row(1)]);
    for (const name of ['Game 1', 'SKU-1', 'sku']) {
      expect((await repository.search(name, { limit: 4 }))[0].price).toBe(10.05);
      const query = Product.findAll.mock.lastCall[0];
      expect(query.where[Op.or]).toEqual([{ name: { [Op.iLike]: `%${name}%` } }, { sku: { [Op.iLike]: `%${name}%` } }]);
      expect(query).toMatchObject({ raw: true, attributes: PRODUCT_ATTRIBUTES, limit: 4, order: [['id', 'ASC']] });
    }
  });
  it('uses SKU equality and preserves missing results', async () => {
    const { Product, repository } = setup(); expect(await repository.findBySku('missing')).toBeNull();
    Product.findOne.mockResolvedValue(row(2)); expect((await repository.findBySku('SKU-2')).price).toBe(10.05);
    expect(Product.findOne.mock.lastCall[0].where).toEqual({ sku: { [Op.eq]: 'SKU-2' } });
  });
  it('rejects unknown statuses and applies positive, zero and column-relative filters', async () => {
    const { Product, repository } = setup();
    await expect(repository.byStatus('constructor')).rejects.toMatchObject({ status: 400 });
    for (const status of ['in_stock', 'out_of_stock', 'low_stock']) {
      Product.findAll.mockResolvedValue([row(1)]); expect((await repository.byStatus(status))[0].price).toBe(10.05);
      const query = Product.findAll.mock.lastCall[0]; expect(query.limit).toBe(50);
      const filter = query.where[Op.and][0];
      if (status === 'in_stock') expect(filter.stock[Op.gt]).toBe(0);
      if (status === 'out_of_stock') expect(filter.stock[Op.eq]).toBe(0);
      if (status === 'low_stock') expect(filter[Op.and][0].stock[Op.gt]).toBe(0);
    }
    await repository.byStatus('in_stock', { limit: 4, after: 9 }); expect(Product.findAll.mock.lastCall[0].limit).toBe(4);
  });
  it('summarizes an empty catalog', async () => {
    const { repository } = setup(); expect(await repository.summary()).toEqual({ totalProducts: 0, totalUnits: 0, totalInventoryValue: 0, highestStockItem: null, lowestStockItem: null, mostExpensiveItem: null, cheapestItem: null, outOfStockCount: 0 });
  });
  it('applies an override threshold in PostgreSQL while excluding zero stock', async () => {
    const { Product, repository } = setup();
    await repository.byStatus('low_stock', { threshold: 10, after: 3, limit: 7 });
    const query = Product.findAll.mock.lastCall[0];
    expect(query.where[Op.and][0].stock).toEqual({ [Op.gt]: 0, [Op.lte]: 10 });
    expect(query.limit).toBe(7); expect(query.where[Op.and][1].id[Op.gt]).toBe(3);
    await repository.byStatus('low_stock', { threshold: 0 }); expect(Product.findAll.mock.lastCall[0].where[Op.and][0].stock[Op.lte]).toBe(0);
  });
  it('computes full-catalog totals in cents, ranks deterministically and reads a snapshot', async () => {
    const { Product, repository } = setup();
    Product.findAll.mockResolvedValue([row(1, 3, '10.05'), row(2, 0, '99.99'), row(3, 9, '1.01'), row(4, 3, '10.05')]);
    const result = await repository.summary();
    expect(result).toMatchObject({ totalProducts: 4, totalUnits: 15, totalInventoryValue: 69.39, outOfStockCount: 1, highestStockItem: { id: 3 }, lowestStockItem: { id: 2 }, mostExpensiveItem: { id: 2 }, cheapestItem: { id: 3 } });
    expect(Product.findAll.mock.lastCall[0].transaction).toBe('snapshot');
  });
  it('continues summary past the first page', async () => {
    const { Product, repository } = setup(); Product.findAll.mockResolvedValueOnce(Array.from({ length: 100 }, (_, i) => row(i + 1, 1, '0.10'))).mockResolvedValueOnce([row(101, 1, '0.20')]);
    expect(await repository.summary()).toMatchObject({ totalProducts: 101, totalUnits: 101, totalInventoryValue: 10.2 });
    expect(Product.findAll.mock.lastCall[0].where.id[Op.gt]).toBe(100);
  });
});
