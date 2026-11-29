import { Type, type Static } from '@sinclair/typebox';

export const ProductSchema = Type.Object({ id: Type.String(), title: Type.String(), priceMinor: Type.Integer(), categoryId: Type.String() });
export type Product = Static<typeof ProductSchema>;
export const ProductQuerySchema = Type.Object({ categoryId: Type.Optional(Type.String()), limit: Type.Optional(Type.Integer()) });
export type ProductQuery = Static<typeof ProductQuerySchema>;
