#!/usr/bin/env node
// Minimal MCP server (stdio, newline-delimited JSON-RPC, no dependencies).
// One read-only tool: returns the notes file written by the FE Inspector panel.
// Usage: node mcp.js [file]   (default: $FE_INSPECTOR_FILE or ./temp/fe-inspector.md, relative to the cwd)
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const FILE = path.resolve(process.argv[2] || process.env.FE_INSPECTOR_FILE || path.join('temp', 'fe-inspector.md'));

const TOOL = {
  name: 'get_requested_changes',
  description:
    'Returns the UI changes the user marked in the FE Inspector browser panel: for each picked element the page, ' +
    'CSS selector, source file:line (when known), a bullet list of requested changes and the element HTML. ' +
    'Call it when the user refers to elements or changes they marked in the browser.',
  inputSchema: { type: 'object', properties: {} },
};

function handle(msg) {
  switch (msg.method) {
    case 'initialize':
      return {
        protocolVersion: (msg.params && msg.params.protocolVersion) || '2025-03-26',
        capabilities: { tools: {} },
        serverInfo: { name: 'fe-inspector', version: '0.0.1' },
      };
    case 'ping':
      return {};
    case 'tools/list':
      return { tools: [TOOL] };
    case 'tools/call': {
      if (!msg.params || msg.params.name !== TOOL.name) throw { code: -32602, message: 'Unknown tool' };
      let text;
      try { text = fs.readFileSync(FILE, 'utf8'); }
      catch { text = `No elements picked yet (${FILE} does not exist).`; }
      return { content: [{ type: 'text', text }] };
    }
    default:
      throw { code: -32601, message: 'Method not found: ' + msg.method };
  }
}

const send = (o) => process.stdout.write(JSON.stringify(o) + '\n');

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
  if (msg.id === undefined) return; // notification (e.g. notifications/initialized): no reply
  try {
    send({ jsonrpc: '2.0', id: msg.id, result: handle(msg) });
  } catch (e) {
    send({ jsonrpc: '2.0', id: msg.id, error: { code: e.code || -32603, message: e.message || String(e) } });
  }
});
