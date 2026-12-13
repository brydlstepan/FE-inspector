// Format shared by the notes file writer (extension.js) and the watcher that notices items the agent deleted.
const marker = (id) => `<!-- picker-id: ${id} -->`;

// ids of the sections still present in the file
const idsIn = (text) => new Set([...text.matchAll(/<!-- picker-id: (\S+) -->/g)].map((m) => m[1]));

const AGENT_NOTE =
  '> **For the AI agent:** implement every numbered section below. As soon as you have finished one, delete that whole ' +
  'section from this file (from its `##` heading through its closing code fence, including the `picker-id` comment). ' +
  'Leave sections you have not done and do not edit anything else in this file.';

module.exports = { marker, idsIn, AGENT_NOTE };
