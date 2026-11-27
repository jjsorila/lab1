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
    byStatus: (status, options) => productRepository.byStatus(status, pagination(options)),
    summary: () => productRepository.summary()
  };
}
