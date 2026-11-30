const definition = (name, description, properties = {}, required = []) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required, additionalProperties: false } } });
export const inventoryToolDefinitions = [
  definition('get_product_stock', 'Look up one game by name or SKU before answering any specific item question. Returns SKU, stock, unit price, and status; ambiguous matches need clarification.', { productName: { type: 'string', description: 'Game title or SKU, for example GTA 6 or GAME-GTA6.' } }, ['productName']),
  definition('list_all_inventory', 'List every item in the internal store inventory, including SKU, stock, unit price, and status. Only for an explicitly requested full catalog.'),
  definition('list_products', 'Compatibility alias for list_all_inventory. Only for an explicitly requested full catalog.'),
  definition('get_low_stock_items', 'List positive-stock games at or below their per-item low-stock threshold, or an optional nonnegative integer threshold override. Zero stock belongs to out_of_stock.', { threshold: { type: 'integer', minimum: 0, maximum: 2147483647 } }),
  definition('get_inventory_by_status', 'List games matching a stock status. For multiple statuses call this once per status.', { status: { type: 'string', enum: ['in_stock', 'low_stock', 'out_of_stock'] } }, ['status']),
  definition('compare_inventory_products', 'Compare two or more distinct games using names or SKUs, including mixed identifiers. Returns precomputed stock and price differences and winners.', { productNames: { type: 'array', minItems: 2, maxItems: 10, items: { type: 'string' } } }, ['productNames']),
  definition('get_inventory_summary', 'Inventory totals and rankings: total units, inventory value, highest/lowest stock, most/least expensive, out-of-stock count.')
];
const withStatus = (item) => ({ ...item, status: item.stock === 0 ? 'out_of_stock' : item.stock <= item.lowStockThreshold ? 'low_stock' : 'in_stock' });
const invalid = (message) => { throw new Error(message); };
function validateProduct(item) {
  if (!item || typeof item.name !== 'string' || !item.name.trim() || typeof item.sku !== 'string' || !item.sku.trim() || !Number.isFinite(item.price) || item.price < 0 || !Number.isSafeInteger(item.stock) || item.stock < 0 || !Number.isSafeInteger(item.lowStockThreshold) || item.lowStockThreshold < 0) invalid('Live inventory data is unavailable or incomplete.');
  return item;
}
function products(items) {
  if (!Array.isArray(items)) invalid('Live inventory data is unavailable or incomplete.');
  return items.map((item) => withStatus(validateProduct(item)));
}
function nameArgument(name) {
  if (typeof name !== 'string' || !name.trim() || name.length > 200) invalid('productName must contain 1–200 characters.');
  return name.trim();
}
export function createInventoryTools({ inventoryClient }) {
  async function lookup(name, signal) {
    name = nameArgument(name);
    const matches = products(await inventoryClient.search(name, signal));
    const normalized = name.toLowerCase();
    const exactNames = matches.filter((item) => item.name.toLowerCase() === normalized);
    const exact = matches.find((item) => item.sku.toLowerCase() === normalized) || (exactNames.length === 1 ? exactNames[0] : undefined);
    if (exact || matches.length === 1) return { found: true, product: withStatus(exact || matches[0]) };
    return matches.length ? { found: false, ambiguous: true, message: `Multiple games match ${name}. Which product do you mean?`, matches: matches.map((item) => `${item.name} (SKU: ${item.sku})`) }
      : { found: false, message: `${name} is not found in the inventory database.` };
  }
  const listAll = async (_args, { signal }) => ({ products: products(await inventoryClient.list(signal)) });
  const handlers = {
    get_product_stock: ({ productName }, { signal }) => lookup(productName, signal),
    list_all_inventory: listAll,
    list_products: listAll,
    get_low_stock_items: async ({ threshold }, { signal }) => {
      if (threshold !== undefined && (!Number.isSafeInteger(threshold) || threshold < 0 || threshold > 2147483647)) invalid('threshold must be a nonnegative integer up to 2147483647.');
      return { status: 'low_stock', ...(threshold === undefined ? {} : { threshold }), products: products(await inventoryClient.byStatus('low_stock', signal, threshold)) };
    },
    get_inventory_by_status: async ({ status }, { signal }) => {
      if (!['in_stock', 'low_stock', 'out_of_stock'].includes(status)) invalid('Invalid stock status.');
      return { status, products: products(await inventoryClient.byStatus(status, signal)) };
    },
    compare_inventory_products: async ({ productNames }, { signal }) => {
      if (!Array.isArray(productNames) || productNames.length < 2 || productNames.length > 10) invalid('Compare between 2 and 10 products.');
      const names = productNames.map(nameArgument);
      if (new Set(names.map((name) => name.toLowerCase())).size !== names.length) invalid('Choose distinct products to compare.');
      const results = await Promise.all(names.map((name) => lookup(name, signal)));
      if (results.some((result) => !result.found)) return { found: false, message: 'Comparison incomplete. Resolve missing or ambiguous games first.', results };
      const products = results.map((result) => result.product);
      if (new Set(products.map((product) => product.sku.toLowerCase())).size !== products.length) invalid('Choose distinct products to compare; names and SKUs may refer to the same game.');
      const comparisons = [];
      for (let i = 0; i < products.length; i++) for (let j = i + 1; j < products.length; j++) {
        const a = products[i], b = products[j];
        comparisons.push({ productNames: [a.name, b.name], higherStock: a.stock === b.stock ? 'tie' : a.stock > b.stock ? a.name : b.name,
          lowerPrice: a.price === b.price ? 'tie' : a.price < b.price ? a.name : b.name,
          stockDifference: Math.abs(a.stock - b.stock), priceDifference: Math.abs(Math.round(a.price * 100) - Math.round(b.price * 100)) / 100 });
      }
      return { found: true, products, comparisons };
    },
    get_inventory_summary: async (_args, { signal }) => {
      const result = await inventoryClient.summary(signal);
      if (!result || !['totalProducts', 'totalUnits', 'outOfStockCount'].every((key) => Number.isSafeInteger(result[key]) && result[key] >= 0) || !Number.isFinite(result.totalInventoryValue) || result.totalInventoryValue < 0) invalid('Live inventory data is unavailable or incomplete.');
      for (const key of ['highestStockItem', 'lowestStockItem', 'mostExpensiveItem', 'cheapestItem']) {
        if (result.totalProducts === 0 && result[key] === null) continue;
        validateProduct(result[key]);
      }
      return result;
    }
  };
  return { definitions: inventoryToolDefinitions, handlers };
}
