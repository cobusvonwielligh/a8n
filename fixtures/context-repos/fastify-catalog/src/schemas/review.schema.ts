import { Type, type Static } from '@sinclair/typebox';

export const NewReviewSchema = Type.Object({ productId: Type.String(), rating: Type.Integer({ minimum: 1, maximum: 5 }), body: Type.String() });
export type NewReview = Static<typeof NewReviewSchema>;
export interface Review extends NewReview { id: string; createdAt: string }
