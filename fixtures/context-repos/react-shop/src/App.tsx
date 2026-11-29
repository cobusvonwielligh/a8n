import { ProductList } from './components/ProductList';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutForm } from './components/CheckoutForm';
import { LoginForm } from './components/LoginForm';
import { Footer } from './components/Footer';

export function App() {
  return <main><LoginForm /><ProductList /><CartDrawer /><CheckoutForm /><Footer year={2026} /></main>;
}
