import { Router } from 'express';
import { createInvoiceSchema } from '@/schemas/invoice.schema';
import { InvoiceService } from '@/services/invoice.service';
import { requireAuth } from '@/middleware/auth';

export const invoiceRouter = Router();
let service: InvoiceService;
export function bindInvoiceService(s: InvoiceService) { service = s; }

invoiceRouter.post('/', requireAuth, async (req, res) => {
  const input = createInvoiceSchema.parse(req.body);
  res.status(201).json(await service.createInvoice(input, String(req.headers['x-customer-email'])));
});
invoiceRouter.post('/:id/paid', requireAuth, async (req, res) => {
  await service.markPaid(req.params.id);
  res.status(204).end();
});
