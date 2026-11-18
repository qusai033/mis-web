export const API_URL = 'https://7uq96w2gx0.execute-api.us-east-2.amazonaws.com';
export function createDeviceApi(getSession, request = fetch) {
  async function get(path, signal, body, isPublic = false) {
    const headers = {};
    if (!isPublic) {
      const session = await getSession();
      const token = session.tokens?.accessToken?.toString();
      if (!token) throw Object.assign(new Error('Please sign in to continue.'), {status:401});
      headers.Authorization = `Bearer ${token}`;
    }
    if (body) headers['Content-Type'] = 'application/json';
    const result = await request(`${API_URL}${path}`, {signal, cache:'no-store', method:body ? 'POST' : 'GET', headers, ...(body ? {body:JSON.stringify(body)} : {})});
    if (!result.ok) {
      const message = result.status === 401 ? 'Your session expired. Sign in again.' : result.status === 403 ? 'Access was denied. Please sign in again.' : result.status === 429 ? 'Too many requests. Wait a few seconds and try again.' : result.status === 404 ? 'This device is no longer available to your account.' : 'Unable to load device data. Please retry.';
      let detail; try { detail = await result.json(); } catch { /* use default */ }
      const quotaLimit = path === '/assistant' && result.status === 429 && detail?.code === 'assistant_daily_limit';
      throw Object.assign(new Error((quotaLimit || [400,409,422,503].includes(result.status)) && typeof detail?.error === 'string' ? detail.error : message), {status:result.status});
    }
    return result.json();
  }
  return {
    async publicReadings(signal) { return (await get('/public/readings',signal,undefined,true)).devices; },
    remove(deviceId, signal) { return get(`/devices/${encodeURIComponent(deviceId)}/remove`,signal,{}); },
    async list(signal) {
      const devices = new Map(), seen = new Set();
      let nextToken;
      do {
        const page = await get('/devices' + (nextToken ? `?nextToken=${encodeURIComponent(nextToken)}` : ''), signal);
        for (const device of page.devices) devices.set(device.deviceId, device);
        nextToken = page.nextToken;
        if (nextToken && seen.has(nextToken)) throw new Error('Device pagination failed. Please retry.');
        if (nextToken) seen.add(nextToken);
        if (seen.size > 100) throw new Error('Too many device pages. Contact the project administrator.');
      } while (nextToken);
      return [...devices.values()];
    },
    register(deviceId, claimCode, signal) { return get('/devices/register',signal,{deviceId,claimCode}); },
    recovery(nextToken, signal, range) { const q=new URLSearchParams(range || {});if(nextToken)q.set(range?'before':'nextToken',nextToken);return get('/admin/recovery'+(q.size?'?'+q:''),signal); },
    ask(question, signal) { return get('/assistant',signal,{question}); },
    history(deviceId, range, signal) { const query=new URLSearchParams(typeof range==='object'?range:{hours:range});return get(`/devices/${encodeURIComponent(deviceId)}/history?${query}`, signal); },
    command(deviceId, body, signal) { return get(`/devices/${encodeURIComponent(deviceId)}/commands`,signal,body); },
    commandStatus(deviceId, cmdId, signal) { return get(`/devices/${encodeURIComponent(deviceId)}/commands/${encodeURIComponent(cmdId)}`,signal); },
    state(deviceId, signal) { return get(`/devices/${encodeURIComponent(deviceId)}/state`, signal); },
  };
}


