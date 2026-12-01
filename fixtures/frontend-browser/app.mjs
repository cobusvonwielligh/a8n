import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createApp, h, ref } from 'vue';
import { mount } from 'svelte';
import { services } from './src/client/api.ts';
import { transport, combineOperations } from './standalone-transport.ts';
import { useWorkflow as useReactTs } from './standalone/react/integration.ts';
import { useWorkflow as useReactJs } from './standalone/react/integration.mjs';
import { useWorkflow as useVueTs } from './standalone/vue/integration.ts';
import { useWorkflow as useVueJs } from './standalone/vue/integration.mjs';
import { useCheckout as useReactCheckout } from './src/client/hooks/checkout.a8n.ts';
import { useCheckout as useVueCheckout } from './src/client/composables/checkout.a8n.ts';
import Checkout from './checkout.svelte.mjs';

async function run(operation, id, show) {
  show('working');
  try {
    const result = await operation({ amount: 20, customerId: id });
    show(result.id + ':' + result.total);
  } catch (error) {
    show('error: ' + error.message);
  }
}
const el = React.createElement;
function ReactCheckout() {
  const native = useReactCheckout(services);
  const clientTs = useReactTs(transport);
  const clientJs = useReactJs(transport);
  const operation = combineOperations(native, clientTs, clientJs);
  const [result, setResult] = useState('ready');
  return el('section', {'aria-label':'React'},
    el('h2', null, 'React'),
    el('button', {onClick:()=>run(operation,'customer',setResult)}, 'Checkout'),
    el('button', {onClick:()=>run(operation,'fail',setResult)}, 'Reject'),
    el('output', {role:'status'}, result));
}
createRoot(document.getElementById('react')).render(el(ReactCheckout));
createApp({
  setup() {
    const native = useVueCheckout(services);
    const operation = combineOperations(native, useVueTs(transport), useVueJs(transport));
    const result = ref('ready');
    const show = value => { result.value = value; };
    return () => h('section', {'aria-label':'Vue'}, [
      h('h2', 'Vue'),
      h('button', {onClick:()=>run(operation,'customer',show)}, 'Checkout'),
      h('button', {onClick:()=>run(operation,'fail',show)}, 'Reject'),
      h('output', {role:'status'}, result.value),
    ]);
  },
}).mount('#vue');
mount(Checkout, {target:document.getElementById('svelte')});
