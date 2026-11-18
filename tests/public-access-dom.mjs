import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mountLiveDashboard } from '../src/components/live-dashboard.js';
import { mountAssistant } from '../src/components/assistant.js';
import { mountPublicPreview } from '../src/components/public-preview.js';
const {JSDOM}=createRequire(import.meta.url)(process.env.JSDOM_PATH || 'jsdom');
const dom=new JSDOM('<main></main>');
globalThis.document=dom.window.document;
globalThis.window=dom.window;
window.confirm=()=>true;
const root=document.querySelector('main');
const tick=()=>new Promise(r=>setTimeout(r,0));
const row={deviceId:'node-01',gatewayId:'gw-01',stale:false,sample:{ts:Date.now(),source:'live',gatewayId:'gw-01',readings:{temperatureC:24.5}}};
let owns=true, removed=0, lists=0, chats=0, signedIn=false;
const api={publicReadings:async()=>[row], list:async()=>{lists++;return owns?[row]:[];},
  state:async()=>({...row,sample:{...row.sample,state:{mode:'manual',output:'on'}}}),
  remove:async()=>{removed++;owns=false;},
  ask:async()=>{chats++;return {answer:'Answer',sources:[],retrievedAt:Date.now()};}};
let dispose=mountPublicPreview(root,api);
await tick();assert.match(root.textContent,/24\.5 °C/);dispose();
dispose=mountLiveDashboard(root,api,new Map(),false);
await tick();assert.equal(lists,0);
assert.equal(root.querySelector('[data-access]').dataset.access,'public');
assert.equal(root.querySelector('[data-remove]').hidden,true);assert.equal(root.querySelector('fieldset').disabled,true);
dispose();
dispose=mountLiveDashboard(root,api,new Map(),true);
await tick();assert.equal(root.querySelector('[data-access]').dataset.access,'owner');
const ownerCard=root.querySelector('[data-access]');ownerCard.querySelector('dialog').setAttribute('open','');
root.querySelector('[data-remove]').click();await tick();
assert.equal(removed,1);assert.equal(root.querySelector('[data-access]').dataset.access,'public');
assert.equal(root.querySelector('dialog').open,false);
assert.match(root.textContent,/removed from your account/);
dispose();
const assistant=mountAssistant(api,()=>signedIn);
assistant.open();assert.equal(document.querySelector('.assistant-form').hidden,true);
document.querySelector('.assistant-prompts button').click();assert.equal(chats,0);
signedIn=true;document.dispatchEvent(new window.CustomEvent('accountchange',{detail:{signedIn}}));
document.querySelector('.assistant-prompts button').click();await tick();assert.equal(chats,1);
console.log('PASS: public overview without session, owner-only actions, removal preserves public reading, signed-in chat');
