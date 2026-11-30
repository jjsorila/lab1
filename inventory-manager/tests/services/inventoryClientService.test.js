import { it, expect, vi } from 'vitest';
import { createInventoryClientService } from '../../src/services/inventoryClientService.js';
const response = (data) => ({ ok: true, json: async () => data });
it('encodes search and statuses and uses configured endpoints', async () => {
  const fetchImpl = vi.fn().mockResolvedValue(response([]));
  const service = createInventoryClientService({ fetchImpl, env: { INVENTORY_BE_URL: 'http://backend' } });
  const signal = new AbortController().signal;
  await service.search('A & B', signal); expect(fetchImpl.mock.lastCall[0]).toContain('/search?name=A%20%26%20B&limit=100');
  await service.byStatus('low_stock', signal); expect(fetchImpl.mock.lastCall[0]).toContain('/status/low_stock?limit=100&after=0');
  await service.byStatus('low_stock', signal, 10); expect(fetchImpl.mock.lastCall[0]).toContain('/status/low_stock?threshold=10&limit=100&after=0');
  await service.summary(signal); expect(fetchImpl.mock.lastCall[0]).toBe('http://backend/api/products/summary');
});
it('collects all bounded pages and detects broken pagination', async () => {
  const page = Array.from({ length: 100 }, (_, i) => ({ id: i + 1 }));
  const fetchImpl = vi.fn().mockResolvedValueOnce(response(page)).mockResolvedValueOnce(response([{ id: 101 }]));
  const service = createInventoryClientService({ fetchImpl, env: {} });
  expect(await service.list()).toHaveLength(101); expect(fetchImpl.mock.lastCall[0]).toContain('after=100');
  fetchImpl.mockResolvedValue(response(page)); await expect(service.list()).rejects.toThrow('pagination');
  fetchImpl.mockResolvedValue(response({})); await expect(service.list()).rejects.toThrow('Invalid inventory response');
  let cursor = 0; fetchImpl.mockImplementation(async () => response(Array.from({ length: 100 }, () => ({ id: ++cursor }))));
  await expect(service.list()).rejects.toThrow('safety limit');
});
it('propagates HTTP and network errors', async () => {
  const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 503 });
  const service = createInventoryClientService({ fetchImpl, env: {} });
  await expect(service.summary()).rejects.toThrow('503');
  fetchImpl.mockRejectedValue(new Error('offline')); await expect(service.search('test')).rejects.toThrow('offline');
});
it('allows exactly 10000 catalog items and rejects a final partial page above the limit', async () => {
  let cursor = 0;
  const fetchImpl = vi.fn(async () => response(cursor < 10000 ? Array.from({ length: 100 }, () => ({ id: ++cursor })) : []));
  const service = createInventoryClientService({ fetchImpl, env: {} });
  expect(await service.list()).toHaveLength(10000);
  cursor = 0;
  fetchImpl.mockImplementation(async () => response(cursor < 10000 ? Array.from({ length: 100 }, () => ({ id: ++cursor })) : [{ id: ++cursor }]));
  await expect(service.list()).rejects.toThrow('safety limit');
});
