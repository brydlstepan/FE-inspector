# FE Inspector

VS Code / Antigravity panel that shows a local dev site and lets you click DOM elements. After a click a small
box opens next to the element: write what should change (one point per line), confirm, pick the next one.
Each element becomes a card (editable) and gets a numbered marker on the page. All cards are collected in one
markdown file (setting `feInspector.file`, default `temp/fe-inspector.md`, rewritten on every change) that you hand
to an AI agent. The file tells the agent to delete each section once it is done, and the panel follows: finished
items disappear from the cards and the page.

No changes to your projects: a local proxy injects the picker script into the HTML and forwards WebSockets (HMR).
`http://` targets only (local dev). On Astro dev servers the element's source line is selected in the editor
and recorded in the file.

## Use
1. Click the FE Inspector icon in the activity bar → **Open FE Inspector** (or command palette → **FE Inspector: Open Browser**).
   The same side bar view has **Copy MCP install instructions**: paste them into an agent chat and it installs the MCP server itself.
   It opens as a tab in the current editor group.
2. Enter `localhost:4321` → Enter. The address field remembers the last 8 pages.
3. **Pick element** is a switch. While it is on, click an element, write the change in the box, Enter to add
   (Shift+Enter = new line) and pick the next one. Esc cancels the box; Esc on the page switches picking off.
   Hold **Shift** over the page (focus not in a text field) to pick a single element without the switch.
4. **Changes (n)** at the bottom opens the cards (collapsed by default).
5. **Send → Claude** inserts the notes file into the Claude Code chat. **Send → Antigravity** copies the markdown;
   paste it with Ctrl+V (Antigravity has no working insert command). **Copy all** only copies.
   For hands-free use in any agent, add the MCP server below.

## MCP server (any agent, no pasting)
`mcp.js` is a tiny stdio MCP server with one read-only tool, `get_requested_changes`, that returns the notes file.
Once connected, tell the agent "look at the changes I marked" and it reads them itself. The file path is
`temp/fe-inspector.md` relative to the agent's working directory; override with an argument
(`node mcp.js <file>`) or `FE_INSPECTOR_FILE`.

- Claude Code: `claude mcp add fe-inspector -- node /path/to/fe-inspector/mcp.js`
  (the **Copy MCP install instructions** button in the side bar fills in the real path for you)
  (run inside the project; add `--scope project` to write `.mcp.json`).
- Other agents (Antigravity, Gemini, Copilot…): add a stdio server with command `node` and the args above in their MCP settings.

## Install
- Try it: open this folder in VS Code and press F5.
- Permanently: copy this folder to `~/.vscode/extensions/local.fe-inspector-0.0.1`
  (Antigravity: `~/.antigravity/extensions/`), then restart the IDE.

## Test
`node test.js` (proxy, notes format and MCP; the panel needs the IDE).

## Limits
- No https targets, no logins/cookies tricks; absolute links to the original port leave the proxy.
- The proxy drops the page's CSP so the injected script can run.

## License
MIT, see `LICENSE`.
