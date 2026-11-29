export interface CheckoutInput { amount: number; customerId: string }
export interface Receipt { id: string; total: number }
export interface CheckoutApi {
  quote: (amount: number) => number;
  submit(customerId: string, total: number): Promise<Receipt>;
}
export const services: { checkout: CheckoutApi } = {
  checkout: {
    quote: amount => amount - 1,
    async submit(customerId, total) {
      if (customerId === 'fail') throw new Error('declined');
      return {id: customerId, total};
    },
  },
};
