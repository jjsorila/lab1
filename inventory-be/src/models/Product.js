import { DataTypes } from 'sequelize';
export function defineProduct(sequelize) {
  return sequelize.define('Product', {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    sku: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    name: { type: DataTypes.STRING(200), allowNull: false },
    category: { type: DataTypes.STRING(80), allowNull: false },
    price: { type: DataTypes.DECIMAL(10, 2), allowNull: false, validate: { min: 0 } },
    stock: { type: DataTypes.INTEGER, allowNull: false, validate: { min: 0 } },
    lowStockThreshold: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 5, validate: { min: 0 } }
  }, {
    tableName: 'products', indexes: [
      { name: 'idx_products_stock', fields: ['stock'] },
      { name: 'idx_products_category', fields: ['category'] },
      { name: 'idx_products_price', fields: ['price'] },
      { name: 'idx_products_stock_threshold', fields: ['stock', 'lowStockThreshold'] },
      { name: 'idx_products_name', fields: ['name'] }
    ]
  });
}
