import { create } from 'zustand';
import type { CartLine, Product } from '../types/product';

interface CartState {
  lines: CartLine[];
  addItem: (product: Product, quantity?: number) => void;
  removeItem: (productId: string) => void;
  clear: () => void;
}

export const useCartStore = create<CartState>()((set) => ({
  lines: [],
  addItem: (product, quantity = 1) => set((s) => ({ lines: [...s.lines, { productId: product.id, quantity, priceCents: product.priceCents }] })),
  removeItem: (productId) => set((s) => ({ lines: s.lines.filter((l) => l.productId !== productId) })),
  clear: () => set({ lines: [] }),
}));

export function cartTotalCents(lines: CartLine[]): number {
  return lines.reduce((sum, l) => sum + l.priceCents * l.quantity, 0);
}
