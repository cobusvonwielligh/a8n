import { z } from 'zod';

export const newCustomerSchema = z.object({ email: z.string().email(), name: z.string().min(1), company: z.string().optional() });
export type NewCustomerInput = z.infer<typeof newCustomerSchema>;
export interface Customer { id: string; email: string; name: string; company?: string }
