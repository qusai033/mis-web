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
