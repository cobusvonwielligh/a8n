import { query } from '../db/pool.js';
import type { NewReview, Review } from '../schemas/review.schema.js';

export class ReviewRepository {
  async insert(review: NewReview): Promise<Review> {
    const rows = await query<Review>('insert into reviews (product_id, rating, body) values ($1, $2, $3) returning *', [review.productId, review.rating, review.body]);
    return rows[0];
  }

  async forProduct(productId: string): Promise<Review[]> {
    return query<Review>('select * from reviews where product_id = $1', [productId]);
  }
}
