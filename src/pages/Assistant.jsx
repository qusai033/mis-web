// Read-only assistant chat. The backend retrieves device state BEFORE calling the LLM;
// this page only sends the question and displays the grounded answer.
import { useState } from 'react';
import { api, USE_MOCK } from '../api';

export default function Assistant() {
  const [messages, setMessages] = useState([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);

  async function ask(e) {
    e.preventDefault();
    const question = q.trim();
    if (!question) return;
    setMessages((m) => [...m, { role: 'user', text: question }]);
    setQ('');
    setBusy(true);
    try {
      const { answer } = await api('/assistant', { method: 'POST', body: { question } });
      setMessages((m) => [...m, { role: 'assistant', text: answer }]);
    } catch (err) {
      setMessages((m) => [...m, { role: 'error', text: `Assistant unavailable: ${err.message}` }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container">
      <h1>Device Assistant</h1>
      <p className="meta">Read-only. Answers use your devices' latest reported data. Use the Dashboard to change devices.
        {USE_MOCK && ' (Mock responses: no LLM connected yet.)'}</p>
      <div className="chat card" aria-live="polite">
        {messages.length === 0 && <p className="meta">Try: "What is the temperature on node-01?"</p>}
        {messages.map((m, i) => <div key={i} className={`bubble ${m.role}`}>{m.text}</div>)}
        {busy && <div className="bubble assistant">Retrieving device data…</div>}
      </div>
      <form className="row" onSubmit={ask} style={{ marginTop: '.75rem' }}>
        <label className="field" style={{ flex: '1 1 300px' }}>
          <span className="sr-only">Question</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask about node-01 or node-02" maxLength={500} />
        </label>
        <button className="btn primary" disabled={busy} type="submit">Ask</button>
      </form>
    </div>
  );
}
