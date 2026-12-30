// Development only. Use synthetic data. A null origin does not identify a trusted app.
// Run with node examples/local-receiver.cjs and paste the printed URL into a workflow.
const http = require('node:http');

function localReceiver(onResponse) {
  return http.createServer(async (req, res) => {
    const host = '127.0.0.1:' + req.socket.localPort;
    if (req.headers.host !== host || req.url !== '/responses') return res.writeHead(404).end();
    if (req.headers.origin !== 'null' && req.headers.origin !== 'http://' + host)
      return res.writeHead(403).end();
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'POST');
    if (req.method === 'OPTIONS') return res.writeHead(204).end();
    if (req.method !== 'POST') return res.writeHead(405).end();
    if (req.headers['content-type'] !== 'application/json') return res.writeHead(415).end();
    try {
      let bytes = 0;
      const chunks = [];
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > 65536) return res.writeHead(413).end();
        chunks.push(chunk);
      }
      const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (
        !data ||
        typeof data !== 'object' ||
        Array.isArray(data) ||
        !Object.values(data).every((rows) => Array.isArray(rows))
      )
        return res.writeHead(400).end();
      onResponse(data);
      res.writeHead(204).end();
    } catch {
      res.writeHead(400).end();
    }
  });
}

module.exports = localReceiver;
if (require.main === module) {
  const server = localReceiver((data) => console.log(JSON.stringify(data, null, 2)));
  server.listen(0, '127.0.0.1', () => {
    console.log('Local test receiver · synthetic data only · Ctrl+C to stop');
    console.log('http://127.0.0.1:' + server.address().port + '/responses');
  });
}
