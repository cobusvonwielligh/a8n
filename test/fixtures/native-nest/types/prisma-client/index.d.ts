// Type-only stub shaped like a generated Prisma client with one model.
export interface OrderRecord {
  id: string;
  customerId: string;
  total: number;
  status: string;
  paymentId: string;
}
export interface OrderCreateInput {
  customerId: string;
  total: number;
  status: string;
  paymentId: string;
}
export declare class PrismaClient {
  $connect(): Promise<void>;
  order: {
    create(args: { data: OrderCreateInput }): Promise<OrderRecord>;
    findUnique(args: { where: { id: string } }): Promise<OrderRecord | null>;
  };
}
