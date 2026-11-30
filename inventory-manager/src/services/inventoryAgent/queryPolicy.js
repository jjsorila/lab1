const scopeReply = 'I can only help with this store’s inventory, stock, pricing, and availability.';
const supplierReply = 'I can check this store’s stock and retail prices, but supplier stock and wholesale availability are not available in this inventory system.';
const call = (name, args = {}) => ({ function: { name, arguments: args } });

export function createInventoryQueryPolicyService({ allowSuppliers = false } = {}) {
  return {
    evaluate(query) {
      if (!allowSuppliers && /\b(suppliers?|wholesale|wholesalers?|vendors?)\b/i.test(query)) return { reply: supplierReply };
      const inventoryTopic = /\b(stock|inventory|catalog|sku|prices?|pricing|availability|units|copies|games?|products?|items?)\b/i.test(query);
      const unrelated = /\b(weather|forecast|trivia|capital|president|history|jokes?|recipes?|coding|programming)\b|\bwrite\b.{0,40}\b(code|script|function|poem|essay)\b|\bwhat is\s+\d+\s*[+*/-]\s*\d+/i.test(query);
      if ((unrelated && !inventoryTopic) || /\bwrite\b.{0,40}\b(code|script|function|poem|essay)\b/i.test(query)) return { reply: scopeReply };
      const comparison = /\b(compare|comparison|versus|vs|cheaper)\b|\b(stock|price) difference\b/i.test(query);
      const summary = /\b(summary|overview|totals?|highest|lowest|cheapest|rankings?)\b|\b(most|least)\s+(stock|units|copies|expensive)\b/i.test(query);
      const fullCatalog = /\b(all|every|everything|catalog)\b|\b(list|show|display)\b.{0,30}\b(inventory|games|products|items)\b|\b(what|which)\s+(games|products|items)\b/i.test(query);
      const collection = /\b(which|games|products|items|inventory|catalog|everything)\b/i.test(query);
      const namedStatus = /\b(is|does|has|check)\b.+\b(available|in[ -]stock|out[ -]of[ -]stock|low[ -]stock)\b/i.test(query)
        || (!/^\s*(show|list|get|find|give|what|which|any|at|up|under|below|less|fewer|threshold|low[ -]stock|out[ -]of[ -]stock|in[ -]stock)\b/i.test(query) && /^.+\b(low[ -]stock|out[ -]of[ -]stock|in[ -]stock)[?.!]*$/i.test(query));
      const specific = !comparison && !summary && !collection && (namedStatus || /\bdo you (have|carry)\b|\b(stock|price|pricing|sku|availability)\s+(of|for)\b|\bhow many\b.+\b(copies|units)\b/i.test(query));
      const low = /\blow[ -]stock\b/i.test(query);
      const out = /\bout[ -]of[ -]stock\b/i.test(query);
      const inStock = /\bin[ -]stock\b/i.test(query);
      const thresholdMatch = query.match(/\b(threshold(?:\s+of|\s*[:=])?|at most|up to|under|below|less than|fewer than)\s*(-?\d+(?:\.\d+)?)\b/i);
      let threshold;
      if (low && !specific && thresholdMatch) {
        threshold = Number(thresholdMatch[2]);
        if (!Number.isSafeInteger(threshold) || threshold < 0 || threshold > 2147483647) return { reply: 'Please use a low-stock threshold that is a nonnegative integer up to 2147483647.' };
        if (/^(under|below|less than|fewer than)$/i.test(thresholdMatch[1])) threshold = Math.max(0, threshold - 1);
      }
      let names, requiredToolCalls = [];
      if (comparison) names = ['compare_inventory_products'];
      else if (summary) names = ['get_inventory_summary'];
      else if (specific) names = ['get_product_stock'];
      else if (low || out || inStock) {
        names = [...low ? ['get_low_stock_items'] : [], ...out || inStock ? ['get_inventory_by_status'] : []];
        if (low) requiredToolCalls.push(call('get_low_stock_items', threshold === undefined ? {} : { threshold }));
        if (out) requiredToolCalls.push(call('get_inventory_by_status', { status: 'out_of_stock' }));
        if (inStock) requiredToolCalls.push(call('get_inventory_by_status', { status: 'in_stock' }));
      } else if (fullCatalog) names = ['list_all_inventory', 'list_products'];
      else names = ['get_product_stock'];
      return { names, requiredToolCalls, noToolReply: names.includes('get_product_stock') ? 'Which game or SKU would you like me to check?' : names.includes('compare_inventory_products') ? 'Which games or SKUs would you like to compare?' : scopeReply };
    },
    scopeTools(tools, names, requiredToolCalls = []) {
      const handlers = Object.fromEntries(Object.entries(tools.handlers).filter(([name]) => names.includes(name)));
      const requiredLow = requiredToolCalls.find((call) => call.function.name === 'get_low_stock_items');
      if (requiredLow && handlers.get_low_stock_items) {
        const lowStock = handlers.get_low_stock_items;
        handlers.get_low_stock_items = (_args, context) => lowStock(requiredLow.function.arguments, context);
      }
      return {
        definitions: tools.definitions.filter((definition) => names.includes(definition.function.name)),
        handlers
      };
    }
  };
}
