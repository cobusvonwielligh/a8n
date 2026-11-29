export interface Product { id: string; title: string; priceCents: number; imageUrl: string }
export interface CartLine { productId: string; quantity: number; priceCents: number }
