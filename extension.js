const vscode = require('vscode');
const { startProxy } = require('./proxy');
const { html } = require('./webview');
const { marker, idsIn, AGENT_NOTE } = require('./notes');

let panel;
const written = []; // last texts we wrote, so the file watcher can tell our own writes from the agent's edits

// every non-empty line of the note becomes one bullet
const bullets = (note) => note.split('\n').map((l) => l.trim().replace(/^[-*•]\s*/, '')).filter(Boolean).map((l) => '- ' + l).join('\n');

// forFile: the notes file carries the instruction to delete finished sections; clipboard copies do not
function toMarkdown(entries, forFile) {
  if (!entries.length) return '# Requested changes\n\n(none yet)\n';
  const body = entries.map((e, i) =>
    `## ${i + 1}. \`${e.selector}\`\n${marker(e.id)}\nPage: ${e.path}\n` +
    (e.source ? `Source: ${vscode.workspace.asRelativePath(vscode.Uri.file(e.source.file))}:${parseInt(e.source.loc, 10)}` +
      (e.source.exact ? '' : ' (closest ancestor with a known source)') + '\n' : '') + '\n' +
    'Changes:\n' + (bullets(e.note) || '- (no comment)') + '\n\n' +
    '````html\n' + e.html + '\n````\n').join('\n');
  return '# Requested changes\n\n' + (forFile ? AGENT_NOTE + '\n\n' : '') + body;
}

function fileUri() {
  const folder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
  if (!folder) throw new Error('Open a folder first: the notes file lives in the workspace.');
  const rel = vscode.workspace.getConfiguration('feInspector').get('file');
  return vscode.Uri.joinPath(folder.uri, ...rel.split('/'));
}

// Writes are queued so they land in order; the text is built when its turn comes, so the newest entries always win.
let queue = Promise.resolve();
function writeFile(getEntries) {
  const job = queue.then(async () => {
    const uri = fileUri();
    const text = toMarkdown(getEntries(), true);
    written.push(text);
    if (written.length > 10) written.shift();
    await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(uri, '..'));
    await vscode.workspace.fs.writeFile(uri, Buffer.from(text, 'utf8'));
    return uri;
  });
  queue = job.catch(() => {});
  return job;
}

const history = (context) => context.globalState.get('urls', []);

const tabFor = (uri) => vscode.window.tabGroups.all.flatMap((g) => g.tabs)
  .find((t) => t.input && t.input.uri && t.input.uri.toString() === uri.toString());

