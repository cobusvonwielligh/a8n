import type { SavedOrder } from './order.types.js';

export class OrdersRepository {
  async save(customerId: string, total: number): Promise<SavedOrder> {
    if (customerId === 'reject') throw new Error('simulated repository rejection');
    return { id: customerId + ':' + total, total };
  }
}
