// Third-party resources + AI-usage disclosure (both required by the project brief).
const refs = [
  ['React', 'https://react.dev'],
  ['Vite', 'https://vitejs.dev'],
  ['React Router', 'https://reactrouter.com'],
  ['AWS Amplify JavaScript', 'https://docs.amplify.aws'],
  ['Amplify UI (Authenticator)', 'https://ui.docs.amplify.aws'],
  ['AWS IoT Device SDK v2 for Python', 'https://github.com/aws/aws-iot-device-sdk-python-v2'],
  ['AWS SDK for Python (boto3)', 'https://boto3.amazonaws.com/v1/documentation/api/latest/index.html'],
];

export default function References() {
  return (
    <div className="container">
      <h1>References</h1>
      <section className="card">
        <h2>Libraries, APIs &amp; External Code</h2>
        <ul>{refs.map(([n, u]) => <li key={u}><a href={u} target="_blank" rel="noreferrer">{n}</a></li>)}</ul>
      </section>
      <section className="card" style={{ marginTop: '1.25rem' }}>
        <h2>AI Tool Usage</h2>
        <p>TODO: name each AI tool, what it was used for (for example, scaffolding the data contract,
          mock gateway, and UI), and how the team reviewed and modified its output.</p>
      </section>
    </div>
  );
}
