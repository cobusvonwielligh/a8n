import test from 'node:test';
import assert from 'node:assert/strict';
import {taggedSourceFile} from '../src/generated-naming.mjs';
import canvas from '../extensions/vscode/canvas.cjs';
import setup from '../extensions/vscode/setup.cjs';
test('generated file names retain directory, role suffix and language, honor measured nearby naming',()=>{
 const index={files:[{path:'src/useCheckout.ts'},{path:'src/priceQuote.ts'},{path:'src/saveOrder.ts'}]};
 assert.equal(taggedSourceFile('src/a8n-bmi-monitor.ts',index),'src/bmiMonitor.a8n.ts');
 assert.equal(taggedSourceFile('src/order.workflow.mjs',{}),'src/order.workflow.a8n.mjs');
 assert.equal(taggedSourceFile('src/order.workflow.a8n.ts',index),'src/order.workflow.a8n.ts');
 assert.equal(taggedSourceFile('src/unrelated.json',index),'src/unrelated.json');
});
test('middle-button pan moves viewBox in both axes, not node coordinates, and resets',()=>{
 const handlers=new Map(),classes=new Set();let box='',captured;
 const viewport={addEventListener:(type,fn)=>handlers.set(type,fn),classList:{add:v=>classes.add(v),remove:v=>classes.delete(v)},setPointerCapture:id=>{captured=id;},hasPointerCapture:id=>captured===id,releasePointerCapture:()=>{captured=undefined;}};
 const surface={parentElement:viewport,setAttribute:(key,value)=>{assert.equal(key,'viewBox');box=value;},getScreenCTM:()=>({inverse:()=>({a:2,b:0,c:0,d:2})})};
 const pan=canvas.bindMiddlePan(surface),event={pointerId:7,button:1,buttons:4,clientX:10,clientY:20,preventDefault(){},stopImmediatePropagation(){}};
 pan.setBounds([0,0,820,600]);handlers.get('pointerdown')({...event,button:0});assert.equal(pan.isPanning(),false);
 handlers.get('pointerdown')(event);assert.equal(pan.isPanning(),true);handlers.get('pointermove')({...event,clientX:30,clientY:5});assert.equal(box,'-40 30 820 600');
 handlers.get('pointerup')({...event,buttons:0});assert.equal(pan.isPanning(),false);assert.equal(classes.has('panning'),false);
 pan.setBounds([10,20,820,600]);assert.equal(box,'-30 50 820 600');pan.reset();assert.equal(box,'10 20 820 600');
});
test('automatic source opens never replace a visible canvas group',()=>{
 const columns={One:1,Two:2,Beside:-2},groups={all:[{viewColumn:1},{viewColumn:2}],activeTabGroup:{viewColumn:2}},panels=[{visible:true,viewColumn:2}];
 assert.equal(setup.studioCodeColumn(groups,columns,panels),1);
 assert.equal(setup.studioCodeColumn(groups,columns,[...panels,{visible:true,viewColumn:1}]),undefined);
 assert.equal(setup.studioCodeColumn(groups,columns,[...panels,{visible:true,viewColumn:1}],{explicit:true}),-2);
 assert.equal(setup.studioCodeColumn(groups,columns,[]),2);
});

test('workflow canvas reopens reuse the canonical panel and route refresh through its queue',async()=>{
 const {readFile}=await import('node:fs/promises');
 const host=await readFile(new URL('../extensions/vscode/extension.cjs',import.meta.url),'utf8');
 assert.ok(host.includes('f=await contained(f);\n    const existing=workflowCanvases.get(f);'));
 assert.ok(host.includes('if(existing){await existing.reveal(openRun);return;}'));
 assert.ok(host.includes('workflowCanvases.set(f,entry)'));
 assert.ok(host.includes('if(workflowCanvases.get(f)===entry)workflowCanvases.delete(f)'));
});
