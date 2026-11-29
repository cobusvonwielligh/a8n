import { useState } from 'react';
import { useCartStore } from '../stores/cart.store';
import { submitCheckout } from '../api/checkout.api';

export function CheckoutForm() {
  const lines = useCartStore((s) => s.lines);
  const clear = useCartStore((s) => s.clear);
  const [address, setAddress] = useState('');
  return <form onSubmit={async (e) => { e.preventDefault(); await submitCheckout(lines, address); clear(); }}><input value={address} onChange={(e) => setAddress(e.target.value)} /></form>;
}
