import { createDatabase } from './config/database.js';
import { defineProduct } from './models/Product.js';
import { seedProducts } from './seeders/seedProducts.js';
import { createProductRepository } from './repositories/productRepository.js';
import { createProductService } from './services/productService.js';
import { createApp } from './app.js';
const sequelize = createDatabase();
try {
  const Product = defineProduct(sequelize);
  await sequelize.authenticate();
  await sequelize.sync();
  if (process.env.SEED_ON_START !== 'false') await seedProducts(Product);
  const productService = createProductService({ productRepository: createProductRepository({ Product }) });
  const server = createApp({ productService }).listen(Number(process.env.INVENTORY_BE_PORT || 4001), '127.0.0.1', () => console.log('Inventory backend ready.'));
  const close = () => server.close(async () => { await sequelize.close(); process.exit(); });
  process.on('SIGINT', close); process.on('SIGTERM', close);
} catch (error) { console.error(`Database startup failed: ${error.name}. Check root .env and run npm run setup:db for a fresh database.`); await sequelize.close(); process.exitCode = 1; }
