import { InvoiceRepository } from '@/repositories/invoice.repository';
import { Mailer } from '@/lib/mailer';

export async function sendOverdueReminders(invoices: InvoiceRepository, mailer: Mailer, today: Date): Promise<number> {
  const overdue = await invoices.listOverdue(today);
  for (const invoice of overdue) await mailer.send({ to: invoice.customerId, subject: 'Overdue invoice', text: invoice.id });
  return overdue.length;
}
