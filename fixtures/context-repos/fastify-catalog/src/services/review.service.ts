import { ReviewRepository } from '../repositories/review.repository.js';
import type { NewReview, Review } from '../schemas/review.schema.js';

export class ReviewService {
  constructor(private readonly reviews: ReviewRepository) {}

  async submit(review: NewReview): Promise<Review> {
    return this.reviews.insert(review);
  }

  async averageRating(productId: string): Promise<number> {
    const all = await this.reviews.forProduct(productId);
    return all.length ? all.reduce((s, r) => s + r.rating, 0) / all.length : 0;
  }
}
