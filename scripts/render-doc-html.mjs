/**
 * Renders a Markdown document in docs/ to a self-contained, branded HTML file
 * that opens in any browser and prints cleanly to PDF.
 *
 * Cursor is the default handler for .md on macOS, so `open` on a Markdown file
 * just bounces back into the editor. This produces something that opens outside
 * it, and is portable enough to email.
 *
 * Usage: node scripts/render-doc-html.mjs docs/SOME_DOC.md
 */
import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";

const input = process.argv[2];
if (!input) {
  console.error("Usage: node scripts/render-doc-html.mjs <path-to-markdown>");
  process.exit(1);
}

const md = readFileSync(input, "utf8");

const escape = (s) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Inline formatting. Escaping happens first so tags we emit here survive. */
const inline = (s) =>
  escape(s)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');

const isTableRow = (l) => /^\s*\|.*\|\s*$/.test(l);
const isTableDivider = (l) => /^\s*\|[\s:|-]+\|\s*$/.test(l);
const cells = (l) =>
  l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());

const lines = md.split("\n");
const out = [];
let i = 0;

while (i < lines.length) {
  const line = lines[i];

  if (!line.trim()) {
    i += 1;
    continue;
  }

  // Horizontal rule
  if (/^---+$/.test(line.trim())) {
    out.push("<hr />");
    i += 1;
    continue;
  }

  // Headings
  const heading = line.match(/^(#{1,6})\s+(.*)$/);
  if (heading) {
    const level = heading[1].length;
    out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
    i += 1;
    continue;
  }

  // Table: a row followed by a divider row
  if (isTableRow(line) && isTableRow(lines[i + 1] ?? "") && isTableDivider(lines[i + 1])) {
    const head = cells(line);
    i += 2;
    const body = [];
    while (i < lines.length && isTableRow(lines[i])) {
      body.push(cells(lines[i]));
      i += 1;
    }
    const th = head.map((c) => `<th>${inline(c)}</th>`).join("");
    const rows = body
      .map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`)
      .join("\n");
    out.push(`<table>\n<thead><tr>${th}</tr></thead>\n<tbody>\n${rows}\n</tbody>\n</table>`);
    continue;
  }

  // Blockquote — consume consecutive `>` lines as one block
  if (/^>\s?/.test(line)) {
    const buf = [];
    while (i < lines.length && /^>\s?/.test(lines[i])) {
      buf.push(lines[i].replace(/^>\s?/, ""));
      i += 1;
    }
    const inner = buf
      .join("\n")
      .split(/\n\s*\n/)
      .filter((p) => p.trim())
      .map((p) => `<p>${inline(p.replace(/\n/g, " "))}</p>`)
      .join("\n");
    out.push(`<blockquote>${inner}</blockquote>`);
    continue;
  }

  // Unordered list
  if (/^[-*]\s+/.test(line)) {
    const items = [];
    while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
      items.push(`<li>${inline(lines[i].replace(/^[-*]\s+/, ""))}</li>`);
      i += 1;
    }
    out.push(`<ul>\n${items.join("\n")}\n</ul>`);
    continue;
  }

  // Paragraph — gather until a blank line or a block-level construct
  const para = [];
  while (
    i < lines.length &&
    lines[i].trim() &&
    !/^#{1,6}\s/.test(lines[i]) &&
    !/^>\s?/.test(lines[i]) &&
    !/^---+$/.test(lines[i].trim()) &&
    !isTableRow(lines[i]) &&
    !/^[-*]\s+/.test(lines[i])
  ) {
    para.push(lines[i]);
    i += 1;
  }
  // A trailing double space is a hard break in Markdown.
  out.push(`<p>${para.map((l) => inline(l.replace(/\s\s+$/, "<br />"))).join(" ")}</p>`);
}

const title = (md.match(/^#\s+(.*)$/m)?.[1] ?? basename(input)).replace(/&amp;/g, "&");

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escape(title)}</title>
<style>
  :root { --ink:#12181f; --muted:#5b6672; --line:#e3e8ee; --teal:#0d9488; --bg:#fff; }
  * { box-sizing:border-box; }
  body {
    margin:0; padding:56px 28px 96px; background:var(--bg); color:var(--ink);
    font:16px/1.65 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", Arial, sans-serif;
    -webkit-font-smoothing:antialiased;
  }
  main { max-width:1000px; margin:0 auto; }
  h1 { font-size:2.1rem; line-height:1.2; letter-spacing:-.02em; margin:0 0 .6rem; }
  h2 {
    font-size:1.4rem; margin:2.6rem 0 .9rem; padding-bottom:.4rem;
    border-bottom:2px solid var(--teal); letter-spacing:-.01em;
  }
  h3 { font-size:1.1rem; margin:1.8rem 0 .5rem; color:var(--muted);
       text-transform:uppercase; letter-spacing:.06em; font-size:.85rem; }
  p { margin:.7rem 0; }
  hr { border:0; border-top:1px solid var(--line); margin:2.4rem 0; }
  a { color:var(--teal); }
  code {
    background:#f4f6f8; border:1px solid var(--line); border-radius:4px;
    padding:.1em .35em; font:.88em ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  blockquote {
    margin:1.4rem 0; padding:1rem 1.25rem; background:#f6fbfa;
    border-left:4px solid var(--teal); border-radius:0 6px 6px 0;
  }
  blockquote p { margin:.4rem 0; }
  blockquote p:first-child { margin-top:0; }
  blockquote p:last-child { margin-bottom:0; }
  table {
    width:100%; border-collapse:collapse; margin:1.2rem 0; font-size:.9rem;
    page-break-inside:auto;
  }
  th, td { border:1px solid var(--line); padding:.6rem .7rem; text-align:left; vertical-align:top; }
  th { background:#f7f9fb; font-weight:600; font-size:.82rem;
       text-transform:uppercase; letter-spacing:.04em; color:var(--muted); }
  tbody tr:nth-child(even) { background:#fcfdfe; }
  ul { margin:.7rem 0; padding-left:1.3rem; }
  li { margin:.3rem 0; }
  tr, blockquote, h2, h3 { page-break-inside:avoid; }
  h2, h3 { page-break-after:avoid; }
  @media print {
    body { padding:0; font-size:11pt; }
    h2 { margin-top:1.4rem; }
    @page { margin:16mm; }
  }
</style>
</head>
<body>
<main>
${out.join("\n")}
</main>
</body>
</html>
`;

const output = input.replace(/\.md$/, ".html");
writeFileSync(output, html, "utf8");
console.log(output);
