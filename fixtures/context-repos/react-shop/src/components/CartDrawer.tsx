import { useCartStore, cartTotalCents } from '../stores/cart.store';
import { formatPrice } from '../utils/currency';

export function CartDrawer() {
  const lines = useCartStore((s) => s.lines);
  const removeItem = useCartStore((s) => s.removeItem);
  return <aside>{lines.map((l) => <div key={l.productId} onClick={() => removeItem(l.productId)}>{l.quantity}</div>)}<b>{formatPrice(cartTotalCents(lines))}</b></aside>;
}
