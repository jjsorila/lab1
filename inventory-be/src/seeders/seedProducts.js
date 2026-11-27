export const SAMPLE_PRODUCTS = [
  { sku: 'GAME-GTA6', name: 'GTA 6', category: 'Action Adventure', price: 69.99, stock: 3, lowStockThreshold: 5 },
  { sku: 'GAME-ELDEN', name: 'Elden Ring', category: 'Action RPG', price: 59.99, stock: 24, lowStockThreshold: 5 },
  { sku: 'GAME-HOGWARTS', name: 'Hogwarts Legacy', category: 'Action RPG', price: 49.99, stock: 12, lowStockThreshold: 5 },
  { sku: 'GAME-R6', name: 'Rainbow Six', category: 'Tactical Shooter', price: 29.99, stock: 5, lowStockThreshold: 5 },
  { sku: 'GAME-COD', name: 'Call of Duty', category: 'First Person Shooter', price: 69.99, stock: 0, lowStockThreshold: 5 }
];
export async function seedProducts(Product) {
  for (const product of SAMPLE_PRODUCTS) await Product.findOrCreate({ where: { sku: product.sku }, defaults: product });
}
