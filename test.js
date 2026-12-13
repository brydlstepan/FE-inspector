// Self-test for proxy.js: node test.js
const http = require('http');
const net = require('net');
const assert = require('assert');
const zlib = require('zlib');
const { startProxy, PICKER_URL } = require('./proxy');

const get = (url) => new Promise((res, rej) =>
  http.get(url, (r) => { const c = []; r.on('data', (d) => c.push(d)); r.on('end', () => res({ r, body: Buffer.concat(c).toString() })); }).on('error', rej));

(async () => {
  const target = http.createServer((req, res) => {
    if (req.url === '/page') {
      res.writeHead(200, { 'content-type': 'text/html', 'x-frame-options': 'DENY', 'content-security-policy': "default-src 'self'" });
      res.end('<html><body><h1>hi</h1></body></html>');
    } else if (req.url === '/gz') {
      // an identity-only proxy must never receive gzip
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(req.headers['accept-encoding'] === 'identity' ? '<p>ok</p>' : zlib.gzipSync('x'));
    } else if (req.url === '/redir') {
      res.writeHead(302, { location: `http://127.0.0.1:${target.address().port}/page` });
      res.end();
    } else { res.writeHead(200, { 'content-type': 'text/css' }); res.end('a{}'); }
  });
  target.on('upgrade', (req, sock) => {
    sock.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n');
    sock.on('data', (d) => sock.write(d));
  });
  await new Promise((r) => target.listen(0, '127.0.0.1', r));
  const p = await startProxy(`http://127.0.0.1:${target.address().port}`);

  let { r, body } = await get(p.origin + '/page');
  assert(body.includes(`<script src="${PICKER_URL}"></script></body>`), 'script injected');
  assert(!r.headers['x-frame-options'] && !r.headers['content-security-policy'], 'headers stripped');
  assert.equal(r.headers['content-length'], String(Buffer.byteLength(body)), 'content-length fixed');

  ({ body } = await get(p.origin + '/gz'));
  assert(body.startsWith('<p>ok</p>'), 'identity encoding requested');

  ({ r } = await get(p.origin + '/redir'));
  assert.equal(r.headers.location, '/page', 'redirect stays on proxy');

  ({ r, body } = await get(p.origin + '/a.css'));
  assert.equal(body, 'a{}', 'non-HTML untouched');

  ({ body } = await get(p.origin + PICKER_URL));
  assert(body.includes('__feInspector'), 'picker served');

  await new Promise((resolve, reject) => {
    const s = net.connect(new URL(p.origin).port, '127.0.0.1', () =>
      s.write('GET /ws HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n'));
    let got = '';
    s.on('data', (d) => {
      got += d;
      if (got.includes('101') && !got.includes('ping')) s.write('ping');
      if (got.endsWith('ping')) { s.destroy(); resolve(); }
    });
    s.on('error', reject);
  });

  assert.throws(() => startProxy('https://localhost'), /http/);
  p.close(); target.close();

  // notes file: which sections are still present after the agent deleted some
  const { marker, idsIn } = require('./notes');
  const doc = `# Requested changes\n\n## 1. \`a\`\n${marker('aaa')}\n- x\n\n## 3. \`c\`\r\n${marker('ccc')}\r\n- z\n`;
  assert.deepEqual([...idsIn(doc)], ['aaa', 'ccc'], 'ids found, CRLF tolerated');
  assert.equal(idsIn('# Requested changes\n\n(none yet)\n').size, 0, 'empty file has no ids');

  // MCP server: handshake, tool list, reading the notes file, missing file, unknown method
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const { spawn } = require('child_process');
  const notes = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ep-')), 'notes.md');
  const ask = (file, requests) => new Promise((resolve, reject) => {
    const c = spawn(process.execPath, [path.join(__dirname, 'mcp.js'), file]);
    const out = [];
    let buf = '';
    c.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { out.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); }
      if (out.length === requests.filter((r) => r.id !== undefined).length) { c.kill(); resolve(out); }
    });
    c.on('error', reject);
    requests.forEach((r) => c.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...r }) + '\n'));
  });
  const call = { id: 3, method: 'tools/call', params: { name: 'get_requested_changes', arguments: {} } };
  const base = [
    { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
    { method: 'notifications/initialized' },
    { id: 2, method: 'tools/list' },
  ];
  let out = await ask(notes, [...base, call, { id: 4, method: 'nope' }]);
  assert.equal(out[0].result.protocolVersion, '2025-06-18', 'protocol version echoed');
  assert.equal(out[1].result.tools[0].name, 'get_requested_changes', 'tool listed');
  assert(out[2].result.content[0].text.includes('does not exist'), 'missing file handled');
  assert.equal(out[3].error.code, -32601, 'unknown method rejected');
  fs.writeFileSync(notes, '# Requested changes\n- bigger heading\n');
  out = await ask(notes, [call]);
  assert(out[0].result.content[0].text.includes('bigger heading'), 'notes file returned');
  console.log('OK');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
