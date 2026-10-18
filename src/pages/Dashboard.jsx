// Lists the user's nodes (one NodeCard each) and lets a standard user claim an available ID.
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import NodeCard from '../NodeCard';

export default function Dashboard() {
  const [devices, setDevices] = useState(null);
  const [error, setError] = useState(null);
  const [claimId, setClaimId] = useState('');
  const [msg, setMsg] = useState(null);

  const load = useCallback(() => {
    api('/devices')
      .then((d) => { setDevices(d.devices); setError(null); })
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => { load(); }, [load]);

  async function claim(e) {
    e.preventDefault();
    const id = claimId.trim();
    if (!id) return;
    setMsg(null);
    try {
      await api('/devices/claim', { method: 'POST', body: { deviceId: id } });
      setMsg({ kind: 'ok', text: `${id} was added to your account.` });
      setClaimId('');
      load();
    } catch (err) {
      setMsg({ kind: 'error', text: `Could not add device: ${err.message}` });
    }
  }

  return (
    <div className="container">
      <div className="row page-head">
        <h1>My Nodes</h1>
        <form className="row" onSubmit={claim} aria-label="Add a device">
          <label className="field">Device ID
            <input value={claimId} onChange={(e) => setClaimId(e.target.value)}
              placeholder="node-03" pattern="node-[0-9]{2}" required />
          </label>
          <button className="btn primary" type="submit">Add device</button>
        </form>
      </div>
      {msg && <div className={`alert ${msg.kind}`} role="status">{msg.text}</div>}
      {error && <div className="alert error" role="alert">Could not load devices: {error}</div>}
      {!devices && !error && <p className="meta">Loading…</p>}
      {devices?.length === 0 && <div className="alert info">No nodes registered yet. Add a device ID above.</div>}
      <div className="grid" style={{ marginTop: '1rem' }}>
        {devices?.map((d) => <NodeCard key={d.deviceId} deviceId={d.deviceId} />)}
      </div>
    </div>
  );
}
