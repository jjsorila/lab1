const money = (value) => `$${Number(value).toFixed(2)}`;
const copies = (stock) => `${stock} ${stock === 1 ? 'copy' : 'copies'}`;
const statuses = { in_stock: 'In Stock', low_stock: 'Low Stock', out_of_stock: 'Out of Stock' };
function preferences(query) {
  const sku = /\bskus?\b/i.test(query);
  const price = /\b(prices?|pricing|costs?|much|cheaper|cheapest|expensive)\b/i.test(query);
  const stock = /\b(stock|copies|units|quantity|quantities|many|left|available|availability|have|carry)\b/i.test(query);
  const details = /\b(details?|information|info|everything)\b/i.test(query) || (!price && !stock && !sku);
  return { sku, price: price || details, stock: stock || details };
}
const identity = (product, fields) => `${product.name}${fields.sku ? ` (SKU: ${product.sku})` : ''}`;
const productLine = (product, fields) => !fields.stock && !fields.price ? `- ${product.name}: ${product.sku}` : `- ${identity(product, fields)}: ${[
  fields.stock ? `${copies(product.stock)} (${statuses[product.status]})` : '',
  fields.price ? `${money(product.price)} per copy` : ''
].filter(Boolean).join(' — ') || `SKU: ${product.sku}`}`;
const missing = (result) => `${result.message}${result.matches?.length ? ` Options: ${result.matches.join(', ')}.` : ''}`;
function lookupReply(product, fields) {
  const name = identity(product, fields);
  if (!fields.stock && !fields.price) return `${product.name}’s SKU is ${product.sku}.`;
  if (!fields.stock) return `${name} costs ${money(product.price)} per copy.`;
  if (product.stock === 0) return `${name} is out of stock (0 copies)${fields.price ? `, priced at ${money(product.price)} per copy` : ''}.`;
  return `We have ${copies(product.stock)} of ${name}${fields.price ? ` at ${money(product.price)} per copy` : ' left'}${product.status === 'low_stock' ? '—it’s running low' : ''}.`;
}
function summaryReply(result, query, fields) {
  const item = (key, metric) => result[key] ? `${identity(result[key], fields)} (${metric === 'stock' ? copies(result[key].stock) : money(result[key].price)})` : 'None';
  const rows = [
    [/\b(products?|games|items)\b/i, `Products: ${result.totalProducts}`],
    [/\b(units|copies|total stock)\b/i, `Total units: ${result.totalUnits}`],
    [/\b(value|worth)\b/i, `Total inventory value: ${money(result.totalInventoryValue)}`],
    [/out[ -]of[ -]stock/i, `Out of Stock: ${result.outOfStockCount} products`],
    [/\b(highest|most)\b.*\b(stock|units|copies)\b/i, `Highest stock: ${item('highestStockItem', 'stock')}`],
    [/\b(lowest|least)\b.*\b(stock|units|copies)\b/i, `Lowest stock: ${item('lowestStockItem', 'stock')}`],
    [/\b(most expensive|highest price)\b/i, `Most expensive: ${item('mostExpensiveItem', 'price')}`],
    [/\b(cheapest|least expensive|lowest price)\b/i, `Cheapest: ${item('cheapestItem', 'price')}`]
  ];
  const full = !query || /\b(summary|overview)\b/i.test(query);
  // Product totals are useful only when a count was requested, not for "which game" rankings.
  const selected = rows.filter(([pattern], index) => pattern.test(query) && (index !== 0 || /\b(total|count|number|how many)\b/i.test(query)));
  const output = full || !selected.length ? rows : selected;
  return `${full || !selected.length ? 'Inventory summary:\n\n' : ''}${output.map(([, text]) => `- ${text}`).join('\n')}`;
}
// Inventory facts are rendered from validated tools, never model-written prose.
export function formatInventoryReply(executed, { query = '' } = {}) {
  const fields = preferences(query);
  const replies = executed.map(({ name, result }) => {
    switch (name) {
      case 'get_product_stock': return result.found ? lookupReply(result.product, fields) : missing(result);
      case 'list_all_inventory':
      case 'list_products': return result.products.length ? `Current catalog:\n\n${result.products.map((product) => productLine(product, fields)).join('\n')}` : 'The internal catalog is empty.';
      case 'get_low_stock_items': return `Low-stock items${result.threshold === undefined ? '' : ` (up to ${result.threshold} units)`}:\n\n${result.products.length ? result.products.map((product) => productLine(product, fields)).join('\n') : 'No games match this threshold.'}`;
      case 'get_inventory_by_status': return `${statuses[result.status]}:\n\n${result.products.length ? result.products.map((product) => productLine(product, fields)).join('\n') : 'No games match this status.'}`;
      case 'compare_inventory_products':
        if (!result.found) return `${result.message}\n\n${result.results.filter((item) => !item.found).map(missing).join('\n')}`;
        if (!fields.stock && !fields.price) return result.products.map((product) => productLine(product, fields)).join('\n');
        return `${result.products.map((product) => productLine(product, fields)).join('\n')}\n\n${result.comparisons.map((pair) => `${pair.productNames.join(' vs ')}:\n${[
          fields.stock ? `- Higher stock: ${pair.higherStock}; stock difference: ${copies(pair.stockDifference)}.` : '',
          fields.price ? `- Lower price: ${pair.lowerPrice}; price difference: ${money(pair.priceDifference)}.` : ''
        ].filter(Boolean).join('\n')}`).join('\n\n')}`;
      case 'get_inventory_summary': return summaryReply(result, query, fields);
      default: return '';
    }
  }).filter(Boolean);
  return [...new Set(replies)].join('\n\n');
}
