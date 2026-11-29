import type { Invoice } from '@/schemas/invoice.schema';

export function renderInvoicePdf(invoice: Invoice): Uint8Array {
  return new TextEncoder().encode(invoice.id);
}
