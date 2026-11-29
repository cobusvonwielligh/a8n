// Hand-written stand-in for a generated Prisma client. The workflow under test
// never reaches a database; tests override PrismaService with a fake.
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

export class PrismaClient {
  readonly order = {
    create: async (args: { data: OrderCreateInput }): Promise<OrderRecord> => {
      throw new Error('No database in this fixture: ' + args.data.customerId);
    },
  };
}
