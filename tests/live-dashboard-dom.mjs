import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mountLiveDashboard } from '../src/components/live-dashboard.js';
const require=createRequire(import.meta.url);
const { JSDOM }=require(process.env.JSDOM_PATH || 'jsdom');
const dom=new JSDOM('<main></main>');globalThis.document=dom.window.document;
const root=document.querySelector('main');
const tick=()=>new Promise(r=>setTimeout(r,0));
let fail=false;
let cleanup=mountLiveDashboard(root,{
 list:async()=>{if(fail)throw Object.assign(new Error('Sign in again'),{status:401});return [{deviceId:'node-01',gatewayId:'gw-mock'}];},
 state:async()=>({stale:true,reason:'old_reading',sample:{ts:100,readings:{temperatureC:23.6,humidityPct:45}}})
});
await tick();assert.match(root.textContent,/STALE READING/);assert.match(root.textContent,/23.6/);
fail=true;root.querySelector('#reload-live').click();await tick();
assert.equal(root.querySelector('#live-cards').children.length,0);assert.match(root.textContent,/Sign in again/);
cleanup();
let resolve;
cleanup=mountLiveDashboard(root,{list:()=>new Promise(r=>resolve=r),state:async()=>({})});
cleanup();root.textContent='Different route';resolve([]);await tick();assert.equal(root.textContent,'Different route');
console.log('PASS: stale records, unauthorized refresh clears data, disposed request cannot repaint route');

let temperature=21, rejectRefresh=false, resolveRefresh;
const activeSample=()=>({sample:{ts:Date.now(),gatewayId:'gw-01',source:'live',readings:{temperatureC:temperature,humidityPct:45},state:{mode:'auto',output:'off',settings:{tempThresholdC:26,humidityThresholdPct:60}}}});
let stateCall=0;
cleanup=mountLiveDashboard(root,{
 list:async()=>{if(rejectRefresh)throw new Error('Offline');return [{deviceId:'node-01',gatewayId:'gw-01'}];},
 state:()=>++stateCall===2?new Promise(r=>resolveRefresh=r):Promise.resolve(activeSample())
});
await tick();
const card=root.querySelector('[data-node]');
const dialog=card.querySelector('dialog');
dialog.setAttribute('open','');
const input=dialog.querySelector('input');
input.value='33';input.focus();
root.querySelector('#reload-live').click();
await tick();
assert.equal(root.querySelector('[data-node]'),card);
temperature=24;resolveRefresh(activeSample());await tick();
assert.equal(root.querySelector('[data-node]'),card);
assert.equal(document.activeElement,input);assert.equal(input.value,'33');assert.equal(dialog.open,true);
assert.match(card.textContent,/24\.0 °C/);
rejectRefresh=true;root.querySelector('#reload-live').click();await tick();
assert.equal(root.querySelector('[data-node]'),card);
assert.match(card.textContent,/UNAVAILABLE/);assert.equal(card.querySelector('fieldset').disabled,true);
cleanup();
