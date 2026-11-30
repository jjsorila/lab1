import { it, expect, vi } from 'vitest';
import { createProductService } from '../../src/services/productService.js';
it('validates product queries and forwards repository requests', async () => {
  const productRepository = { list: vi.fn(), search: vi.fn(), byStatus: vi.fn(), summary: vi.fn().mockResolvedValue({ totalUnits: 3 }) };
  const service = createProductService({ productRepository });
  service.list(); expect(productRepository.list).toHaveBeenCalledWith({ after: 0, limit: undefined });
  service.list({ after: '3', limit: '4' }); expect(productRepository.list).toHaveBeenLastCalledWith({ after: 3, limit: '4' });
  for (const after of ['bad', '-1', '1.5']) expect(() => service.list({ after })).toThrow('after');
  for (const name of [undefined, '', ' ', 'a'.repeat(201), []]) expect(() => service.search(name)).toThrow('product name');
  service.search(' Elden Ring ', { limit: 2 }); expect(productRepository.search).toHaveBeenCalledWith('Elden Ring', { limit: 2 });
  service.byStatus('low_stock', { after: 2 }); expect(productRepository.byStatus).toHaveBeenCalledWith('low_stock', { after: 2, limit: undefined });
  expect(await service.summary()).toEqual({ totalUnits: 3 });
});
it('validates optional low-stock threshold overrides before querying', () => {
  const productRepository = { byStatus: vi.fn() }; const service = createProductService({ productRepository });
  service.byStatus('low_stock', { threshold: '10', limit: 2 });
  expect(productRepository.byStatus).toHaveBeenLastCalledWith('low_stock', { threshold: 10, limit: 2, after: 0 });
  service.byStatus('low_stock'); expect(productRepository.byStatus).toHaveBeenLastCalledWith('low_stock', { limit: undefined, after: 0 });
  for (const threshold of ['', ' ', -1, 1.5, 'bad', 2147483648, null, [], true]) expect(() => service.byStatus('low_stock', { threshold })).toThrow('threshold');
  expect(() => service.byStatus('in_stock', { threshold: 3 })).toThrow('only supported');
});
