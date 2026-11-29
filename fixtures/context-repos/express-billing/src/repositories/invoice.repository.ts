import { Pool } from 'pg';
import type { Invoice } from '@/schemas/invoice.schema';

export class InvoiceRepository {
  constructor(private readonly pool: Pool) {}

  async insert(invoice: Omit<Invoice, 'id'>): Promise<Invoice> {
    const result = await this.pool.query('insert into invoices default values returning id');
    return { ...invoice, id: String(result.rows[0].id) };
  }

  async findById(id: string): Promise<Invoice | null> {
    const result = await this.pool.query('select * from invoices where id = $1', [id]);
    return (result.rows[0] as Invoice) ?? null;
  }

  async updateStatus(id: string, status: Invoice['status']): Promise<void> {
    await this.pool.query('update invoices set status = $2 where id = $1', [id, status]);
  }

  async listOverdue(today: Date): Promise<Invoice[]> {
    const result = await this.pool.query('select * from invoices where due_date < $1', [today]);
    return result.rows as Invoice[];
  }
}
