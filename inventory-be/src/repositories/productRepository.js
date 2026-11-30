import { Op, col, where, Transaction } from 'sequelize';
export const PRODUCT_ATTRIBUTES = ['id', 'sku', 'name', 'category', 'price', 'stock', 'lowStockThreshold'];
export const MAX_QUERY_LIMIT = 100;
const dto = (row) => row ? { ...row, price: Number(row.price) } : null;
function boundedLimit(limit = 50) {
  const value = Number(limit);
  return Number.isInteger(value) && value > 0 ? Math.min(value, MAX_QUERY_LIMIT) : 50;
}
export function createProductRepository({ Product }) {
  const read = { attributes: PRODUCT_ATTRIBUTES, raw: true };
  const filters = {
    in_stock: { stock: { [Op.gt]: 0 } },
    low_stock: { [Op.and]: [{ stock: { [Op.gt]: 0 } }, where(col('stock'), Op.lte, col('lowStockThreshold'))] },
    out_of_stock: { stock: { [Op.eq]: 0 } }
  };
  return {
    async list({ limit, after = 0 } = {}) {
      return (await Product.findAll({ ...read, where: { id: { [Op.gt]: after } }, order: [['id', 'ASC']], limit: boundedLimit(limit) })).map(dto);
    },
    async search(name, { limit } = {}) {
      const escaped = name.replace(/[\\%_]/g, '\\$&');
      return (await Product.findAll({ ...read, where: { [Op.or]: [{ name: { [Op.iLike]: `%${escaped}%` } }, { sku: { [Op.iLike]: `%${escaped}%` } }] }, order: [['id', 'ASC']], limit: boundedLimit(limit) })).map(dto);
    },
    async findBySku(sku) { return dto(await Product.findOne({ ...read, where: { sku: { [Op.eq]: sku } } })); },
    async byStatus(status, { limit, after = 0, threshold } = {}) {
      if (!Object.hasOwn(filters, status)) throw Object.assign(new Error('Invalid stock status.'), { status: 400 });
      const filter = status === 'low_stock' && threshold !== undefined
        ? { stock: { [Op.gt]: 0, [Op.lte]: threshold } }
        : filters[status];
      return (await Product.findAll({ ...read, where: { [Op.and]: [filter, { id: { [Op.gt]: after } }] }, order: [['id', 'ASC']], limit: boundedLimit(limit) })).map(dto);
    },
    async summary() {
      // Keyset pages keep every query bounded. One snapshot prevents inconsistent totals.
      return Product.sequelize.transaction({ isolationLevel: Transaction.ISOLATION_LEVELS.REPEATABLE_READ }, async (transaction) => {
        const result = { totalProducts: 0, totalUnits: 0, totalInventoryValue: 0, highestStockItem: null, lowestStockItem: null, mostExpensiveItem: null, cheapestItem: null, outOfStockCount: 0 };
        let after = 0, valueCents = 0;
        while (true) {
          const rows = await Product.findAll({ ...read, transaction, where: { id: { [Op.gt]: after } }, order: [['id', 'ASC']], limit: MAX_QUERY_LIMIT });
          for (const row of rows) {
            const item = dto(row);
            result.totalProducts++;
            result.totalUnits += item.stock;
            valueCents += Math.round(item.price * 100) * item.stock;
            if (item.stock === 0) result.outOfStockCount++;
            for (const [key, field, direction] of [['highestStockItem', 'stock', 1], ['lowestStockItem', 'stock', -1], ['mostExpensiveItem', 'price', 1], ['cheapestItem', 'price', -1]]) {
              if (!result[key] || direction * item[field] > direction * result[key][field]) result[key] = item;
            }
          }
          if (rows.length < MAX_QUERY_LIMIT) break;
          after = rows.at(-1).id;
        }
        result.totalInventoryValue = valueCents / 100;
        return result;
      });
    }
  };
}
