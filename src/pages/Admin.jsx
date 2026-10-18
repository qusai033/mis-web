// Admin-only: provision/retire device IDs and view offline-recovery logs.
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';

const fmt = (ms) => (ms ? new Date(Number(ms)).toLocaleString() : '—');

export default function Admin() {
  const [devices, setDevices] = useState([]);
  const [logs, setLogs] = useState([]);
  const [form, setForm] = useState({ deviceId: '', gatewayId: 'gw-01' });
  const [msg, setMsg] = useState(null);

  const load = useCallback(async () => {
    try {
      const [d, l] = await Promise.all([api('/admin/devices'), api('/admin/recovery-logs')]);
      setDevices(d.devices);
      setLogs(l.items);
    } catch (e) {
      setMsg({ kind: 'error', text: `Could not load admin data: ${e.message}` });
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function provision(e) {
    e.preventDefault();
    try {
      await api('/admin/devices', { method: 'POST', body: form });
      setMsg({ kind: 'ok', text: `${form.deviceId} provisioned.` });
      setForm({ ...form, deviceId: '' });
      load();
    } catch (err) {
      setMsg({ kind: 'error', text: `Provision failed: ${err.message}` });
    }
  }

  async function retire(id) {
    if (!window.confirm(`Retire ${id}? Its owner will lose access.`)) return;
    try {
      await api(`/admin/devices/${id}`, { method: 'DELETE' });
      load();
    } catch (err) {
      setMsg({ kind: 'error', text: `Retire failed: ${err.message}` });
    }
  }

  return (
    <div className="container">
      <h1>Administration</h1>
      {msg && <div className={`alert ${msg.kind}`} role="status">{msg.text}</div>}

      <section className="card" style={{ marginTop: '1rem' }}>
        <h2>Device Registry</h2>
        <form className="row" onSubmit={provision} style={{ alignItems: 'flex-end', margin: '1rem 0' }}>
          <label className="field">Device ID
            <input value={form.deviceId} onChange={(e) => setForm({ ...form, deviceId: e.target.value })}
              pattern="node-[0-9]{2}" placeholder="node-04" required />
          </label>
          <label className="field">Gateway ID
            <input value={form.gatewayId} onChange={(e) => setForm({ ...form, gatewayId: e.target.value })} required />
          </label>
          <button className="btn primary" type="submit">Provision</button>
        </form>
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Device</th><th>Gateway</th><th>Status</th><th>Owner</th><th /></tr></thead>
            <tbody>
              {devices.map((d) => (
                <tr key={d.deviceId}>
                  <td>{d.deviceId}</td><td>{d.gatewayId}</td>
                  <td><span className={`badge ${d.status === 'retired' ? 'stale' : 'auto'}`}>{d.status}</span></td>
                  <td>{d.ownerSub || d.owner || '—'}</td>
                  <td>{d.status !== 'retired' && <button className="btn" onClick={() => retire(d.deviceId)}>Retire</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card" style={{ marginTop: '1.25rem' }}>
        <h2>Offline Recovery Logs</h2>
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Batch</th><th>Part</th><th>Gateway</th><th>Outage start</th><th>Outage end</th><th>Accepted</th><th>Rejected</th><th>Dropped</th></tr></thead>
            <tbody>
              {logs.length === 0 && <tr><td colSpan={8} className="meta">No recovery uploads yet.</td></tr>}
              {logs.map((l) => (
                <tr key={`${l.batchId}-${l.part}`}>
                  <td title={l.batchId}>{String(l.batchId).slice(0, 8)}</td>
                  <td>{l.part}/{l.parts}</td><td>{l.gatewayId}</td>
                  <td>{fmt(l.outageStart)}</td><td>{fmt(l.outageEnd)}</td>
                  <td>{l.accepted}</td><td>{l.rejected?.length ?? 0}</td><td>{l.droppedCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
