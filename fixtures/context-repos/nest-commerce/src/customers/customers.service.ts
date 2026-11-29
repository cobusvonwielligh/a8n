import { Injectable } from '@nestjs/common';

export interface CustomerProfile { customerId: string; email: string; defaultCardLast4?: string }

@Injectable()
export class CustomersService {
  async findCustomer(customerId: string): Promise<CustomerProfile | null> {
    void customerId;
    return null;
  }

  async updateCustomerCard(customerId: string, last4: string): Promise<CustomerProfile> {
    return { customerId, email: '', defaultCardLast4: last4 };
  }
}
