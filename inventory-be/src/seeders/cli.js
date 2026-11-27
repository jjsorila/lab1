import { createDatabase } from '../config/database.js';
import { defineProduct } from '../models/Product.js';
import { seedProducts } from './seedProducts.js';
const sequelize = createDatabase();
try { const Product = defineProduct(sequelize); await sequelize.sync(); await seedProducts(Product); console.log('Sample catalog seeded without overwriting existing items.'); }
finally { await sequelize.close(); }
