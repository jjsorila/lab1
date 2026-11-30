export function createProductService({ productRepository }) {
  const pagination = ({ limit, after } = {}) => {
    if (after !== undefined && (!Number.isSafeInteger(Number(after)) || Number(after) < 0)) throw Object.assign(new Error('after must be a nonnegative integer.'), { status: 400 });
    return { limit, after: Number(after || 0) };
  };
  return {
    list: (options) => productRepository.list(pagination(options)),
    search(name, options) {
      if (typeof name !== 'string' || !name.trim() || name.length > 200) throw Object.assign(new Error('Provide a product name of 1–200 characters.'), { status: 400 });
      return productRepository.search(name.trim(), options);
    },
    byStatus(status, options = {}) {
      const page = pagination(options);
      if (options.threshold !== undefined) {
        const value = options.threshold;
        if (status !== 'low_stock' || !['string', 'number'].includes(typeof value) || String(value).trim() === '' || !Number.isSafeInteger(Number(value)) || Number(value) < 0 || Number(value) > 2147483647) {
          throw Object.assign(new Error('threshold must be a nonnegative integer up to 2147483647 and is only supported for low_stock.'), { status: 400 });
        }
        page.threshold = Number(value);
      }
      return productRepository.byStatus(status, page);
    },
    summary: () => productRepository.summary()
  };
}
