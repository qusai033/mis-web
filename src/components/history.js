import { calendarFields, readCalendar } from './date-range.js';
const escape = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const valid = (p, field) => p.sensorValid !== false && Number.isFinite(p.ts) && typeof p.readings?.[field] === 'number' && Number.isFinite(p.readings[field]);
const time = ts => new Date(ts).toLocaleString();
const orderedPoints = data => [...data.points].sort((a,b)=>a.ts-b.ts);

function csvText(value) {
  const text = String(value);
  // Quoting alone does not stop a spreadsheet from running formulas in text cells.
  const lead = text.trimStart();
  const unsafe = text.charCodeAt(0) < 32 || lead.charCodeAt(0) < 32 || /^[=+\-@＝＋－＠]/u.test(lead);
  const safe = unsafe ? "'" + text : text;
  return '"' + safe.replaceAll('"','""') + '"';
}

export function historyCsv(deviceId, data) {
  const numeric = (p, field) => valid(p,field) ? p.readings[field].toFixed(2) : '';
  const lines = orderedPoints(data).map(p=>{
    const timestamp = Number.isFinite(p.ts) ? new Date(p.ts) : null;
    return [
      csvText(deviceId),
      timestamp && Number.isFinite(timestamp.getTime()) ? timestamp.toISOString() : '',
      numeric(p,'temperatureC'),
      numeric(p,'humidityPct'),
      csvText(p.source || 'unknown'),
      csvText(p.gatewayId || 'unknown'),
    ].join(',');
  });
  return ['Device ID,Measured (UTC),Temperature (°C),Humidity (% RH),Source,Gateway',...lines].join('\r\n')+'\r\n';
}

