import { OrdersRepository } from './orders/orders.repository.js';
import { PricingService } from './pricing/pricing.service.js';

export const services = { orders: new OrdersRepository(), pricing: new PricingService() };
