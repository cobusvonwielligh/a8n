import { ProductRepository } from '../repositories/product.repository.js';
import { RedisCache } from '../cache/redis-cache.js';
import type { Product, ProductQuery } from '../schemas/product.schema.js';

export class CatalogService {
  constructor(private readonly products: ProductRepository, private readonly cache: RedisCache) {}

  async browse(filter: ProductQuery): Promise<Product[]> {
    return this.cache.remember('catalog:' + (filter.categoryId ?? 'all'), 60, () => this.products.list(filter));
  }

  async reprice(id: string, priceMinor: number): Promise<void> {
    await this.products.updatePrice(id, priceMinor);
    await this.cache.invalidate('catalog:');
  }
}
