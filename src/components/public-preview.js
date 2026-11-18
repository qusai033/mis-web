export function mountPublicPreview(root, api) {
  root.innerHTML = '<h2>Live sensor readings</h2><p data-preview-status>Loading readings…</p><div class="summary-grid" data-preview-rows></div>';
  const status=root.querySelector('[data-preview-status]'), rows=root.querySelector('[data-preview-rows]');
  let disposed=false, controller, timer;
  const metric=(value,unit)=>Number.isFinite(value)?value.toFixed(1)+unit:'Unavailable';
  async function refresh() {
    controller=new AbortController();
    try {
      const devices=await api.publicReadings(controller.signal);
      if(disposed)return;
      rows.replaceChildren(...devices.map(({deviceId,sample,stale})=>{
        const tile=document.createElement('div'), heading=document.createElement('strong'), data=document.createElement('span'), time=document.createElement('small');
        heading.textContent=deviceId;
        data.textContent=metric(sample?.readings?.temperatureC,' °C')+' · '+metric(sample?.readings?.humidityPct,' % RH');
        time.textContent=!sample?'Waiting for a reading':(stale?'Last known · ':'Measured · ')+new Date(sample.ts).toLocaleString();
        tile.append(heading,data,time);
        return tile;
      }));
      status.textContent=devices.length?'Public temperature and humidity. No account needed.':'No physical sensor readings are available yet.';
    } catch {
      if(disposed)return;
      rows.replaceChildren();status.textContent='Public readings are temporarily unavailable.';
    } finally {
      if(!disposed)timer=setTimeout(refresh,15000);
    }
  }
  refresh();
  return ()=>{disposed=true;controller?.abort();clearTimeout(timer);};
}
