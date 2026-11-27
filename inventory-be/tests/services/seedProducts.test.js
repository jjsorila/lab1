import { it, expect, vi } from 'vitest';
import { seedProducts, SAMPLE_PRODUCTS } from '../../src/seeders/seedProducts.js';
it('keys startup seeds by SKU without updates to existing records', async () => {
  const Product = { findOrCreate: vi.fn() }; await seedProducts(Product);
  expect(Product.findOrCreate).toHaveBeenCalledTimes(5);
  expect(Product.findOrCreate).toHaveBeenNthCalledWith(1, { where: { sku: SAMPLE_PRODUCTS[0].sku }, defaults: SAMPLE_PRODUCTS[0] });
});
