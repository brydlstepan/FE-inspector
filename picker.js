// Injected into the page by the proxy. Talks to the VS Code panel via postMessage.
(() => {
  if (window.__feInspector) return;
  window.__feInspector = true;
  const MAX = 6000; // characters of outerHTML kept per element

  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;display:none;' +
    'border:2px solid #0a84ff;background:rgba(10,132,255,.15)';
  document.documentElement.appendChild(box);

  let pop = null;
  let markers = [];
  let lastSync = [];

  const selector = (el) => {
    const parts = [];
    for (; el && el.nodeType === 1 && el !== document.documentElement; el = el.parentElement) {
      if (el.id) { parts.unshift('#' + CSS.escape(el.id)); break; }
      let s = el.localName;
      const same = [...el.parentElement.children].filter((c) => c.localName === el.localName);
      if (same.length > 1) s += ':nth-of-type(' + (same.indexOf(el) + 1) + ')';
      parts.unshift(s);
    }
    return parts.join(' > ');
  };

  const here = () => location.pathname + location.search;

  // ---- numbered markers on already commented elements ----
  function syncMarkers(list) {
    lastSync = list;
    markers.forEach((m) => m.remove());
    markers = [];
    for (const it of list) {
      if (it.path !== here()) continue;
      let el = null;
      try { el = document.querySelector(it.selector); } catch {}
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const b = document.createElement('div');
      b.textContent = it.n;
      b.style.cssText = 'position:absolute;z-index:2147483646;pointer-events:none;min-width:18px;height:18px;' +
        'line-height:18px;text-align:center;border-radius:9px;background:#0a84ff;color:#fff;font:bold 11px system-ui;' +
        'box-shadow:0 1px 4px rgba(0,0,0,.5);left:' + (r.left + scrollX - 6) + 'px;top:' + (r.top + scrollY - 6) + 'px';
      document.documentElement.appendChild(b);
      markers.push(b);
    }
  }
  window.addEventListener('resize', () => syncMarkers(lastSync));

  // ---- comment popover next to the picked element ----
  function closePopover() {
    if (pop) pop.remove();
    pop = null;
    refresh(); // sticky pick mode resumes
  }

  function openPopover(el) {
    closePopover();
    const r = el.getBoundingClientRect();
    pop = document.createElement('div');
    pop.style.cssText = 'position:absolute;z-index:2147483647;width:300px;padding:8px;box-sizing:border-box;' +
      'background:#1e1e1e;color:#eee;font:12px system-ui;border:1px solid #0a84ff;border-radius:6px;' +
      'box-shadow:0 4px 16px rgba(0,0,0,.4);text-align:left';
    const label = document.createElement('div');
    label.textContent = selector(el);
    label.style.cssText = 'font:11px monospace;color:#9cdcfe;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
    const ta = document.createElement('textarea');
    ta.rows = 3;
    ta.placeholder = 'What should change? One point per line.';
    ta.style.cssText = 'display:block;width:100%;box-sizing:border-box;margin:6px 0;padding:4px;background:#2b2b2b;' +
      'color:#eee;border:1px solid #555;font:inherit;resize:vertical';
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:6px;justify-content:flex-end;align-items:center';
    const hint = document.createElement('span');
    hint.textContent = 'Enter = add, Shift+Enter = new line, Esc = cancel';
    hint.style.cssText = 'flex:1;color:#888;font-size:11px';
    const mkBtn = (text, bg) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.style.cssText = 'padding:3px 10px;border:0;border-radius:3px;cursor:pointer;color:#fff;font:inherit;background:' + bg;
      return b;
    };
    const ok = mkBtn('Add', '#0a84ff');
    const cancel = mkBtn('Cancel', '#555');
    row.append(hint, cancel, ok);
    pop.append(label, ta, row);
    document.documentElement.appendChild(pop);

    // below the element, or above it when there is no room; kept inside the viewport horizontally
    const left = Math.min(Math.max(r.left, 8), innerWidth - 308) + scrollX;
    const below = r.bottom + 6 + pop.offsetHeight <= innerHeight;
    const top = below ? r.bottom + scrollY + 6 : Math.max(r.top + scrollY - pop.offsetHeight - 6, scrollY + 4);
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
    refresh(); // pause picking while the popover is open

    // capture now: the page may change before the user confirms
    let html = el.outerHTML;
    if (html.length > MAX) html = html.slice(0, MAX) + '\n<!-- truncated -->';
    const sel = selector(el);
    // Astro dev mode tags elements with their source file and line:col. Use the element or its closest tagged ancestor.
    const tagged = el.closest('[data-astro-source-file]');
    const source = tagged && {
      file: tagged.getAttribute('data-astro-source-file'),
      loc: tagged.getAttribute('data-astro-source-loc'),
      exact: tagged === el,
    };

    const confirm = () => {
      const note = ta.value.trim();
      if (!note) { ta.style.borderColor = '#f55'; ta.focus(); return; }
      closePopover();
      parent.postMessage({ type: 'element-picked', path: here(), selector: sel, html, source, note }, '*');
    };
    ok.onclick = confirm;
    cancel.onclick = closePopover;
    ta.addEventListener('keydown', (e) => {
      e.stopPropagation(); // keep page hotkeys out of the text field
      if (e.key === 'Escape') closePopover();
      else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); confirm(); } // Shift+Enter = new line
    });
    ta.addEventListener('keyup', (e) => e.stopPropagation());
    ta.addEventListener('keypress', (e) => e.stopPropagation());
    ta.focus();
  }

  // ---- pick mode ----
  // sticky: toggled by the panel button, stays on after every added element.
  // temp:   while Shift is held, ends after one click or when Shift is released.
  // Listening pauses while the comment popover is open so its own clicks are not intercepted.
  let sticky = false;
  let temp = false;
  let listening = false;
  let reported = null;

  const onMove = (e) => {
    const r = e.target.getBoundingClientRect();
    Object.assign(box.style, { display: 'block', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  };

  const onClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    temp = false; // a Shift pick is a single pick
    openPopover(e.target);
  };

  function refresh() {
    const want = (sticky || temp) && !pop;
    if (want !== listening) {
      listening = want;
      const f = want ? 'addEventListener' : 'removeEventListener';
      window[f]('mousemove', onMove, true);
      window[f]('click', onClick, true);
      box.style.display = 'none';
      document.documentElement.style.cursor = want ? 'crosshair' : '';
    }
    const on = sticky || temp;
    if (on !== reported) { reported = on; parent.postMessage({ type: 'picker-state', on }, '*'); }
  }

  const editable = (t) => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  function shift(down, target) {
    if (down && !sticky && !temp && !pop && !editable(target)) { temp = true; refresh(); }
    else if (!down && temp) { temp = false; refresh(); }
  }
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Shift' && !e.repeat) shift(true, e.target);
    else if (e.key === 'Escape' && !pop && (sticky || temp)) { sticky = temp = false; refresh(); }
  }, true);
  window.addEventListener('keyup', (e) => { if (e.key === 'Shift') shift(false); }, true);
  window.addEventListener('blur', () => shift(false));

  window.addEventListener('message', (e) => {
    const d = e.data || {};
    if (d.type === 'picker-toggle') { sticky = !sticky; temp = false; refresh(); }
    if (d.type === 'shift') shift(d.down, null);
    if (d.type === 'picker-sync') syncMarkers(d.entries);
    if (d.type === 'nav') {
      if (d.dir === 'back') history.back();
      else if (d.dir === 'forward') history.forward();
      else location.reload();
    }
  });

  const reportLocation = () =>
    parent.postMessage({ type: 'location', path: location.pathname + location.search + location.hash }, '*');
  window.addEventListener('popstate', reportLocation);
  window.addEventListener('hashchange', reportLocation);
  reportLocation();
})();
