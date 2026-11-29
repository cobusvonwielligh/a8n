import { services, type CheckoutInput, type Receipt } from './src/client/api.ts';

// Browser-only fixture transport, never generated into a consumer project.
export async function transport(input: CheckoutInput) {
  const total = services.checkout.quote(input.amount);
  return {status: 200, body: await services.checkout.submit(input.customerId, total)};
}
type ClientOperation = (input: CheckoutInput) => Promise<{status: number; body: unknown}>;
export function combineOperations(native: (input: CheckoutInput) => Promise<Receipt>, clientTs: ClientOperation, clientJs: ClientOperation) {
  return async (input: CheckoutInput): Promise<Receipt> => {
    const results = await Promise.allSettled([native(input), clientTs(input), clientJs(input)]);
    const [original, typed, javascript] = results;
    if (original.status === 'rejected') {
      if (typed.status !== 'rejected' || javascript.status !== 'rejected') throw new Error('Standalone rejection mismatch');
      throw original.reason;
    }
    if (typed.status !== 'fulfilled' || javascript.status !== 'fulfilled') throw new Error('Standalone call failed');
    for (const response of [typed.value, javascript.value]) {
      if (response.status !== 200 || JSON.stringify(response.body) !== JSON.stringify(original.value)) throw new Error('Standalone result mismatch');
    }
    return original.value;
  };
}
