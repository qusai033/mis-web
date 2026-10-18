// Project + team page (required). Replace every TODO before submission.
const team = [
  { name: 'TODO Name', role: 'Cloud & Web', work: 'AWS IoT rules, DynamoDB, API Gateway/Lambda, Cognito, React frontend.' },
  { name: 'TODO Name', role: 'Gateway', work: 'TODO: ESP32-S3 BLE central, MQTT/TLS, offline buffer.' },
  { name: 'TODO Name', role: 'Sensor Nodes', work: 'TODO: nRF52840 sensing, auto control, BLE service.' },
];

const flow = ['Sensor Node 1 & 2 (nRF52840)', 'BLE', 'ESP32-S3 Gateway', 'MQTT over TLS',
  'AWS IoT Core', 'IoT Rules → DynamoDB', 'API Gateway + Lambda', 'Web App (HTTPS)'];

export default function Home() {
  return (
    <>
      <section className="hero">
        <div className="container">
          <h1>Make It Smart: Sense, Connect, Control</h1>
          <p>TODO: one-sentence description of your application (for example, smart ventilation).</p>
        </div>
      </section>
      <div className="container">
        <div className="grid">
          <section className="card"><h2>Application</h2><p>TODO: what problem the system solves.</p></section>
          <section className="card"><h2>Sensors &amp; Outputs</h2>
            <ul><li>Temperature &amp; humidity sensor (per node)</li><li>LED output (per node)</li></ul></section>
          <section className="card"><h2>Automatic Control</h2>
            <p>In auto mode, each node turns its output on when temperature or humidity reaches its configured
              threshold. Users can override in manual mode and return to auto at any time.</p></section>
        </div>

        <section className="card" style={{ marginTop: '1.25rem' }}>
          <h2>System Architecture</h2>
          <ol className="flow">{flow.map((f) => <li key={f}>{f}</li>)}</ol>
          <p className="meta">Commands travel the reverse path: Web App → API → IoT Core → Gateway → BLE → target node.</p>
        </section>

        <h2 className="section-title">Team</h2>
        <div className="grid">
          {team.map((m) => (
            <article className="card" key={m.name + m.role}>
              <h3>{m.name}</h3><p className="meta">{m.role}</p><p>{m.work}</p>
            </article>
          ))}
        </div>
      </div>
    </>
  );
}
