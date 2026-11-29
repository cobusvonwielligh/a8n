import type { FastifyPluginAsync } from 'fastify';
import { ProductQuerySchema, type ProductQuery } from '../schemas/product.schema.js';
import { CatalogService } from '../services/catalog.service.js';

export const productRoutes: FastifyPluginAsync<{ catalog?: CatalogService }> = async (app, opts) => {
  app.get<{ Querystring: ProductQuery }>('/', { schema: { querystring: ProductQuerySchema } }, async (req) => opts.catalog!.browse(req.query));
};
