import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readingCard} from '../src/components/live-dashboard.js';
test('production shell does not load a simulation or advertise fabricated home readings',()=>{
 const main=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.doesNotMatch(main,/createDemoStore|data-hero-temp|store\.tick/);
 assert.doesNotMatch(html,/Simulator|EC2 mock|Explore a demo/);
});
test('unavailable state never shows enabled live controls or made-up threshold defaults',()=>{
 const html=readingCard({deviceId:'node-01',gatewayId:'gw-01'},{error:'Unavailable <script>'});
 assert.match(html,/UNAVAILABLE/);assert.match(html,/<fieldset disabled>/);
 assert.match(html,/value="" required/);assert.doesNotMatch(html,/<script>|26°C|60%/);
});
test('current-card charts preserve gaps between measured timestamps',()=>{
 const now=Date.now(), point=ts=>({ts,gatewayId:'gw-01',source:'live',readings:{temperatureC:22}});
 const html=readingCard({deviceId:'node-01',gatewayId:'gw-01'},{stale:false,sample:point(now)},null,[point(now-60000),point(now)]);
 // The history renderer's only line here is its axis; no gap-spanning segment.
 assert.equal((html.match(/<line /g)||[]).length,1);
 assert.equal((html.match(/<circle /g)||[]).length,2);
});
