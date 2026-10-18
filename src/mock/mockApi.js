// In-memory stand-in for API Gateway + Lambda. Response shapes match contract v1
// so pages work unchanged when VITE_USE_MOCK is switched to false.
const now = () => Date.now();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const clone = (o) => JSON.parse(JSON.stringify(o));

const registry = {
  'node-01': { deviceId: 'node-01', gatewayId: 'gw-mock', status: 'claimed', owner: 'me' },
  'node-02': { deviceId: 'node-02', gatewayId: 'gw-mock', status: 'claimed', owner: 'me' },
  'node-03': { deviceId: 'node-03', gatewayId: 'gw-mock', status: 'available', owner: null },
};
const sims = {};

const recoveryLogs = [{
  batchId: 'c7d1e2f0-mock', part: 1, parts: 1, gatewayId: 'gw-mock',
  outageStart: now() - 15 * 60e3, outageEnd: now() - 10 * 60e3, uploadedAt: now() - 10 * 60e3 + 1200,
  droppedCount: 0, accepted: 120, rejected: [],
}];

// Simulated node: same shape as a mis_device_state item.
function sim(id) {
  sims[id] ??= {
    deviceId: id, ts: now(),
    readings: { temperatureC: +(22 + Math.random() * 4).toFixed(2), humidityPct: +(40 + Math.random() * 15).toFixed(2) },
    state: { mode: 'auto', output: 'off', settings: { tempThresholdC: 26, humidityThresholdPct: 60 }, lastCmd: null },
  };
  return sims[id];
}

// Mirrors node firmware: LED on when temp OR humidity is at/above threshold (auto mode only).
function autoControl(d) {
  if (d.state.mode !== 'auto') return;
  const { tempThresholdC: t, humidityThresholdPct: h } = d.state.settings;
  d.state.output = d.readings.temperatureC >= t || d.readings.humidityPct >= h ? 'on' : 'off';
}

function tick(d) {
  const r = d.readings;
  r.temperatureC = +Math.min(40, Math.max(10, r.temperatureC + (Math.random() - 0.45) * 0.6)).toFixed(2);
  r.humidityPct = +Math.min(95, Math.max(10, r.humidityPct + (Math.random() - 0.5) * 1.6)).toFixed(2);
  d.ts = now();
  autoControl(d);
}

// Applies a command to ONE node and reports the outcome via state.lastCmd.
function apply(d, cmd) {
  const p = cmd.params || {};
  let err = null;
  if (cmd.action === 'set_mode') d.state.mode = p.mode;
  else if (cmd.action === 'set_output') { d.state.mode = 'manual'; d.state.output = p.output; }
  else if (cmd.action === 'set_settings') d.state.settings = { ...d.state.settings, ...p };
  else err = 'invalid action';
  autoControl(d);
  d.state.lastCmd = { cmdId: cmd.cmdId, status: err ? 'rejected' : 'applied', error: err };
  d.ts = now();
}

function owned(id) {
  if (registry[id]?.owner !== 'me') throw new Error('device not registered to this user');
}

// Mock grounded answer: uses retrieved state, refuses when data cannot support an answer.
function mockAnswer(q) {
  const lower = q.toLowerCase();
  const ids = Object.keys(registry).filter((id) => registry[id].owner === 'me' && lower.includes(id));
  if (!ids.length) return 'Please name a registered device (for example node-01 or node-02) in your question.';
  if (!/temp|humid|mode|output|led|status|state/.test(lower)) {
    return `The retrieved data for ${ids.join(', ')} does not contain information that answers this question.`;
  }
  return ids.map((id) => {
    const d = sim(id);
    return `${id}: ${d.readings.temperatureC}°C, ${d.readings.humidityPct}% RH, mode ${d.state.mode}, `
      + `output ${d.state.output} (reported ${new Date(d.ts).toLocaleTimeString()}).`;
  }).join(' ');
}

export async function mockApi(path, { method = 'GET', body } = {}) {
  await wait(250);
  const p = new URL(path, 'http://mock').pathname;
  let m;

  if (method === 'GET' && p === '/devices') {
    return { devices: Object.values(registry).filter((d) => d.owner === 'me').map(clone) };
  }
  if (method === 'POST' && p === '/devices/claim') {
    const d = registry[body?.deviceId];
    if (!d || d.status === 'retired') throw new Error('unknown device');
    if (d.status === 'claimed') throw new Error('device already claimed');
    Object.assign(d, { status: 'claimed', owner: 'me' });
    return clone(d);
  }
  if ((m = p.match(/^\/devices\/([^/]+)\/state$/)) && method === 'GET') {
    owned(m[1]);
    const d = sim(m[1]);
    tick(d);
    return clone(d);
  }
  if ((m = p.match(/^\/devices\/([^/]+)\/commands$/)) && method === 'POST') {
    owned(m[1]);
    const cmd = { cmdId: crypto.randomUUID(), ...body };
    setTimeout(() => apply(sim(m[1]), cmd), 1500); // simulates MQTT -> gateway -> BLE latency
    return { cmdId: cmd.cmdId, status: 'published', expiresAt: now() + 60_000 };
  }
  if (method === 'GET' && p === '/admin/devices') {
    return { devices: Object.values(registry).map(clone) };
  }
  if (method === 'POST' && p === '/admin/devices') {
    const id = body?.deviceId;
    if (!/^node-[0-9]{2}$/.test(id || '')) throw new Error('deviceId must match node-NN');
    if (registry[id] && registry[id].status !== 'retired') throw new Error('device already exists');
    registry[id] = { deviceId: id, gatewayId: body.gatewayId || 'gw-mock', status: 'available', owner: null };
    return clone(registry[id]);
  }
  if ((m = p.match(/^\/admin\/devices\/([^/]+)$/)) && method === 'DELETE') {
    if (!registry[m[1]]) throw new Error('unknown device');
    Object.assign(registry[m[1]], { status: 'retired', owner: null });
    return {};
  }
  if (method === 'GET' && p === '/admin/recovery-logs') return { items: clone(recoveryLogs) };
  if (method === 'POST' && p === '/assistant') return { answer: mockAnswer(body?.question || '') };

  throw new Error(`Mock route not implemented: ${method} ${p}`);
}
