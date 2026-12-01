import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {useSaveBmi} from './src/client/hooks/save-bmi.a8n.ts';

const el = React.createElement;
const port = new URL(location.href).searchParams.get('port');
const api = {async saveBmi(input) {
  const response = await fetch('http://127.0.0.1:' + port + '/', {method:'POST',body:JSON.stringify(input)});
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}};
function App() {
  const [record,setRecord] = useState(null);
  const [status,setStatus] = useState('ready');
  const save = useSaveBmi({api,store:{setRecord}});
  async function run(bmi) {
    setStatus('working');
    try { const result = await save({bmi}); setStatus('saved:'+result.id); }
    catch(error) { setStatus('error: '+error.message); }
  }
  return el('main',null,
    el('button',{onClick:()=>run(23.4)},'Save BMI'),
    el('button',{onClick:()=>run(-1)},'Reject BMI'),
    el('output',{role:'status'},status),
    el('div',{id:'stored'},record?record.id+':'+record.bmi:'empty'));
}
createRoot(document.getElementById('root')).render(el(App));
