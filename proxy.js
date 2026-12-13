// Tiny reverse proxy for a local dev server: injects the picker script into HTML,
// strips frame-blocking headers, forwards WebSockets (HMR). http targets only.
const http = require('http');
const net = require('net');
const fs = require('fs');
const path = require('path');

const PICKER = fs.readFileSync(path.join(__dirname, 'picker.js'));
const PICKER_URL = '/__fe_inspector.js';
const TAG = `<script src="${PICKER_URL}"></script>`;

function startProxy(target) {
  const t = new URL(target);
  if (t.protocol !== 'http:') throw new Error('Only http:// targets are supported');
  const port = t.port || 80;

  const server = http.createServer((req, res) => {
    if (req.url === PICKER_URL) {
      res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' });
      return res.end(PICKER);
    }
    const up = http.request(
      { host: t.hostname, port, method: req.method, path: req.url,
        headers: { ...req.headers, host: t.host, 'accept-encoding': 'identity' } },
      (ur) => {
        const h = { ...ur.headers };
        delete h['x-frame-options'];
        if (h.location) h.location = h.location.replace(t.origin, '');
        if (!String(h['content-type']).includes('text/html')) {
          res.writeHead(ur.statusCode, h);
          return ur.pipe(res);
        }
        const chunks = [];
        ur.on('data', (c) => chunks.push(c));
        ur.on('end', () => {
          let html = Buffer.concat(chunks).toString('utf8');
          html = /<\/body>/i.test(html) ? html.replace(/<\/body>/i, () => TAG + '</body>') : html + TAG;
          // CSP could block the injected script; this is a dev tool, so drop it.
          delete h['content-security-policy'];
          delete h['etag'];
          delete h['transfer-encoding']; // body is rewritten and sent with a content-length
          h['content-length'] = Buffer.byteLength(html);
          res.writeHead(ur.statusCode, h);
          res.end(html);
        });
      });
    up.on('error', (e) => {
      res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(`Cannot reach ${t.origin} (${e.code || e.message || 'unknown error'}). Is the dev server running?`);
    });
    req.pipe(up);
  });

  server.on('upgrade', (req, sock, head) => {
    const up = net.connect(port, t.hostname, () => {
      let raw = `${req.method} ${req.url} HTTP/1.1\r\n`;
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        const k = req.rawHeaders[i];
        const v = /^host$/i.test(k) ? t.host : /^origin$/i.test(k) ? t.origin : req.rawHeaders[i + 1];
        raw += `${k}: ${v}\r\n`;
      }
      up.write(raw + '\r\n');
      up.write(head);
      sock.pipe(up);
      up.pipe(sock);
    });
    up.on('error', () => sock.destroy());
    sock.on('error', () => up.destroy());
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () =>
      resolve({ origin: `http://127.0.0.1:${server.address().port}`, close: () => server.close() }));
  });
}

module.exports = { startProxy, PICKER_URL };
