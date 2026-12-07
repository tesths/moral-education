import http from 'node:http';
const TARGET = 'https://deyu-stage.dididigu.com';
const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Accept');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  let body = [];
  for await (const c of req) body.push(c);
  body = Buffer.concat(body);
  try {
    const upstream = await fetch(TARGET + req.url, {
      method: req.method,
      headers: { 'Content-Type': req.headers['content-type'] || 'application/json', ...(req.headers.authorization ? { Authorization: req.headers.authorization } : {}) },
      body: ['GET','HEAD'].includes(req.method) ? undefined : body,
    });
    const text = await upstream.text();
    res.writeHead(upstream.status, { 'Content-Type': upstream.headers.get('content-type') || 'application/json' });
    res.end(text);
  } catch (e) { res.writeHead(502); res.end(JSON.stringify({ statusMessage: 'proxy error: ' + e.message })); }
});
server.listen(8795, '127.0.0.1', () => console.log('CORS proxy on http://127.0.0.1:8795 -> ' + TARGET));
