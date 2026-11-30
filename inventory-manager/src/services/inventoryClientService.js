export function createInventoryClientService({ fetchImpl = fetch, env = process.env } = {}) {
  async function get(path, signal) {
    const response = await fetchImpl(`${env.INVENTORY_BE_URL || 'http://localhost:4001'}/api/products${path}`, {
      signal: AbortSignal.any([AbortSignal.timeout(10000), ...signal ? [signal] : []])
    });
    if (!response.ok) throw new Error(`Inventory request failed (${response.status}).`);
    return response.json();
  }
  async function allPages(path, signal) {
    const items = [];
    let after = 0;
    while (true) {
      const page = await get(`${path}${path.includes('?') ? '&' : '?'}limit=100&after=${after}`, signal);
      if (!Array.isArray(page)) throw new Error('Invalid inventory response.');
      items.push(...page);
      if (items.length > 10000) throw new Error('Catalog exceeds the agent safety limit. Narrow the request.');
      if (page.length < 100) return items;
      const next = page.at(-1).id;
      if (!Number.isSafeInteger(next) || next <= after) throw new Error('Invalid inventory pagination.');
      after = next;
    }
  }
  return {
    list: (signal) => allPages('', signal),
    search: (name, signal) => get(`/search?name=${encodeURIComponent(name)}&limit=100`, signal),
    byStatus: (status, signal, threshold) => allPages(`/status/${encodeURIComponent(status)}${threshold === undefined ? '' : `?threshold=${encodeURIComponent(threshold)}`}`, signal),
    summary: (signal) => get('/summary', signal)
  };
}
