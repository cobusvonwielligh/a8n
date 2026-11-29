import { Router } from 'express';
import { newCustomerSchema } from '@/schemas/customer.schema';
import { CustomerService } from '@/services/customer.service';

export const customerRouter = Router();
let service: CustomerService;
export function bindCustomerService(s: CustomerService) { service = s; }

customerRouter.post('/', async (req, res) => {
  const body = newCustomerSchema.safeParse(req.body);
  if (!body.success) return res.status(400).json(body.error.flatten());
  res.status(201).json(await service.register(body.data));
});
