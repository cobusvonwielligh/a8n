import { CatalogService } from '../services/catalog.service.js';

export interface SupplierPrice { productId: string; priceMinor: number }

export async function syncSupplierPrices(catalog: CatalogService, prices: SupplierPrice[]): Promise<number> {
  for (const p of prices) await catalog.reprice(p.productId, p.priceMinor);
  return prices.length;
}
