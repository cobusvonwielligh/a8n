import { CreateOrderDto } from './dto/create-order.dto';
import { Order } from './order.entity';

export class OrdersService {
  applyDiscount(amount: number, couponCode?: string): number {
    return couponCode === 'SAVE10' ? amount * 0.9 : amount;
  }

  async complete(input: CreateOrderDto, total: number): Promise<Order> {
    return { id: input.customerId, customerId: input.customerId, total };
  }
}
