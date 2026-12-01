<script>
  import { services } from './src/client/api.ts';
  import { transport, combineOperations } from './standalone-transport.ts';
  import { createWorkflowController as createTs } from './standalone/svelte/integration.ts';
  import { createWorkflowController as createJs } from './standalone/svelte/integration.mjs';
  import { createCheckout } from './src/client/controllers/checkout.a8n.ts';
  const operation = combineOperations(createCheckout(services), createTs(transport), createJs(transport));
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
