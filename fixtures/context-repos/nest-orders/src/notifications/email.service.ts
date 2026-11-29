import { Injectable } from '@nestjs/common';
import { Order } from '../orders/order.entity.js';

@Injectable()
export class EmailService {
  async sendOrderConfirmation(to: string, order: Order): Promise<void> {
    void to; void order;
  }

  async sendWelcomeEmail(to: string): Promise<void> {
    void to;
  }
}
