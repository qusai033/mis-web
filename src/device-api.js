export const API_URL = 'https://7uq96w2gx0.execute-api.us-east-2.amazonaws.com';
export function createDeviceApi(getSession, request = fetch) {
  async function get(path, signal) {
    const session = await getSession();
    const token = session.tokens?.accessToken?.toString();
    if (!token) throw Object.assign(new Error('Please sign in to view your devices.'), {status:401});
    const result = await request(`${API_URL}${path}`, {signal, cache:'no-store', headers:{Authorization:`Bearer ${token}`}});
    if (!result.ok) {
      const message = result.status === 401 ? 'Your session expired. Sign in again.' : result.status === 403 ? 'Access was denied. Please sign in again.' : result.status === 404 ? 'This device is no longer available to your account.' : 'Unable to load device data. Please retry.';
      throw Object.assign(new Error(message), {status:result.status});
    }
    return result.json();
  }
  return {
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
    state(deviceId, signal) { return get(`/devices/${encodeURIComponent(deviceId)}/state`, signal); },
  };
}
