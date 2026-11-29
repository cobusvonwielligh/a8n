import { query } from '../db/pool.js';
import type { Product, ProductQuery } from '../schemas/product.schema.js';

export class ProductRepository {
  async list(filter: ProductQuery): Promise<Product[]> {
    return query<Product>('select * from products where ($1::text is null or category_id = $1) limit $2', [filter.categoryId ?? null, filter.limit ?? 50]);
  }

  async byId(id: string): Promise<Product | null> {
    const rows = await query<Product>('select * from products where id = $1', [id]);
    return rows[0] ?? null;
  }

  async updatePrice(id: string, priceMinor: number): Promise<void> {
    await query('update products set price_minor = $2 where id = $1', [id, priceMinor]);
  }
}
