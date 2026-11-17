export function mountRegistration(root,api,onRegistered) {
  let disposed=false,busy=false;const controller=new AbortController();
  root.innerHTML=`<details class="card registration"><summary>Add a node to your account</summary><p>Use the device ID and private code supplied with your node. A pairing card is used once; the temporary claim code still works. A node already assigned to another account cannot be claimed.</p><form><label>Device ID<select name="device"><option>node-01</option><option>node-02</option></select></label><label>Claim or pairing code<input name="code" type="password" autocomplete="off" spellcheck="false" minlength="64" maxlength="69" pattern="(mis1-)?[0-9a-f]{64}" required></label><label><input type="checkbox" name="show"> Show code</label><button type="submit" class="button button-primary">Register node</button></form><p role="status" aria-live="polite"></p></details>`;
  const form=root.querySelector('form'),code=form.elements.code,button=form.querySelector('button'),status=root.querySelector('[role="status"]');
  form.elements.show.addEventListener('change',()=>{code.type=form.elements.show.checked?'text':'password';});
  form.addEventListener('submit',async event=>{
    event.preventDefault();if(busy || disposed)return;
    busy=true;button.disabled=true;status.textContent='Registering node…';
    try {
      await api.register(form.elements.device.value,code.value.trim(),controller.signal);
      code.value='';form.elements.show.checked=false;code.type='password';
      if(disposed)return;
      status.textContent='Node registered. It may take a few seconds to appear; use Refresh readings if needed.';onRegistered();
    }catch(e){if(!disposed && e.name!=='AbortError')status.textContent=e.message;}
    finally{busy=false;if(!disposed)button.disabled=false;}
  });
  return ()=>{disposed=true;code.value='';controller.abort();};
}
