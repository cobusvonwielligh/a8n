import { Injectable } from '@nestjs/common';

@Injectable()
export class EmailService {
  async sendOrderConfirmation(email: string, orderId: string): Promise<boolean> {
    return email.includes('@') && orderId.length > 0;
  }
}
