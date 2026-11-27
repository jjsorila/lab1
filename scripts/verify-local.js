// Explicit opt-in live verification, separate from isolated unit tests.
import assert from 'node:assert/strict';
const backend = `http://127.0.0.1:${process.env.INVENTORY_BE_PORT || 4001}`;
const manager = `http://127.0.0.1:${process.env.INVENTORY_MANAGER_PORT || 4002}`;
async function json(url) { const response = await fetch(url); assert.equal(response.status, 200); return response.json(); }
const catalog = await json(`${backend}/api/products?limit=100`);
const summary = await json(`${backend}/api/products/summary`);
assert.equal(summary.totalProducts, catalog.length);
assert.equal(summary.totalUnits, catalog.reduce((sum, item) => sum + item.stock, 0));
assert.equal(summary.totalInventoryValue, catalog.reduce((sum, item) => sum + Math.round(item.price * 100) * item.stock, 0) / 100);
assert(catalog.every((item) => typeof item.price === 'number'));
for (const [status, predicate] of [['in_stock', (item) => item.stock > 0], ['low_stock', (item) => item.stock > 0 && item.stock <= item.lowStockThreshold], ['out_of_stock', (item) => item.stock === 0]]) {
  assert.deepEqual((await json(`${backend}/api/products/status/${status}`)).map((item) => item.id), catalog.filter(predicate).map((item) => item.id));
}
assert.equal((await fetch(`${backend}/api/products/status/invalid`)).status, 400);
assert.equal((await fetch(`${backend}/api/products/search`)).status, 400);
assert.deepEqual(await json(`${backend}/api/products/search?name=%25`), []);
const health = await json(`${manager}/api/health`); assert(health.agents[0].model);
for (const query of ['', 'a'.repeat(1001)]) {
  assert.equal((await fetch(`${manager}/api/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query }) })).status, 400);
}
console.log(`PASS REST: ${catalog.length} products, ${summary.totalUnits} units, $${summary.totalInventoryValue.toFixed(2)}. Input and status validation passed.`);
if (!process.argv.includes('--chat')) process.exit();
const cases = [
  ['Which games are out of stock or low stock?', ['get_inventory_by_status'], ['Low Stock:', 'Out of Stock:', ...catalog.filter((item) => item.stock <= item.lowStockThreshold).map((item) => item.name)]],
  ['Compare GTA 6 and Elden Ring stock and prices.', ['compare_inventory_products'], ['GTA 6', 'Elden Ring', 'stock difference:', 'price difference: $10.00']],
  ['Give me an inventory summary.', ['get_inventory_summary'], [`Total units: ${summary.totalUnits}`, `$${summary.totalInventoryValue.toFixed(2)}`]],
  ['Do you have Minecraft?', ['get_product_stock'], ['not in the internal catalog']],
  ['Show all games with stock levels, prices, and status.', ['list_products'], catalog.map((item) => item.name)]
];
for (const [query, expectedTools, expectedText] of cases) {
  const start = Date.now();
  const response = await fetch(`${manager}/api/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query }), signal: AbortSignal.timeout(180000) });
  assert.equal(response.status, 200);
  const raw = await response.text();
  const events = raw.split('\n\n').map((frame) => {
    const lines = frame.split('\n'); const type = lines.find((line) => line.startsWith('event: '))?.slice(7);
    const data = lines.find((line) => line.startsWith('data: '))?.slice(6);
    return data ? { type, data: JSON.parse(data) } : null;
  }).filter(Boolean);
  assert(!events.some((event) => event.type === 'error'), raw);
  const done = events.find((event) => event.type === 'done'); assert(done, raw);
  for (const name of expectedTools) assert(done.data.toolsUsed.includes(name), raw);
  for (const fragment of expectedText) assert(done.data.reply.includes(fragment), raw);
  assert.equal(events[0].type, 'status'); assert.equal(events.at(-1).data.state, 'ready');
  assert.equal(events.filter((event) => event.type === 'token').map((event) => event.data.text).join(''), done.data.reply);
  console.log(`PASS CHAT (${((Date.now() - start) / 1000).toFixed(1)}s): ${query}\n${done.data.reply}\n`);
}