function open(context) {
  if (panel) return panel.reveal();
  panel = vscode.window.createWebviewPanel('feInspector', 'FE Inspector', vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
  const proxies = new Map(); // target origin -> proxy
  let entries = [];
  const nonce = Math.random().toString(36).slice(2);
  const status = (text) => panel.webview.postMessage({ type: 'status', text });
  panel.webview.html = html(nonce);

  panel.webview.onDidReceiveMessage(async (m) => {
    try {
      if (m.type === 'go') {
        const raw = /^[a-z]+:\/\//i.test(m.url) ? m.url : 'http://' + m.url;
        const u = new URL(raw);
        let p = proxies.get(u.origin);
        if (!p) { p = await startProxy(u.origin); proxies.set(u.origin, p); }
        const path = u.pathname + u.search + u.hash;
        panel.webview.postMessage({ type: 'loaded', origin: u.origin, path, src: p.origin + path });
        status('Loaded ' + u.origin + path);
        // most recent first, no duplicates, last 8 kept across sessions
        const urls = [u.origin + path, ...history(context).filter((x) => x !== u.origin + path)].slice(0, 8);
        await context.globalState.update('urls', urls);
        panel.webview.postMessage({ type: 'history', urls });
      } else if (m.type === 'ready') {
        panel.webview.postMessage({ type: 'history', urls: history(context) });
      } else if (m.type === 'entries') {
        entries = m.entries;
        await writeFile(() => entries);
      } else if (m.type === 'picked') {
        // Show the source line in the background (focus stays in the panel); the notes file carries it to the chat.
        const uri = vscode.Uri.file(m.source.file);
        const doc = await vscode.workspace.openTextDocument(uri);
        const line = Math.min(Math.max(parseInt(m.source.loc, 10) - 1, 0), doc.lineCount - 1);
        // never in the browser's own group, or the source tab would cover the browser tab
        const col = panel.viewColumn === vscode.ViewColumn.One ? vscode.ViewColumn.Two : vscode.ViewColumn.One;
        await vscode.window.showTextDocument(doc, {
          viewColumn: col, preview: true, preserveFocus: true,
          selection: new vscode.Range(line, 0, line, doc.lineAt(line).text.length),
        });
        status('Added. Source: ' + vscode.workspace.asRelativePath(uri) + ':' + (line + 1));
      } else if (m.type === 'copy') {
        await vscode.env.clipboard.writeText(toMarkdown(entries));
        status('All elements copied. Paste into any chat with Ctrl+V.');
      } else if (m.type === 'send' && m.agent === 'antigravity') {
        // Antigravity has no working text-insert command (sendPromptToAgentPanel did nothing in testing,
        // openAgent closes and reopens the Antigravity window): just copy and let the user paste.
        await writeFile(() => entries);
        await vscode.env.clipboard.writeText(toMarkdown(entries));
        status('Copied for Antigravity. Click into its agent chat and press Ctrl+V.');
        vscode.window.showInformationMessage('FE Inspector: changes copied. Press Ctrl+V in the Antigravity chat.');
      } else if (m.type === 'send') {
        const uri = await writeFile(() => entries);
        // insertAtMention uses the active editor, so the file has to be shown briefly; close it again if we opened it
        const wasOpen = !!tabFor(uri);
        const doc = await vscode.workspace.openTextDocument(uri);
        await vscode.window.showTextDocument(doc, { preview: true, selection: new vscode.Range(0, 0, 0, 0) });
        try {
          await vscode.commands.executeCommand('claude-vscode.insertAtMention');
          status('Sent ' + vscode.workspace.asRelativePath(uri) + ' to the Claude Code chat.');
        } catch {
          await vscode.env.clipboard.writeText('@' + vscode.workspace.asRelativePath(uri));
          status('Claude Code command not found; copied @-reference to the clipboard instead.');
        }
        const tab = !wasOpen && tabFor(uri);
        if (tab) await vscode.window.tabGroups.close(tab);
      }
    } catch (e) {
      status('Error: ' + e.message);
    }
  }, null, context.subscriptions);

  // The agent deletes a section once it has implemented it. Drop those items from the panel too,
  // otherwise the next panel write would put them back.
  let watcher;
  try {
    const folder = vscode.workspace.workspaceFolders[0];
    watcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(folder, vscode.workspace.getConfiguration('feInspector').get('file')));
    watcher.onDidChange(async () => {
      try {
        const text = Buffer.from(await vscode.workspace.fs.readFile(fileUri())).toString('utf8');
        if (written.includes(text)) return; // our own write
        const ids = idsIn(text);
        const kept = entries.filter((e) => ids.has(e.id));
        if (kept.length === entries.length) return;
        const done = entries.length - kept.length;
        entries = kept;
        panel.webview.postMessage({ type: 'entries-set', entries });
        await writeFile(() => entries); // renumber the file
        status(done + ' change(s) done and removed by the agent.');
      } catch (e) {
        status('Error: ' + e.message);
      }
    });
  } catch { /* no workspace folder: nothing to watch */ }

  panel.onDidDispose(() => {
    proxies.forEach((p) => p.close());
    if (watcher) watcher.dispose();
    panel = undefined;
  });
}

function activate(context) {
  context.subscriptions.push(vscode.commands.registerCommand('feInspector.open', () => open(context)));
  context.subscriptions.push(vscode.commands.registerCommand('feInspector.copyMcpInstructions', async () => {
    const script = context.extensionPath.replace(/\\/g, '/') + '/mcp.js';
    const rel = vscode.workspace.getConfiguration('feInspector').get('file');
    const extra = rel === 'temp/fe-inspector.md' ? '' : ` "${rel}"`; // only needed when the notes file was moved
    const args = JSON.stringify([script, ...(extra ? [rel] : [])]);
    await vscode.env.clipboard.writeText(
`Please install the FE Inspector MCP server for me. It is a stdio server (Node.js, no dependencies) with one
read-only tool, get_requested_changes, that returns the UI changes I marked in the FE Inspector browser panel.

Claude Code (run in my project folder):
  claude mcp add fe-inspector -- node "${script}"${extra}

Any other MCP client (Antigravity, Gemini, Copilot, ...): add this server to its MCP configuration:
  { "mcpServers": { "fe-inspector": { "command": "node", "args": ${args} } } }

The notes file is ${rel}, relative to the working directory of the agent; it can also be set with the
FE_INSPECTOR_FILE environment variable. After adding the server, reload or restart the MCP servers and check that
get_requested_changes is listed. From then on, when I say "look at the changes I marked", call that tool and
implement each item. When an item is done, delete its section from the notes file.
`);
    vscode.window.showInformationMessage('FE Inspector: MCP install instructions copied. Paste them into your agent chat.');
  }));
  // The side bar view is an empty tree whose welcome content (package.json viewsWelcome) holds the buttons.
  context.subscriptions.push(vscode.window.registerTreeDataProvider('feInspector.launcher',
    { getTreeItem: (e) => e, getChildren: () => [] }));
}

module.exports = { activate, deactivate() {} };
