import type { FastifyPluginAsync } from 'fastify';
import { NewReviewSchema, type NewReview } from '../schemas/review.schema.js';
import { ReviewService } from '../services/review.service.js';

export const reviewRoutes: FastifyPluginAsync<{ reviews?: ReviewService }> = async (app, opts) => {
  app.post<{ Body: NewReview }>('/', { schema: { body: NewReviewSchema } }, async (req, reply) => reply.code(201).send(await opts.reviews!.submit(req.body)));
};
