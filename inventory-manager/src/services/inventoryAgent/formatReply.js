const money = (value) => `$${Number(value).toFixed(2)}`;
const statuses = { in_stock: 'In Stock', low_stock: 'Low Stock', out_of_stock: 'Out of Stock' };
const statusLabel = (product) => product.status === 'low_stock' ? 'In Stock (Low Stock)' : statuses[product.status];
const productDetails = (product) => `${product.name} (SKU: ${product.sku}): ${product.stock} units — ${money(product.price)} — ${statusLabel(product)}`;
const productLine = (product) => `- ${productDetails(product)}`;
const missing = (result) => `${result.message}${result.matches?.length ? ` Options: ${result.matches.join(', ')}.` : ''}`;
// All inventory facts come from computed tool fields, never generated model prose.
export function formatInventoryReply(executed) {
  return executed.map(({ name, result }) => {
    switch (name) {
      case 'get_product_stock': return result.found ? `${result.product.name} (SKU: ${result.product.sku}) is ${statusLabel(result.product)} with ${result.product.stock} units at ${money(result.product.price)} per unit.` : missing(result);
      case 'list_all_inventory':
      case 'list_products': return result.products.length ? `Current catalog:\n\n${result.products.map(productLine).join('\n')}` : 'The internal catalog is empty.';
      case 'get_low_stock_items': return `Low-stock items${result.threshold === undefined ? '' : ` (up to ${result.threshold} units)`}:\n\n${result.products.length ? result.products.map(productLine).join('\n') : 'No games match this threshold.'}`;
      case 'get_inventory_by_status': return `${statuses[result.status]}:\n\n${result.products.length ? result.products.map(productLine).join('\n') : 'No games match this status.'}`;
      case 'compare_inventory_products':
        if (!result.found) return `${result.message}\n\n${result.results.filter((item) => !item.found).map(missing).join('\n')}`;
        return `${result.products.map(productLine).join('\n')}\n\n${result.comparisons.map((pair) => `${pair.productNames.join(' vs ')}:\n- Higher stock: ${pair.higherStock}; stock difference: ${pair.stockDifference} units.\n- Lower price: ${pair.lowerPrice}; price difference: ${money(pair.priceDifference)}.`).join('\n\n')}`;
      case 'get_inventory_summary':
        return `Inventory summary:\n\n- Products: ${result.totalProducts}\n- Total units: ${result.totalUnits}\n- Total inventory value: ${money(result.totalInventoryValue)}\n- Out of Stock: ${result.outOfStockCount} products\n- Highest stock: ${result.highestStockItem ? `${result.highestStockItem.name} (${result.highestStockItem.stock} units)` : 'None'}\n- Lowest stock: ${result.lowestStockItem ? `${result.lowestStockItem.name} (${result.lowestStockItem.stock} units)` : 'None'}\n- Most expensive: ${result.mostExpensiveItem ? `${result.mostExpensiveItem.name} (${money(result.mostExpensiveItem.price)})` : 'None'}\n- Cheapest: ${result.cheapestItem ? `${result.cheapestItem.name} (${money(result.cheapestItem.price)})` : 'None'}`;
      default: return '';
    }
  }).filter(Boolean).join('\n\n');
}
