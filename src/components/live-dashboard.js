import { mountRegistration } from './registration.js';
import { historyChart, mountHistory } from './history.js';
import { publicReadingsUnavailable, readingTime } from './reading-time.js';
const escape = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number = (value,unit) => typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(1)}${unit}` : 'Unavailable';
const terminal = p => !p || ['applied','rejected','unconfirmed','failed'].includes(p.status);
const labels = {sending:'Sending command…',pending:'Command recorded; waiting for acknowledgment.',published:'Published; waiting for the node to acknowledge.',delivery_unknown:'Delivery uncertain; checking for acknowledgment.',applied:'Applied — confirmed by the node.',rejected:'Rejected by the node.',unconfirmed:'No acknowledgment received before expiry. Execution is unconfirmed; inspect reported state before another command.',failed:'Command request failed.'};
export function readingCard(device, result, pending, points = [], paused = false) {
  const id=escape(device.deviceId), sample=result.sample, state=sample?.state;
  const invalid=sample?.sensorValid === false;
  const stale=result.stale || !sample || (!Number.isFinite(sample.ts) || Date.now()-sample.ts>30000 || sample.ts>Date.now()+5000);
  const disabled=device.readOnly || stale || !!result.error || !terminal(pending) || paused ? 'disabled' : '';
  const status=result.lastKnown?'LAST KNOWN':result.error?'UNAVAILABLE':!sample?'NO DATA':paused?'UPDATES PAUSED':stale?'STALE READING':invalid?'SENSOR ERROR':'RECENT READING';
  const reasons={old_reading:'No recent reading. Check the gateway connection.',no_reading:'Waiting for the first reading.',gateway_mismatch:'Waiting for readings from the assigned gateway.',invalid_timestamp:'Measurement time could not be verified.',not_live:'The latest record is not a live reading.'};
  const measured=readingTime(sample?.ts);
  const trend=points.length ? historyChart(points,'temperatureC','Temperature','°C',points[0].ts,Math.max(points.at(-1).ts,points[0].ts+5000)) : '<div class="chart-empty">Waiting for measured samples.</div>';
  return `<article class="device-card live-device" data-node="${id}" data-access="${device.readOnly?'public':'owner'}" data-control-device="${id}">
    <header><div class="device-title"><span class="device-icon" aria-hidden="true">◉</span><div><h2>${escape(device.name || device.deviceId)}</h2><p>${device.readOnly?'Public · Read only':'Assigned to you'} · ${escape(device.gatewayId || 'Unassigned gateway')}</p></div></div>${device.readOnly?'':`<button type="button" class="icon-button" data-settings ${disabled} aria-label="Settings for ${id}">⚙</button>`}</header>
    <div class="device-status"><span class="pill">${status}</span></div>
    <div class="metrics"><div><span class="metric-label">Temperature</span><strong>${invalid?'Unavailable':number(sample?.readings?.temperatureC,' °C')}</strong></div><div><span class="metric-label">Humidity</span><strong>${invalid?'Unavailable':number(sample?.readings?.humidityPct,' % RH')}</strong></div></div>
    <div class="reading-measured"><strong>${escape(measured?.age ?? 'Waiting for a reading')}</strong><time ${measured?`datetime="${measured.iso}"`:'hidden'}>${measured?`Measured ${escape(measured.local)} (local time)`:''}</time></div>
    <p class="live-warning" ${result.error || stale || invalid || result.lastKnown?'':'hidden'}>${escape(result.error || (result.lastKnown?'This reading could not be refreshed.':invalid?'The sensor reported an invalid reading.':reasons[result.reason] || (sample?'This reading is not current.':'Waiting for the first reading.')))}</p>
    <p class="live-warning" ${device.gatewayId==='gw-mock'?'':'hidden'}>Test source — this is not a physical sensor.</p>
    <div class="chart-title"><span>TEMPERATURE TREND</span><span>Last 30 observed samples</span></div><div class="live-trend">${trend}</div>
    ${device.readOnly?'':`<p class="node-output ${state?.output==='on'?'is-on':''}">Output: ${escape(state?.output || 'Unavailable')}</p>
    <fieldset ${disabled}><legend class="sr-only">Controls for ${id}</legend>
    <div class="node-control"><div><strong>Operating mode</strong><p>Automatic follows your thresholds</p></div><div class="segmented-control" role="group" aria-label="Mode for ${id}">${['auto','manual'].map(mode=>`<button type="button" data-action="set_mode" data-value="${mode}" aria-pressed="${state?.mode===mode}">${mode==='auto'?'Auto':'Manual'}</button>`).join('')}</div></div>
    <div class="node-control"><div><strong>Output control</strong><p>${state?.mode==='manual'?'Change this node only':'Switch to manual to control'}</p></div><button type="button" class="output-toggle" role="switch" aria-label="Output for ${id}" aria-checked="${state?.output==='on'}" data-action="set_output" data-value="${state?.output==='on'?'off':'on'}" ${state?.mode!=='manual' || !['on','off'].includes(state?.output)?'disabled':''}><span></span></button></div>
    </fieldset>
    <div class="threshold-summary">Auto threshold: ≥ ${number(state?.settings?.tempThresholdC,'°C')} or ≥ ${number(state?.settings?.humidityThresholdPct,'% RH')}</div>
    <p class="control-result command-status" role="status">${escape(pending?.error || labels[pending?.status] || 'State reported by the node. Commands wait for acknowledgment.')}</p>
    <button type="button" class="button button-subtle" data-remove ${device.removable?'':'hidden'} ${!terminal(pending)?'disabled':''}>Remove from my account</button>
    <button class="button button-subtle" data-retry ${pending?.retry && !device.readOnly?'':'hidden'} ${paused || stale || result.error?'disabled':''}>Check/retry same request</button>
    <dialog class="live-settings" aria-label="Settings for ${id}"><form class="threshold-form"><header><h2>Automatic control settings</h2><button type="button" data-close aria-label="Close settings">×</button></header><p>${id} · Output turns on when either threshold is reached.</p><label>Temperature threshold (°C)<input name="temp" type="number" min="10" max="40" step="0.01" value="${escape(state?.settings?.tempThresholdC ?? '')}" required></label><label>Humidity threshold (% RH)<input name="humidity" type="number" min="10" max="95" step="0.01" value="${escape(state?.settings?.humidityThresholdPct ?? '')}" required></label><footer><button type="button" data-close>Cancel</button><button class="button button-primary" type="submit" ${disabled}>Save thresholds</button></footer></form></dialog>
    `}
  </article>`;
}
export function mountLiveDashboard(root, api, pending = new Map(), signedIn = true) {
  let disposed=false, busy=false, started=false, controller, timer;
  let submitting = false, historyCleanup, historyKey='';
  let paused=false, samples=new Map(), latest=[], events=[];
  root.innerHTML=`<div class="container dashboard-container live-workspace">
    <header class="page-header"><div><h1>Live sensor readings</h1><p>Anyone can view readings. Sign in to chat or manage your assigned nodes.</p></div>
      <div class="page-actions"><button class="button button-subtle" id="pause-live" aria-pressed="false">Pause updates</button><button class="button button-primary" id="reload-live">Refresh readings ↻</button></div>
    </header>
    <p id="live-status" role="status"></p>
    <section id="live-cards" class="device-grid live-grid" aria-label="Sensor readings"></section>
    <div class="summary-grid" id="live-summary"></div>
    <div id="live-history"></div><div id="node-registration"></div>
    <div class="dashboard-bottom"><section class="card activity-card"><div class="dashboard-section-heading"><h2>Session activity</h2><span class="pill">THIS VISIT</span></div><ul id="activity-list"><li>No readings received during this visit.</li></ul></section><section class="insight-card"><span class="insight-icon" aria-hidden="true">✦</span><h2>Curious about a reading?</h2><p>${signedIn?'Ask about the latest readings.':'Sign in to ask about the latest readings.'}</p><button class="button button-subtle" data-open-assistant>Ask Smart Assistant ↗</button></section></div>
    <p class="workspace-note">Readings refresh every 15 seconds. Trends show readings received during this visit. ${signedIn?'History is available for your assigned nodes. ':''}Pausing updates does not stop the sensors. · AWS us-east-2</p>
  </div>`;
  const cards=root.querySelector('#live-cards'), status=root.querySelector('#live-status'), button=root.querySelector('#reload-live');
  const cleanupRegistration=signedIn ? mountRegistration(root.querySelector('#node-registration'),api,()=>load()) : ()=>{};
  const pauseButton=root.querySelector('#pause-live');
  let cachedPublic=[], publicUnavailable=false;
  function showStatus(message) {
    if(status.textContent!==message)status.textContent=message;
  }
  function activity(message){
    events.unshift({message,time:new Date().toLocaleTimeString()});events=events.slice(0,12);
    root.querySelector('#activity-list').innerHTML=events.map(e=>`<li><span class="activity-dot"></span><p>${escape(e.message)}</p><time>${escape(e.time)}</time></li>`).join('');
  }
  // Card markup has a stable structure. Only the chart subtree is replaced.
  function updateCard(target, next) {
    if (target.matches('dialog[open] input')) return;
    for (const attr of [...target.attributes]) {
      if (attr.name !== 'open' && !next.hasAttribute(attr.name)) target.removeAttribute(attr.name);
    }
    for (const attr of next.attributes) {
      if (target.getAttribute(attr.name) !== attr.value) target.setAttribute(attr.name, attr.value);
    }
    if (target.matches('input')) target.value=next.value;
    else if (target.matches('.live-trend')) {
      if (target.innerHTML!==next.innerHTML) target.innerHTML=next.innerHTML;
    } else if (next.children.length) {
      [...target.children].forEach((child,i)=>updateCard(child,next.children[i]));
    } else if (target.textContent!==next.textContent) target.textContent=next.textContent;
  }
  function paint(){
    const mounted=new Map([...cards.children].map(card=>[card.dataset.node,card]));
    const template=document.createElement('template');
    for (const [d,r] of latest) {
      template.innerHTML=readingCard(d,r,pending.get(d.deviceId),samples.get(d.deviceId) || [],paused);
      const next=template.content.firstElementChild, existing=mounted.get(d.deviceId);
      if (existing) {
        if(existing.dataset.access!==next.dataset.access) { existing.replaceWith(next);bindControls(next); }
        else updateCard(existing,next);
        mounted.delete(d.deviceId);
      }
      else { cards.append(next); bindControls(next); }
    }
    for (const obsolete of mounted.values()) obsolete.remove();
    const recent=latest.filter(([,r])=>!r.error && !r.lastKnown && !r.stale && r.sample && r.sample.sensorValid!==false && Number.isFinite(r.sample.ts) && Date.now()-r.sample.ts<=30000 && r.sample.ts<=Date.now()+5000).length;
    const count=publicUnavailable?'Unknown':`${latest.length} ${latest.length===1?'node':'nodes'}`;
    root.querySelector('#live-summary').innerHTML=`<div><strong>${count}</strong><small>Visible sensors</small></div><div><strong>${paused?'Paused':publicUnavailable?'—':recent+' recent'}</strong><small>${paused?'Display updates paused':'Valid readings within 30 seconds'}</small></div><div><strong>${escape([...new Set(latest.map(([d])=>d.gatewayId).filter(Boolean))].join(', ') || '—')}</strong><small>Gateway</small></div>`;
  }
  const pausedMessage=signedIn?'Updates paused. Resume or refresh before sending commands.':'Updates paused. The sensors are still measuring.';
  pauseButton.addEventListener('click',()=>{
    if (busy || submitting) return;
    paused=!paused;pauseButton.setAttribute('aria-pressed',String(paused));pauseButton.textContent=paused?'Resume updates':'Pause updates';
    clearTimeout(timer);activity(paused?'Display updates paused. Sensors continue measuring.':'Display updates resumed.');
    if(paused){paint();showStatus(pausedMessage);}else load();
  });
  function refreshBusy(value) {
    // Keep toolbar buttons in the tab order during periodic network requests.
    // Their handlers ignore requests while busy instead of disabling native focus.
    for (const control of [button,pauseButton]) {
      if (value) control.setAttribute('aria-disabled','true');
      else control.removeAttribute('aria-disabled');
    }
  }
  async function load() {
    if (disposed || busy || submitting) return;
    busy=true;refreshBusy(true);
    if(!started || status.textContent.startsWith('Updates paused'))showStatus('Loading sensor readings…');
    started=true;
    controller=new AbortController();
    let publicPairs=[];
    try {
      if (api.publicReadings) {
        try {
          const rows=await api.publicReadings(controller.signal);
          publicPairs=rows.map(r=>[{deviceId:r.deviceId,gatewayId:r.gatewayId,readOnly:true},r]);
          cachedPublic=publicPairs;publicUnavailable=false;
        } catch (e) {
          if(e.name==='AbortError')throw e;
          publicUnavailable=true;
          publicPairs=cachedPublic.map(([d,r])=>[d,{...r,lastKnown:!!r.sample}]);
        }
        button.textContent=publicUnavailable?'Retry readings':'Refresh readings ↻';
      }
      if(disposed)return;
      const devices=signedIn ? await api.list(controller.signal) : [];
      const results=[];
      // Bounded concurrency for the small project API throttle limits.
      for (const device of devices) {
        try { results.push(await api.state(device.deviceId,controller.signal)); }
        catch(e) { if (e.name==='AbortError' || [401,403].includes(e.status)) throw e; if(e.status===404){results.push(null);continue;} results.push({error:e.message,...(e.status!==404 && {sample:latest.find(([d])=>d.deviceId===device.deviceId && d.gatewayId===device.gatewayId)?.[1].sample})}); }
      }
      if(disposed)return;
      const assigned=devices.filter((_,i)=>results[i]!==null);
      for (const device of assigned) {
        const p=pending.get(device.deviceId);
        if (!p || ['applied','rejected','unconfirmed','failed'].includes(p.status)) continue;
        if (p.cmdId) {
          try { Object.assign(p,await api.commandStatus(device.deviceId,p.cmdId,controller.signal),{retry:false,error:null}); }
          catch(e) { if ([401,403].includes(e.status) || e.name==='AbortError') throw e; p.error='Unable to check acknowledgment. Execution remains unconfirmed.'; }
        }
        if (!['applied','rejected'].includes(p.status) && Date.now() >= p.deadline) { p.status='unconfirmed';p.retry=false;p.error=null; }
      }
      if(disposed)return;
      for (const id of pending.keys()) if (!assigned.some(d=>d.deviceId===id)) pending.delete(id);
      const previous=latest, byId=new Map(publicPairs.map(pair=>[pair[0].deviceId,pair]));
      devices.forEach((d,i)=>{if(results[i])byId.set(d.deviceId,[{...d,removable:!!api.remove},results[i]]);});
      latest=[...byId.values()];
      for(const id of samples.keys())if(!byId.has(id))samples.delete(id);
      latest.forEach(([d,r])=>{
        const old=previous.find(([item])=>item.deviceId===d.deviceId);
        if(!old)activity(`${d.deviceId}: readings loaded.`);
        else if(JSON.stringify(old[1].sample?.state)!==JSON.stringify(r.sample?.state))activity(`${d.deviceId}: reported state updated.`);
        let points=samples.get(d.deviceId) || [];
        if(points.length && (points.at(-1).gatewayId!==d.gatewayId || !!old?.[0].readOnly!==!!d.readOnly))points=[];
        if(r.error){samples.delete(d.deviceId);return;}
        const p=r.sample;
        if(p && Number.isFinite(p.ts) && p.ts<=Date.now()+5000 && p.source==='live' && p.gatewayId===d.gatewayId && !points.some(x=>x.ts===p.ts))points.push(p);
        samples.set(d.deviceId,points.sort((a,b)=>a.ts-b.ts).slice(-30));
      });
      paint();
      const key=JSON.stringify(assigned.map(d=>[d.deviceId,d.gatewayId]));
      if(key!==historyKey){
        historyCleanup?.();historyCleanup=null;historyKey=key;
        if(assigned.length && api.history)historyCleanup=mountHistory(root.querySelector('#live-history'),api,assigned);
      }
      const visibleCache=latest.some(([,r])=>r.lastKnown);
      showStatus(publicUnavailable ? publicReadingsUnavailable(visibleCache) :
        paused ? pausedMessage :
        latest.length ? '' :
        api.publicReadings?'No public sensor readings are available yet.':'No devices are assigned to this account yet.');
    } catch(e) {
      if(disposed || e.name==='AbortError')return;
      if ([401,403].includes(e.status)) {
        cards.replaceChildren();latest=publicPairs;pending.clear();samples.clear();events=[];root.querySelector('#live-summary').replaceChildren();root.querySelector('#activity-list').replaceChildren();historyCleanup?.();historyCleanup=null;historyKey='';if(api.publicReadings || publicPairs.length)paint();
      } else if (api.publicReadings) {
        latest=publicPairs;samples.clear();historyCleanup?.();historyCleanup=null;historyKey='';paint();
      } else {
        latest=latest.map(([d,r])=>[d,{...r,error:'Refresh failed. Showing the last received reading; controls are unavailable.'}]);
        paint();
      }
      const privateError=e.message === 'Failed to fetch' ? 'Could not refresh your assigned nodes. Please try again.' : e.message;
      status.textContent=(publicUnavailable?publicReadingsUnavailable(publicPairs.some(([,r])=>r.lastKnown))+' ':'')+privateError;
      if([401,403].includes(e.status)) {
        const link=document.createElement('a');link.href='#/login';link.textContent=' Sign in';status.append(link);
      }
    } finally {
      if(!disposed){busy=false;refreshBusy(false);schedule();}
    }
  }
  function schedule(){
    clearTimeout(timer);
    if(paused)return;
    const waiting=[...pending.values()].some(p=>!['applied','rejected','unconfirmed','failed'].includes(p.status));
    timer=setTimeout(()=>{if(!document.hidden) load();else schedule();},waiting?2500:15000);
  }
  async function send(deviceId,action,params,retry=false) {
    if (disposed || submitting || busy || paused) return;
    const pair=latest.find(([d])=>d.deviceId===deviceId);
    if(!pair || pair[0].readOnly)return;
    const current=pair[1];
    const ts=current?.sample?.ts;
    if(!current || current.error || current.stale || !Number.isFinite(ts) || Date.now()-ts>30000 || ts>Date.now()+5000){load();return;}
    if(!retry && !terminal(pending.get(deviceId)))return;
    clearTimeout(timer);submitting=true;refreshBusy(true);
    let p=pending.get(deviceId);
    if (!retry) { p={body:{requestId:crypto.randomUUID(),action,params},status:'sending',deadline:Date.now()+75000};pending.set(deviceId,p); }
    paint();
    activity(`${deviceId}: ${action || p.body.action} requested; awaiting confirmation.`);
    status.textContent='Sending command; waiting for node confirmation.';
    try { Object.assign(p,await api.command(deviceId,p.body,controller.signal),{retry:false,error:null}); }
    catch(e) {
      if ([400,401,403,404,409].includes(e.status)) { p.status='failed';p.retry=false; }
      else { p.status='delivery_unknown';p.retry=true; }
      p.error=e.message + (p.retry ? ' Delivery may have occurred. Use the same-request retry to check safely.' : '');
    } finally { submitting=false;if(!disposed)load(); }
  }
  async function remove(deviceId) {
    if (disposed || busy || submitting || !terminal(pending.get(deviceId)) ||
        !latest.some(([d])=>d.deviceId===deviceId && d.removable)) return;
    if (!window.confirm(`Remove ${deviceId} from your account? Its live readings stay public. Contact the project operator to add it back.`)) return;
    submitting=true;
    clearTimeout(timer);
    let error;
    try {
      await api.remove(deviceId,controller.signal);
      pending.delete(deviceId);
      latest=latest.filter(([d])=>d.deviceId!==deviceId);
      historyCleanup?.();historyCleanup=null;historyKey='';
      paint();
    } catch (e) { error=e; }
    finally { submitting=false; }
    if(disposed)return;
    if(error) { status.textContent=error.message;schedule();return; }
    await load();
    if(!disposed)status.textContent=`${deviceId} was removed from your account. Its live readings are still public.`;
  }
  function bindControls(section) {
      if(section.dataset.access==='public')return;
      const deviceId=section.dataset.controlDevice;
      section.querySelectorAll('[data-action]').forEach(b=>b.addEventListener('click',()=>send(deviceId,b.dataset.action,b.dataset.action==='set_mode'?{mode:b.dataset.value}:{output:b.dataset.value})));
      section.querySelector('[data-remove]').addEventListener('click',()=>remove(deviceId));
      const modal=section.querySelector('dialog');
      section.querySelector('[data-settings]')?.addEventListener('click',()=>modal.showModal());
      section.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>modal.close()));
      section.querySelector('[data-retry]')?.addEventListener('click',()=>send(deviceId,null,null,true));
      section.querySelector('form')?.addEventListener('submit',event=>{event.preventDefault();if(!event.currentTarget.reportValidity())return;if(busy || submitting || paused)return;const data=new FormData(event.currentTarget);modal.close();send(deviceId,'set_settings',{tempThresholdC:Number(data.get('temp')),humidityThresholdPct:Number(data.get('humidity'))});});
  }
  function reload(){if(busy || submitting)return;paused=false;pauseButton.textContent='Pause updates';pauseButton.setAttribute('aria-pressed','false');clearTimeout(timer);load();}
  button.addEventListener('click',reload);
  load();
  return ()=>{disposed=true;clearTimeout(timer);controller?.abort();historyCleanup?.();cleanupRegistration();};
}



