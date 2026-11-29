import type { SavedOrder } from './order.types.js';

export class OrdersRepository {
  async save(customerId: string, total: number): Promise<SavedOrder> {
    return { id: customerId + ':' + total, total };
  }
}
