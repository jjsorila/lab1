export function createProductController({ productService }) {
  return {
    list: async (req, res) => res.json(await productService.list(req.query)),
    search: async (req, res) => res.json(await productService.search(req.query.name, req.query)),
    byStatus: async (req, res) => res.json(await productService.byStatus(req.params.status, req.query)),
    summary: async (_req, res) => res.json(await productService.summary())
  };
}
