import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mountLiveDashboard } from '../src/components/live-dashboard.js';
const require=createRequire(import.meta.url);
const { JSDOM }=require(process.env.JSDOM_PATH || 'jsdom');
const dom=new JSDOM('<main></main>',{url:'https://example.test'});
// jsdom does not implement native dialog close.
dom.window.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');};
globalThis.document=dom.window.document;globalThis.FormData=dom.window.FormData;
const root=document.querySelector('main');
const tick=()=>new Promise(r=>setTimeout(r,0));
const sent=[];let acknowledged=false, failOnce=true;
const api={
 list:async()=>[{deviceId:'node-01',gatewayId:'gw-mock'},{deviceId:'node-02',gatewayId:'gw-mock'}],
 state:async(id)=>({stale:false,sample:{ts:Date.now(),state:{mode:'manual',output:acknowledged && id==='node-01'?'on':'off'}}}),
 command:async(id,body)=>{sent.push({id,body});if(failOnce){failOnce=false;throw new Error('Network lost');}return {cmdId:'command-one',status:'published'};},
 commandStatus:async()=>({cmdId:'command-one',status:acknowledged?'applied':'published'}),
};
const pending=new Map();let cleanup=mountLiveDashboard(root,api,pending);await tick();
root.querySelector('[data-control-device="node-01"] [data-action="set_output"][data-value="on"]').click();await tick();await tick();
assert.match(root.textContent,/Delivery may have occurred/);
root.querySelector('[data-retry]').click();await tick();await tick();
assert.equal(sent.length,2);assert.equal(sent[0].body.requestId,sent[1].body.requestId);assert.equal(sent[0].id,'node-01');
assert.match(root.textContent,/waiting for the node to acknowledge/);
assert.equal(root.querySelector('[data-control-device="node-01"] fieldset').disabled,true);
assert.equal(root.querySelector('[data-control-device="node-02"] fieldset').disabled,false);
assert.match(root.querySelector('.live-device').textContent,/Output: off/);
cleanup();cleanup=mountLiveDashboard(root,api,pending);await tick();assert.equal(pending.get('node-01').cmdId,'command-one');
acknowledged=true;root.querySelector('#reload-live').click();await tick();
assert.match(root.textContent,/Applied — confirmed by the node/);
assert.equal(root.querySelector('[data-control-device="node-01"] fieldset').disabled,false);
const form=root.querySelector('[data-control-device="node-02"] form');form.querySelector('[name="temp"]').value='28';form.querySelector('[name="humidity"]').value='65';form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await tick();await tick();
assert.deepEqual(sent.at(-1).body.params,{tempThresholdC:28,humidityThresholdPct:65});assert.equal(sent.at(-1).id,'node-02');
cleanup();console.log('PASS: isolated controls, ambiguous retry keeps ID, no optimistic output, pending survives route remount, matching acknowledgment, atomic threshold form');

