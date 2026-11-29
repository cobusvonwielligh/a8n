import { InvoiceRepository } from '@/repositories/invoice.repository';
import { Mailer } from '@/lib/mailer';
import type { CreateInvoiceInput, Invoice } from '@/schemas/invoice.schema';

export class InvoiceService {
  constructor(private readonly invoices: InvoiceRepository, private readonly mailer: Mailer) {}

  async createInvoice(input: CreateInvoiceInput, customerEmail: string): Promise<Invoice> {
    const totalCents = input.lines.reduce((sum, line) => sum + line.amountCents, 0);
    const invoice = await this.invoices.insert({ customerId: input.customerId, totalCents, status: 'sent', dueDate: input.dueDate });
    await this.mailer.send({ to: customerEmail, subject: 'Invoice ' + invoice.id, text: 'Total ' + totalCents });
    return invoice;
  }

  async markPaid(id: string): Promise<void> {
    await this.invoices.updateStatus(id, 'paid');
  }
}
