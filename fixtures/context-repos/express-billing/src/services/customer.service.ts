import { CustomerRepository } from '@/repositories/customer.repository';
import type { Customer, NewCustomerInput } from '@/schemas/customer.schema';

export class CustomerService {
  constructor(private readonly customers: CustomerRepository) {}

  async register(input: NewCustomerInput): Promise<Customer> {
    return this.customers.create(input);
  }

  async lookupByEmail(email: string): Promise<Customer | null> {
    return this.customers.findByEmail(email);
  }
}
