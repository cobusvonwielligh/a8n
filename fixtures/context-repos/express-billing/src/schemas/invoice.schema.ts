import { z } from 'zod';

export const invoiceLineSchema = z.object({ description: z.string(), amountCents: z.number().int().positive() });
export const createInvoiceSchema = z.object({ customerId: z.string().uuid(), lines: z.array(invoiceLineSchema).min(1), dueDate: z.coerce.date() });
export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;
export interface Invoice { id: string; customerId: string; totalCents: number; status: 'draft' | 'sent' | 'paid'; dueDate: Date }
