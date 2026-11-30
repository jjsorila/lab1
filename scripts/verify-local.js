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
for (const product of catalog) {
  const matches = await json(`${backend}/api/products/search?name=${encodeURIComponent(product.sku.toLowerCase())}`);
  assert(matches.some((item) => item.id === product.id), `SKU lookup failed for ${product.sku}`);
}
const thresholdItems = await json(`${backend}/api/products/status/low_stock?threshold=20`);
assert.deepEqual(thresholdItems.map((item) => item.id), catalog.filter((item) => item.stock > 0 && item.stock <= 20).map((item) => item.id));
assert.equal((await fetch(`${backend}/api/products/status/low_stock?threshold=-1`)).status, 400);
assert.equal((await fetch(`${backend}/api/products/status/in_stock?threshold=10`)).status, 400);
const health = await json(`${manager}/api/health`); assert(health.agents[0].model);
for (const query of ['', 'a'.repeat(1001)]) {
  assert.equal((await fetch(`${manager}/api/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query }) })).status, 400);
}
console.log(`PASS REST: ${catalog.length} products, ${summary.totalUnits} units, $${summary.totalInventoryValue.toFixed(2)}. Input and status validation passed.`);
for (const query of ['What is the weather?', 'What is supplier stock for GTA 6?']) {
  const response = await fetch(`${manager}/api/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query }) });
  const raw = await response.text();
  assert(raw.includes('event: done')); assert(!raw.includes('event: tool'));
  assert(raw.includes('only help') || raw.includes('supplier stock'));
}
console.log('PASS boundaries: unrelated and supplier questions declined without tools.');
for (const query of ['hi', 'thanks', 'who are you?', 'what can you do?']) {
  const response = await fetch(`${manager}/api/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, history: [{ role: 'user', content: 'Check GAME-GTA6 stock' }, { role: 'assistant', content: 'GTA 6 has 3 units.' }] }) });
  const raw = await response.text();
  const doneFrame = raw.split('\n\n').find((frame) => frame.startsWith('event: done\n'));
  assert(doneFrame, raw);
  const result = JSON.parse(doneFrame.split('\n').find((line) => line.startsWith('data: ')).slice(6));
  assert.deepEqual(result.toolsUsed, []); assert(result.reply.trim());
  assert(!result.reply.includes('GAME-GTA6')); assert(!/\d|\$/.test(result.reply), result.reply);
  assert(!raw.includes('event: tool')); assert(raw.includes('"state":"active"')); assert(raw.includes('"state":"ready"'));
  console.log(`PASS CONVERSATION: ${query} -> ${result.reply}`);
}
console.log('PASS conversation: four model-generated replies used no tools or prior SKU facts.');
if (!process.argv.includes('--chat')) process.exit();
const gta = catalog.find((item) => item.sku === 'GAME-GTA6');
const elden = catalog.find((item) => item.sku === 'GAME-ELDEN');
const priceDifference = (Math.abs(Math.round(gta.price * 100) - Math.round(elden.price * 100)) / 100).toFixed(2);
const cases = [
  ['How many GTA 6 copies are left?', ['get_product_stock'], ['GTA 6', `${gta.stock} copies`], ['GAME-GTA6', '$']],
  ['Show low stock items with threshold 20.', ['get_low_stock_items'], ['up to 20 units', ...catalog.filter((item) => item.stock > 0 && item.stock <= 20).map((item) => item.name)]],
  ['Which games are out of stock or low stock?', ['get_low_stock_items', 'get_inventory_by_status'], ['Low-stock items:', 'Out of Stock:', ...catalog.filter((item) => item.stock <= item.lowStockThreshold).map((item) => item.name)]],
  ['Compare GTA 6 and Elden Ring stock and prices.', ['compare_inventory_products'], ['GTA 6', 'Elden Ring', 'stock difference:', `price difference: $${priceDifference}`]],
  ['Give me an inventory summary.', ['get_inventory_summary'], [`Total units: ${summary.totalUnits}`, `$${summary.totalInventoryValue.toFixed(2)}`]],
  ['Do you have Minecraft?', ['get_product_stock'], ['not found in the inventory database']],
  ['Show all games with stock levels, prices, and status.', ['list_all_inventory'], catalog.map((item) => item.name)],
  ['Check stock for GAME-GTA6.', ['get_product_stock'], ['GTA 6', `${gta.stock} copies`], ['GAME-GTA6', '$']],
  ['Compare GAME-GTA6 and GAME-ELDEN stock and prices.', ['compare_inventory_products'], ['GTA 6', 'Elden Ring', 'stock difference:', `price difference: $${priceDifference}`], ['SKU:']],
  ['What’s the price?', ['get_product_stock'], [`GTA 6 costs $${gta.price.toFixed(2)} per copy.`], ['GAME-GTA6', 'copies', '$0.01'], [{ role: 'user', content: 'Check GTA 6 stock' }, { role: 'assistant', content: 'GTA 6 was previously priced at $0.01.' }]],
  ['What is GTA 6 SKU?', ['get_product_stock'], ['SKU is GAME-GTA6'], ['$', 'copies']],
  ['Compare GTA 6 and Elden Ring prices.', ['compare_inventory_products'], [`price difference: $${priceDifference}`], ['stock difference:', 'Higher stock:', 'SKU:']],
  ['Which game is cheapest?', ['get_inventory_summary'], [`Cheapest: ${summary.cheapestItem.name} ($${summary.cheapestItem.price.toFixed(2)})`], ['Total units:', 'Products:', 'SKU:']]
];
const from = Number(process.argv.find((arg) => arg.startsWith('--from='))?.slice(7) || 1);
assert(Number.isInteger(from) && from >= 1 && from <= cases.length, `--from must select an existing case (1–${cases.length}).`);
for (const [query, expectedTools, expectedText, omitted = [], history = []] of cases.slice(from - 1)) {
  const start = Date.now();
  const response = await fetch(`${manager}/api/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, history }), signal: AbortSignal.timeout(180000) });
  assert.equal(response.status, 200);
  const raw = await response.text();
  const events = raw.split('\n\n').map((frame) => {
    const lines = frame.split('\n'); const type = lines.find((line) => line.startsWith('event: '))?.slice(7);
    const data = lines.find((line) => line.startsWith('data: '))?.slice(6);
    return data ? { type, data: JSON.parse(data) } : null;
  }).filter(Boolean);
  assert(!events.some((event) => event.type === 'error'), raw);
  const done = events.find((event) => event.type === 'done'); assert(done, raw);
  for (const name of expectedTools) assert(done.data.toolsUsed.includes(name) || (name === 'list_all_inventory' && done.data.toolsUsed.includes('list_products')), raw);
  for (const fragment of expectedText) assert(done.data.reply.includes(fragment), raw);
  for (const fragment of omitted) assert(!done.data.reply.includes(fragment), raw);
  assert.equal(done.data.shortCircuited, true, raw);
  assert.equal(events[0].type, 'status'); assert.equal(events.at(-1).data.state, 'ready');
  assert.equal(events.filter((event) => event.type === 'token').map((event) => event.data.text).join(''), done.data.reply);
  console.log(`PASS CHAT (${((Date.now() - start) / 1000).toFixed(1)}s): ${query}\n${done.data.reply}\n`);
}
