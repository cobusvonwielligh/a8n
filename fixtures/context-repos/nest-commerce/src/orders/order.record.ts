export interface OrderRecord { id: string; customerId: string; totalMinor: number; authorizationId: string; state: 'paid' | 'shipped' }
