// One card per registered node: latest readings, mode, output, last update, controls.
// After a command, waits for state.lastCmd.cmdId to match before reporting success.
import { useEffect, useState } from 'react';
import { api } from './api';
import { useDeviceState } from './useDeviceState';

const STALE_MS = 30_000;
const CONFIRM_TIMEOUT_MS = 15_000;

export default function NodeCard({ deviceId }) {
  const { state, error, refresh } = useDeviceState(deviceId);
  const [pending, setPending] = useState(null);   // { cmdId, sentAt, label }
  const [feedback, setFeedback] = useState(null); // { kind, text }
  const [form, setForm] = useState({ tempThresholdC: '', humidityThresholdPct: '' });

  // Confirm a command only from the device's reported state.
  useEffect(() => {
    if (!pending) return;
    const last = state?.state?.lastCmd;
    if (last?.cmdId === pending.cmdId) {
      setFeedback(last.status === 'applied'
        ? { kind: 'ok', text: `Device confirmed: ${pending.label}` }
        : { kind: 'error', text: `Device ${last.status} the command${last.error ? `: ${last.error}` : ''}` });
      setPending(null);
    } else if (Date.now() - pending.sentAt > CONFIRM_TIMEOUT_MS) {
      setFeedback({ kind: 'error', text: 'No confirmation from the device. It may be offline.' });
      setPending(null);
    }
  }, [state, pending]);

  async function send(action, params, label) {
    setFeedback(null);
    try {
      const { cmdId } = await api(`/devices/${deviceId}/commands`, { method: 'POST', body: { action, params } });
      setPending({ cmdId, sentAt: Date.now(), label });
      refresh();
    } catch (e) {
      setFeedback({ kind: 'error', text: `Command not sent: ${e.message}` });
    }
  }

  function saveSettings(e) {
    e.preventDefault();
    const params = Object.fromEntries(
      Object.entries(form).filter(([, v]) => v !== '').map(([k, v]) => [k, Number(v)]));
    if (!Object.keys(params).length) return;
    send('set_settings', params, 'thresholds updated');
  }

  const s = state?.state;
  const r = state?.readings;
  const stale = state?.ts && Date.now() - Number(state.ts) > STALE_MS;
  const busy = Boolean(pending);

  return (
    <article className="card" aria-busy={busy}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2>{deviceId}</h2>
        {stale && <span className="badge stale">Stale</span>}
      </div>

      {error && <div className="alert error" role="alert">{error}</div>}
      {!state && !error && <p className="meta">Loading…</p>}

      {state && (
        <>
          <div className="metrics">
            <div className="metric"><div className="lbl">Temperature</div>
              <div className="val">{Number(r.temperatureC).toFixed(1)}°C</div></div>
            <div className="metric"><div className="lbl">Humidity</div>
              <div className="val">{Number(r.humidityPct).toFixed(1)}%</div></div>
          </div>
          <div className="row">
            <span className={`badge ${s.mode}`}>Mode: {s.mode}</span>
            <span className={`badge ${s.output}`}>Output: {s.output}</span>
          </div>
          <p className="meta">Last update: {new Date(Number(state.ts)).toLocaleString()}
            {' · '}Thresholds: {s.settings.tempThresholdC}°C / {s.settings.humidityThresholdPct}%</p>

          <div className="row" style={{ marginTop: '.75rem' }}>
            <button className="btn" disabled={busy || s.mode === 'auto'}
              onClick={() => send('set_mode', { mode: 'auto' }, 'automatic mode')}>Auto</button>
            <button className="btn" disabled={busy || s.mode === 'manual'}
              onClick={() => send('set_mode', { mode: 'manual' }, 'manual mode')}>Manual</button>
            <button className="btn primary" disabled={busy}
              onClick={() => send('set_output', { output: s.output === 'on' ? 'off' : 'on' },
                `output ${s.output === 'on' ? 'off' : 'on'}`)}>
              Turn {s.output === 'on' ? 'Off' : 'On'}
            </button>
          </div>

          <form className="row" style={{ marginTop: '.75rem', alignItems: 'flex-end' }} onSubmit={saveSettings}>
            <label className="field">Temp threshold (°C)
              <input type="number" step="0.5" min="0" max="60" value={form.tempThresholdC}
                onChange={(e) => setForm({ ...form, tempThresholdC: e.target.value })} /></label>
            <label className="field">Humidity threshold (%)
              <input type="number" step="1" min="0" max="100" value={form.humidityThresholdPct}
                onChange={(e) => setForm({ ...form, humidityThresholdPct: e.target.value })} /></label>
            <button className="btn" disabled={busy} type="submit">Save</button>
          </form>
        </>
      )}

      {pending && <div className="alert info" role="status">Waiting for device confirmation: {pending.label}…</div>}
      {feedback && <div className={`alert ${feedback.kind}`} role="status">{feedback.text}</div>}
    </article>
  );
}