function downloadHistory(deviceId, data) {
  // BOM preserves the degree symbol in spreadsheet apps that guess the encoding.
  const file=new Blob(['\uFEFF',historyCsv(deviceId,data)],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(file);
  const link=document.createElement('a');
  link.href=url;
  link.download=`${deviceId.replace(/[^a-zA-Z0-9_-]/g,'-')}-history-page.csv`;
  link.hidden=true;
  document.body.append(link);
  try { link.click(); }
  finally {
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
}

export function historyChart(points, field, label, unit, start, end) {
  const samples=points.filter(p=>valid(p,field));
  if (!samples.length) return `<section><h3>${label}</h3><p>No valid ${label.toLowerCase()} readings in this result.</p></section>`;
  const values=samples.map(p=>p.readings[field]);
  const low=Math.min(...values), high=Math.max(...values), pad=Math.max((high-low)*0.1,0.5);
  const x=ts=>50+(ts-start)/Math.max(1,end-start)*620;
  const y=value=>170-(value-low+pad)/(high-low+2*pad)*140;
  let previous=null;
  const marks=points.map(p=>{
    if(!valid(p,field)){previous=null;return '';}
    const value=p.readings[field], recovery=p.source==='recovery';
    const color=recovery?'#b45309':p.source==='live'?'#147d74':'#667085';
    const line=previous && p.ts-previous.ts<=30000 && p.gatewayId===previous.gatewayId && p.source===previous.source
      ? `<line x1="${x(previous.ts)}" y1="${y(previous.readings[field])}" x2="${x(p.ts)}" y2="${y(value)}" stroke="${color}" stroke-width="1.5"/>` : '';
    previous=p;
    const title=escape(`${time(p.ts)} · ${value.toFixed(2)} ${unit} · ${p.source || 'unknown'} · ${p.gatewayId || 'unknown gateway'}`);
    const mark=recovery?`<rect x="${x(p.ts)-2.5}" y="${y(value)-2.5}" width="5" height="5" fill="${color}"><title>${title}</title></rect>`:`<circle cx="${x(p.ts)}" cy="${y(value)}" r="2" fill="${color}"><title>${title}</title></circle>`;
    return line+mark;
  }).join('');
  return `<section class="history-chart"><h3>${label} <span class="meta">(${unit})</span></h3><p class="meta">Returned readings: minimum ${low.toFixed(1)} ${unit} · maximum ${high.toFixed(1)} ${unit}</p><svg viewBox="0 0 700 205" role="img" aria-label="${label} over time; minimum ${low.toFixed(1)}, maximum ${high.toFixed(1)} ${unit}"><line x1="50" y1="170" x2="670" y2="170" stroke="#98a2b3"/><text x="3" y="35">${(high+pad).toFixed(1)}</text><text x="3" y="170">${(low-pad).toFixed(1)}</text>${marks}</svg><div class="history-axis"><span>${escape(time(start))}</span><span>${escape(time(end))}</span></div></section>`;
}

export function renderHistory(data) {
  const points=orderedPoints(data);
  const live=points.filter(p=>p.source==='live').length, recovery=points.filter(p=>p.source==='recovery').length;
  const unknown=points.length-live-recovery;
  if(!points.length)return '<p>No historical readings in this time range.</p>';
  // A partial query shows only its returned interval, with an explicit notice.
  const start=data.truncated?points[0].ts:data.start;
  return `${data.truncated?'<p class="live-warning">Partial history: showing one page of readings (up to 1,000). Earlier readings in the selected range are omitted. Browse older results when available or choose a shorter range.</p>':''}<p class="history-legend">● Live: ${live} · <span>■ Recovered: ${recovery}</span>${unknown?` · Unknown source: ${unknown}`:''}</p><p class="meta">Measurement times in your local time. Gaps over 30 seconds are not connected. Hover over a point for its source and gateway, or open the readings table below.</p>${historyChart(points,'temperatureC','Temperature','°C',start,data.end)}${historyChart(points,'humidityPct','Humidity','%',start,data.end)}<details><summary>View returned readings as a table (${points.length})</summary><div class="history-table" tabindex="0" role="region" aria-label="Historical readings; scroll to view all columns"><table><thead><tr><th>Measured</th><th>Temperature °C</th><th>Humidity %</th><th>Source</th><th>Gateway</th></tr></thead><tbody>${points.map(p=>`<tr><td>${escape(time(p.ts))}</td><td>${valid(p,'temperatureC')?p.readings.temperatureC.toFixed(2):'Unavailable'}</td><td>${valid(p,'humidityPct')?p.readings.humidityPct.toFixed(2):'Unavailable'}</td><td>${escape(p.source || 'unknown')}</td><td>${escape(p.gatewayId || 'unknown')}</td></tr>`).join('')}</tbody></table></div></details>`;
}

export function mountHistory(root,api,devices) {
  let disposed=false,controller,version=0;
  root.innerHTML=`<section class="card history-panel"><h2>Temperature & humidity history</h2><div class="history-toolbar"><label>Device<select data-history-device>${devices.map(d=>`<option value="${escape(d.deviceId)}">${escape(d.deviceId)}</option>`).join('')}</select></label><label>Time range<select data-history-hours><option value="1">Last hour</option><option value="6">Last 6 hours</option><option value="24">Last 24 hours</option><option value="calendar">Calendar range</option></select></label><button type="button" class="button button-subtle" data-history-refresh>Refresh history</button></div><fieldset data-history-calendar hidden><legend>Calendar range · local time</legend>${calendarFields}</fieldset><p data-history-status role="status"></p><div data-history-result></div><button type="button" class="button button-subtle" data-history-older hidden>Browse older readings</button></section>`;
  const device=root.querySelector('[data-history-device]'), hours=root.querySelector('[data-history-hours]'), status=root.querySelector('[data-history-status]'), result=root.querySelector('[data-history-result]'), button=root.querySelector('[data-history-refresh]');
  const calendar=root.querySelector('[data-history-calendar]'), older=root.querySelector('[data-history-older]');
  const exportControls=document.createElement('div');
  exportControls.className='history-export';
  exportControls.hidden=true;
  exportControls.innerHTML='<button type="button" class="button button-subtle" data-history-csv aria-describedby="history-csv-scope">Download this page (CSV)</button><p class="meta" id="history-csv-scope">Exports only the loaded page, with measurement times in UTC.</p>';
  result.before(exportControls);
  let next, loadedPage;
  function clearExport(){
    loadedPage=null;
    exportControls.hidden=true;
  }
  exportControls.querySelector('button').addEventListener('click',()=>{
    if(disposed || !loadedPage || device.value!==loadedPage.deviceId)return;
    downloadHistory(loadedPage.deviceId,loadedPage.data);
  });
  async function load(previous){
    calendar.hidden=hours.value!=='calendar';
    older.hidden=true;
    const before=previous===true?next:null;
    next=null;
    controller?.abort();controller=new AbortController();const current=++version;
    clearExport();
    const deviceId=device.value;
    result.replaceChildren();status.textContent='Loading history…';button.disabled=true;
    try{
      const range=calendar.hidden?hours.value:readCalendar(calendar);
      if (before!==null && typeof range==='object') range.before=before;
      const data=await api.history(deviceId,range,controller.signal);
      if(disposed || current!==version)return;
      result.innerHTML=renderHistory(before===null?data:{...data,end:before-1});next=data.before ?? null;older.hidden=next===null;status.textContent=`${before===null?'':'Showing older readings in this window. Refresh to return to the newest page. '}History retrieved at ${new Date().toLocaleTimeString()}. Refresh to include new or recovered readings.`;
      if(data.points.length){
        loadedPage={deviceId,data};
        exportControls.hidden=false;
      }
    }catch(e){if(!disposed && current===version && e.name!=='AbortError')status.textContent=e.message;}
    finally{if(!disposed && current===version)button.disabled=false;}
  }
  device.addEventListener('change',load);hours.addEventListener('change',load);button.addEventListener('click',load);older.addEventListener('click',()=>load(true));calendar.addEventListener('change',load);load();
  return ()=>{disposed=true;clearExport();controller?.abort();root.replaceChildren();};
}
