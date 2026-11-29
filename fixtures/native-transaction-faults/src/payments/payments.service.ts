import { PaymentReceipt } from '../orders/order.entity';

export class PaymentsService {
  async charge(amount: number): Promise<PaymentReceipt> {
    return { id: String(amount) };
  }
}
