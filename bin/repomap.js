#!/usr/bin/env node
/**
 * repomap on the command line, and as an MCP server.
 *
 *   repomap                      start the MCP server (talks to an assistant over stdio)
 *   repomap map                  summarize the folder (files, symbols by kind)
 *   repomap outline <path>       list one file's symbols with line numbers
 *   repomap find <name>          find where a symbol is defined (--partial, --kind K)
 *   repomap exports [--kind K]   list the folder's public API
 *
 * Options: --root DIR (folder, default this one or $REPOMAP_ROOT), --json.
 */
import { realRoot, confineFile, Outside } from "../lib/confine.js";
import { readText } from "../lib/text.js";
import { walk } from "../lib/walk.js";
import { langForPath, extractSymbols } from "../lib/symbols.js";
import { buildMapFromFiles, findSymbol, listExports, summarizeMap } from "../lib/map.js";

const HELP = `repomap — map and navigate a local codebase, for you and for an AI assistant.

  repomap                      start the MCP server (for Claude Desktop, Claude Code, …)
  repomap map                  summarize the folder (files, symbols by kind)
  repomap outline <path>       list one file's functions, classes, types
  repomap find <name>          where is a symbol defined? (--partial, --kind K)
  repomap exports [--kind K]   the folder's public API

Options: --root DIR  --kind KIND  --partial  --json
Languages: JavaScript/TypeScript, Python, Go, Rust.

Add to Claude Code:  claude mcp add repomap -- npx -y github:velutinous/repomap
The server reads only the folder it starts in (or $REPOMAP_ROOT); it never writes.`;

function parse(argv) {
  const opts = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--root") opts.root = argv[++i];
    else if (a === "--kind") opts.kind = argv[++i];
    else if (a === "--partial") opts.partial = true;
    else if (a === "--json") opts.json = true;
    else if (a === "--help" || a === "-h") opts.help = true;
    else opts._.push(a);
  }
  return opts;
}

function buildFiles(root) {
  const rels = walk(root, { accept: (rel) => langForPath(rel) !== null });
  const entries = [];
  for (const rel of rels) {
    try {
      entries.push({ path: rel, text: readText(confineFile(rel, root), { maxBytes: 2_000_000 }) });
    } catch {
      /* skip unreadable/binary/too-large */
    }
  }
  return buildMapFromFiles(entries);
}

function fail(msg) {
  console.error(msg);
  process.exitCode = 1;
}

async function main() {
  if (process.argv.includes("--help") || process.argv.includes("-h")) return void console.log(HELP);
  const command = process.argv[2];
  const commands = new Set(["map", "outline", "find", "exports", "serve"]);

  if (!command || !commands.has(command)) {
    if (command) return fail(`Unknown command "${command}". Run repomap --help.`);
    const { repomap } = await import("../lib/server.js");
    const { serve } = await import("../lib/stdio.js");
    console.log = console.error;
    await serve(repomap(), { input: process.stdin, output: process.stdout });
    return;
  }

  const opts = parse(process.argv.slice(3));
  let root;
  try {
    root = realRoot(opts.root || process.env.REPOMAP_ROOT || process.cwd());
  } catch (error) {
    return fail(error instanceof Outside ? error.message : String(error));
  }

  if (command === "outline") {
    const p = opts._[0];
    if (!p) return fail("Give a file: repomap outline <path>");
    const lang = langForPath(p);
    if (!lang) return fail(`repomap does not map ${p}.`);
    let text;
    try {
      text = readText(confineFile(p, root), { maxBytes: 2_000_000 });
    } catch (error) {
      return fail(error instanceof Outside ? error.message : String(error));
    }
    const symbols = extractSymbols(text, lang);
    if (opts.json) return void console.log(JSON.stringify({ path: p, lang, symbols }, null, 2));
    if (!symbols.length) return void console.log(`${p}: no symbols found.`);
    for (const s of symbols) {
      const tag = s.container ? `${s.kind} ${s.container}.${s.name}` : `${s.kind} ${s.name}`;
      console.log(`${String(s.line).padStart(4)}  ${s.exported ? "•" : " "} ${tag}`);
    }
    return;
  }

  const files = buildFiles(root);

  if (command === "map") {
    const summary = summarizeMap(files);
    if (opts.json) return void console.log(JSON.stringify(summary, null, 2));
    const kinds = Object.entries(summary.byKind).map(([k, n]) => `${k} ${n}`).join(", ");
    console.log(`${summary.files} files, ${summary.symbols} symbols (${kinds || "none"})\n`);
    for (const f of summary.perFile.slice().sort((a, b) => b.symbols - a.symbols)) {
      console.log(`${String(f.symbols).padStart(4)}  ${f.path}`);
    }
  } else if (command === "find") {
    const name = opts._[0];
    if (!name) return fail("Give a symbol name: repomap find <name>");
    const hits = findSymbol(files, name, { kind: opts.kind, partial: !!opts.partial });
    if (opts.json) return void console.log(JSON.stringify({ name, matches: hits }, null, 2));
    if (!hits.length) return void console.log(`No symbol named "${name}" found.`);
    for (const h of hits) {
      const tag = h.container ? `${h.kind} ${h.container}.${h.name}` : `${h.kind} ${h.name}`;
      console.log(`${h.path}:${h.line}  ${tag}${h.exported ? " (exported)" : ""}`);
    }
  } else if (command === "exports") {
    const groups = listExports(files, { kind: opts.kind });
    if (opts.json) return void console.log(JSON.stringify({ files: groups }, null, 2));
    if (!groups.length) return void console.log("No exported symbols found.");
    for (const g of groups) {
      console.log(g.path);
      for (const s of g.exports) console.log(`  ${s.kind} ${s.name}`);
    }
  }
}

main().catch((e) => fail(String(e && e.message ? e.message : e)));
