<script>
  import { services } from './src/client/api.ts';
  import { createCheckout } from './src/client/controllers/checkout.ts';
  const operation = createCheckout(services);
  let result = $state('ready');
  async function run(id) {
    result = 'working';
    try {
      const receipt = await operation({amount:20, customerId:id});
      result = receipt.id + ':' + receipt.total;
    } catch (error) {
      result = 'error: ' + error.message;
    }
  }
</script>
<section aria-label="Svelte">
  <h2>Svelte</h2>
  <button onclick={() => run('customer')}>Checkout</button>
  <button onclick={() => run('fail')}>Reject</button>
  <output role="status">{result}</output>
</section>
