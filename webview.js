// HTML of the browser panel: top bar (nav, address, pick), full-width page, collapsible changes drawer, bottom bar.
function html(nonce) {
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src http://127.0.0.1:*; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'">
<style>
  :root{--accent:#0a84ff;--bar:var(--vscode-sideBar-background,var(--vscode-editor-background));--line:var(--vscode-panel-border,#444)}
  /* VS Code adds 0 20px body padding to every webview: that was the missing full width */
  html,body{height:100%;margin:0;padding:0;display:flex;flex-direction:column;font-family:var(--vscode-font-family);font-size:13px;color:var(--vscode-foreground)}
  button,input,textarea{font:inherit}
  button{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:5px 14px;border:0;border-radius:999px;cursor:pointer;
    color:var(--vscode-button-secondaryForeground,var(--vscode-foreground));background:var(--vscode-button-secondaryBackground,#3a3d41);white-space:nowrap}
  button:hover:not(:disabled){filter:brightness(1.2)}
  button:disabled{opacity:.45;cursor:default}
  button.primary{color:var(--vscode-button-foreground,#fff);background:var(--vscode-button-background,var(--accent))}
  button.icon{width:30px;height:30px;padding:0;font-size:15px;background:transparent;color:var(--vscode-foreground)}
  button.icon:hover:not(:disabled){background:var(--vscode-toolbar-hoverBackground,rgba(255,255,255,.12));filter:none}
  /* pick toggle: a visible switch, grey track when off, accent track and right knob when on */
  #pick{padding-right:10px}
  #pick .sw{position:relative;width:28px;height:16px;border-radius:8px;background:rgba(128,128,128,.55);transition:background .15s}
  #pick .sw::after{content:"";position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:50%;background:#fff;transition:left .15s}
  #pick.on{background:var(--accent);color:#fff}
  #pick.on .sw{background:rgba(255,255,255,.35)}
  #pick.on .sw::after{left:14px}
  button svg{width:16px;height:16px;flex:none}
  #urlwrap{position:relative;flex:1;min-width:0;display:flex}
  #hist{position:absolute;left:0;right:0;top:calc(100% + 4px);z-index:10;padding:4px;border:1px solid var(--line);border-radius:12px;
    background:var(--vscode-editorWidget-background,var(--vscode-editor-background));box-shadow:0 6px 20px rgba(0,0,0,.35)}
  #hist[hidden]{display:none}
  #hist div{padding:6px 12px;border-radius:8px;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  #hist div:hover{background:var(--vscode-list-hoverBackground,rgba(255,255,255,.1))}
  .bar{display:flex;align-items:center;gap:6px;padding:6px 10px;background:var(--bar)}
  #top{border-bottom:1px solid var(--line)}
  #bottom{border-top:1px solid var(--line);font-size:12px}
  #url{flex:1;min-width:0;padding:6px 14px;border:1px solid var(--vscode-input-border,var(--line));border-radius:999px;outline:0;
    color:var(--vscode-input-foreground);background:var(--vscode-input-background)}
  #url:focus{border-color:var(--accent)}
  iframe{flex:1;min-height:0;width:100%;border:0;background:#fff}
  #msg{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--vscode-descriptionForeground)}
  #drawer{max-height:45%;display:flex;flex-direction:column;border-top:1px solid var(--line);background:var(--bar)}
  #drawer[hidden]{display:none}
  #dhead{display:flex;justify-content:space-between;align-items:center;padding:6px 10px;font-weight:600}
  #list{overflow:auto;padding:0 10px 10px}
  .entry{margin-bottom:8px;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:var(--vscode-editor-background)}
  .h{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;font-size:12px;font-family:var(--vscode-editor-font-family)}
  .h span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .h button{width:24px;height:24px;padding:0;background:transparent}
  textarea{width:100%;box-sizing:border-box;min-height:40px;padding:6px 10px;resize:vertical;border:1px solid var(--vscode-input-border,var(--line));
    border-radius:8px;outline:0;color:var(--vscode-input-foreground);background:var(--vscode-input-background)}
  textarea:focus{border-color:var(--accent)}
</style></head><body>
<form id="top" class="bar">
  <button type="button" class="icon" id="back" title="Back">←</button>
  <button type="button" class="icon" id="fwd" title="Forward">→</button>
  <button type="button" class="icon" id="reload" title="Reload">↻</button>
  <div id="urlwrap"><input id="url" placeholder="http://localhost:4321" spellcheck="false" autocomplete="off"><div id="hist" hidden></div></div>
  <button type="button" id="pick" aria-pressed="false" title="Toggle: click elements on the page and describe the changes. Holding Shift picks once.">⌖ Pick element <span class="sw"></span></button>
</form>
<iframe id="frame"></iframe>
<div id="drawer" hidden>
  <div id="dhead"><span>Requested changes</span><button type="button" id="clear">Clear all</button></div>
  <div id="list"></div>
</div>
<div id="bottom" class="bar">
  <button type="button" id="toggle" title="Show or hide the picked elements">▸ Changes (0)</button>
  <span id="msg">Enter a local URL and press Enter. Pick elements, describe the changes, then send them all at once.</span>
  <button type="button" id="copy" disabled>Copy all</button>
  <button type="button" class="send primary" data-agent="claude" title="Send to Claude Code" disabled>Send <span>→</span>
    <svg viewBox="0 0 24 24" fill="none" stroke="#D97757" stroke-width="2.6" stroke-linecap="round"><path d="M12 2.5v19M2.5 12h19M5.3 5.3l13.4 13.4M18.7 5.3L5.3 18.7"/></svg></button>
  <button type="button" class="send" data-agent="antigravity" title="Copy for the Antigravity agent (Gemini), then press Ctrl+V in its chat" disabled>Send <span>→</span>
    <svg viewBox="0 0 24 24"><defs><linearGradient id="gem" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4285f4"/><stop offset="1" stop-color="#b57bee"/></linearGradient></defs>
    <path fill="url(#gem)" d="M12 1.5C12.9 7.6 16.4 11.1 22.5 12 16.4 12.9 12.9 16.4 12 22.5 11.1 16.4 7.6 12.9 1.5 12 7.6 11.1 11.1 7.6 12 1.5Z"/></svg></button>
</div>
<script nonce="${nonce}">
  const vs = acquireVsCodeApi();
  const $ = (id) => document.getElementById(id);
  const frameWin = () => $('frame').contentWindow;
  let origin = '';
  let entries = [];
  const sync = () => vs.postMessage({ type: 'entries', entries });
  const syncMarkers = () => frameWin() && frameWin().postMessage(
    { type: 'picker-sync', entries: entries.map((e, i) => ({ n: i + 1, path: e.path, selector: e.selector })) }, '*');
  const toFrame = (m) => frameWin() && frameWin().postMessage(m, '*');

  function setDrawer(open) {
    $('drawer').hidden = !open;
    $('toggle').textContent = (open ? '▾' : '▸') + ' Changes (' + entries.length + ')';
  }

  function render() {
    syncMarkers();
    document.querySelectorAll('.send, #copy').forEach((b) => { b.disabled = !entries.length; });
    if (!entries.length) $('drawer').hidden = true;
    setDrawer(!$('drawer').hidden);
    const list = $('list');
    list.textContent = '';
    entries.forEach((en, i) => {
      const d = document.createElement('div'); d.className = 'entry';
      const h = document.createElement('div'); h.className = 'h';
      const t = document.createElement('span'); t.textContent = (i + 1) + '. ' + en.selector; t.title = en.html.slice(0, 500);
      const x = document.createElement('button'); x.textContent = '✕'; x.title = 'Remove';
      x.onclick = () => { entries.splice(i, 1); render(); sync(); };
      h.append(t, x);
      const ta = document.createElement('textarea'); ta.placeholder = 'What should change? One point per line.'; ta.value = en.note;
      ta.oninput = () => { en.note = ta.value; sync(); };
      d.append(h, ta); list.append(d);
    });
  }

  $('top').onsubmit = (e) => { e.preventDefault(); vs.postMessage({ type: 'go', url: $('url').value }); };
  $('back').onclick = () => toFrame({ type: 'nav', dir: 'back' });
  $('fwd').onclick = () => toFrame({ type: 'nav', dir: 'forward' });
  $('reload').onclick = () => toFrame({ type: 'nav', dir: 'reload' });
  $('pick').onclick = () => toFrame({ type: 'picker-toggle' });
  $('toggle').onclick = () => setDrawer($('drawer').hidden);
  document.querySelectorAll('.send').forEach((b) => { b.onclick = () => vs.postMessage({ type: 'send', agent: b.dataset.agent }); });
  $('copy').onclick = () => vs.postMessage({ type: 'copy' });
  $('clear').onclick = () => { entries = []; render(); sync(); };

  // ---- address history dropdown (last 8 pages, kept by the extension) ----
  let urls = [];
  const hist = $('hist');
  function showHist(filter) {
    const q = (filter || '').toLowerCase();
    const items = urls.filter((u) => u.toLowerCase().includes(q));
    hist.textContent = '';
    items.forEach((u) => {
      const d = document.createElement('div');
      d.textContent = u;
      d.onmousedown = (e) => { // mousedown: fires before the input loses focus and hides the list
        e.preventDefault();
        hist.hidden = true;
        $('url').value = u;
        vs.postMessage({ type: 'go', url: u });
      };
      hist.append(d);
    });
    hist.hidden = !items.length;
  }
  $('url').onfocus = $('url').onclick = () => showHist('');
  $('url').oninput = () => showHist($('url').value);
  $('url').onblur = () => { hist.hidden = true; };
  $('url').onkeydown = (e) => { if (e.key === 'Escape') hist.hidden = true; };

  // Shift held while focus is in the panel (not in a text field): ask the page to pick once
  const typing = (t) => t && /^(INPUT|TEXTAREA)$/.test(t.tagName);
  window.addEventListener('keydown', (e) => { if (e.key === 'Shift' && !e.repeat && !typing(e.target)) toFrame({ type: 'shift', down: true }); });
  window.addEventListener('keyup', (e) => { if (e.key === 'Shift') toFrame({ type: 'shift', down: false }); });
  window.addEventListener('blur', () => toFrame({ type: 'shift', down: false }));

  window.addEventListener('message', (e) => {
    const d = e.data || {};
    if (e.source !== frameWin()) { // from the extension host
      if (d.type === 'loaded') { origin = d.origin; $('url').value = d.origin + d.path; $('frame').src = d.src; hist.hidden = true; }
      if (d.type === 'status') $('msg').textContent = d.text;
      if (d.type === 'history') urls = d.urls;
      if (d.type === 'entries-set') { entries = d.entries; render(); } // the agent finished some items
      return;
    }
    if (d.type === 'location') { // the page (re)loaded or navigated: show its markers again
      if (origin) $('url').value = origin + d.path;
      syncMarkers();
    }
    if (d.type === 'picker-state') {
      $('pick').classList.toggle('on', d.on);
      $('pick').setAttribute('aria-pressed', d.on);
    }
    if (d.type === 'element-picked') {
      entries.push({ id: Math.random().toString(36).slice(2, 8), path: d.path, selector: d.selector, html: d.html, source: d.source, note: d.note });
      render(); sync();
      if (d.source) vs.postMessage({ type: 'picked', source: d.source });
    }
  });
  vs.postMessage({ type: 'ready' });
</script></body></html>`;
}

module.exports = { html };
