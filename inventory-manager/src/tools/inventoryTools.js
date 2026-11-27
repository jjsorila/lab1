const definition = (name, description, properties = {}, required = []) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required, additionalProperties: false } } });
export const inventoryToolDefinitions = [
  definition('get_product_stock', 'Look up one game by name. Returns stock, price, and status; ambiguous names need clarification.', { productName: { type: 'string' } }, ['productName']),
  definition('list_products', 'List the complete internal game catalog, stock levels and prices.'),
  definition('get_inventory_by_status', 'List games matching a stock status. For multiple statuses call this once per status.', { status: { type: 'string', enum: ['in_stock', 'low_stock', 'out_of_stock'] } }, ['status']),
  definition('compare_inventory_products', 'Compare two or more named games. Returns precomputed stock and price differences and winners.', { productNames: { type: 'array', minItems: 2, maxItems: 10, items: { type: 'string' } } }, ['productNames']),
  definition('get_inventory_summary', 'Inventory totals and rankings: total units, inventory value, highest/lowest stock, most/least expensive, out-of-stock count.')
];
const withStatus = (item) => ({ ...item, status: item.stock === 0 ? 'out_of_stock' : item.stock <= item.lowStockThreshold ? 'low_stock' : 'in_stock' });
const invalid = (message) => { throw new Error(message); };
function nameArgument(name) {
  if (typeof name !== 'string' || !name.trim() || name.length > 200) invalid('productName must contain 1–200 characters.');
  return name.trim();
}
export function createInventoryTools({ inventoryClient }) {
  async function lookup(name, signal) {
    name = nameArgument(name);
    const matches = await inventoryClient.search(name, signal);
    const exact = matches.find((item) => item.name.toLowerCase() === name.toLowerCase());
    if (exact || matches.length === 1) return { found: true, product: withStatus(exact || matches[0]) };
    return matches.length ? { found: false, ambiguous: true, message: `Multiple games match ${name}. Please specify a full name.`, matches: matches.map((item) => item.name) }
      : { found: false, message: `${name} is not in the internal catalog.` };
  }
  const handlers = {
    get_product_stock: ({ productName }, { signal }) => lookup(productName, signal),
    list_products: async (_args, { signal }) => ({ products: (await inventoryClient.list(signal)).map(withStatus) }),
    get_inventory_by_status: async ({ status }, { signal }) => {
      if (!['in_stock', 'low_stock', 'out_of_stock'].includes(status)) invalid('Invalid stock status.');
      return { status, products: (await inventoryClient.byStatus(status, signal)).map(withStatus) };
    },
    compare_inventory_products: async ({ productNames }, { signal }) => {
      if (!Array.isArray(productNames) || productNames.length < 2 || productNames.length > 10) invalid('Compare between 2 and 10 products.');
      const names = productNames.map(nameArgument);
      if (new Set(names.map((name) => name.toLowerCase())).size !== names.length) invalid('Choose distinct products to compare.');
      const results = await Promise.all(names.map((name) => lookup(name, signal)));
      if (results.some((result) => !result.found)) return { found: false, message: 'Comparison incomplete. Resolve missing or ambiguous games first.', results };
      const products = results.map((result) => result.product);
      const comparisons = [];
      for (let i = 0; i < products.length; i++) for (let j = i + 1; j < products.length; j++) {
        const a = products[i], b = products[j];
        comparisons.push({ productNames: [a.name, b.name], higherStock: a.stock === b.stock ? 'tie' : a.stock > b.stock ? a.name : b.name,
          lowerPrice: a.price === b.price ? 'tie' : a.price < b.price ? a.name : b.name,
          stockDifference: Math.abs(a.stock - b.stock), priceDifference: Math.abs(Math.round(a.price * 100) - Math.round(b.price * 100)) / 100 });
      }
      return { found: true, products, comparisons };
    },
    get_inventory_summary: (_args, { signal }) => inventoryClient.summary(signal)
  };
  return { definitions: inventoryToolDefinitions, handlers };
}
