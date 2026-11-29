import { Pool } from 'pg';
import type { Customer, NewCustomerInput } from '@/schemas/customer.schema';

export class CustomerRepository {
  constructor(private readonly pool: Pool) {}

  async create(input: NewCustomerInput): Promise<Customer> {
    const result = await this.pool.query('insert into customers default values returning id');
    return { ...input, id: String(result.rows[0].id) };
  }

  async findByEmail(email: string): Promise<Customer | null> {
    const result = await this.pool.query('select * from customers where email = $1', [email]);
    return (result.rows[0] as Customer) ?? null;
  }
}
