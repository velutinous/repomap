// The tools repomap offers an assistant: a structural map of one local folder.
// All read-only and confined to the root the server was started in. Each returns
// readable text plus the same result as structured data.

import { ToolError } from "./protocol.js";
import { realRoot, confineFile, Outside } from "./confine.js";
import { walk } from "./walk.js";
import { readText, TooLarge, NotText } from "./text.js";
import { langForPath, extractSymbols } from "./symbols.js";
import { buildMapFromFiles, findSymbol, listExports, summarizeMap } from "./map.js";
import { relative, sep } from "node:path";

const refuse = (error) => {
  if (error instanceof Outside) throw new ToolError(error.message);
  throw error;
};

const toRel = (abs, root) => relative(root, abs).split(sep).join("/");

export function createTools({ env = process.env, cwd = process.cwd(), root, maxBytes, maxFiles = 20000 } = {}) {
  const base = realRoot(root || env.REPOMAP_ROOT || cwd, cwd);
  let mapCache = null;

  function buildIndex() {
    const rels = walk(base, { maxFiles, accept: (rel) => langForPath(rel) !== null });
    const entries = [];
    for (const rel of rels) {
      try {
        const abs = confineFile(rel, base);
        entries.push({ path: rel, text: readText(abs, { maxBytes }) });
      } catch (e) {
        if (e instanceof TooLarge || e instanceof NotText || e instanceof Outside) continue;
        throw e;
      }
    }
    return buildMapFromFiles(entries);
  }
  const index = () => (mapCache ||= buildIndex());

  const sigLine = (s) => {
    const tag = s.container ? `${s.kind} ${s.container}.${s.name}` : `${s.kind} ${s.name}`;
    return `  ${String(s.line).padStart(4)}  ${s.exported ? "•" : " "} ${tag}`;
  };

  return [
    {
      name: "outline_file",
      title: "Outline one file's symbols",
      description:
        "List the symbols defined in one source file — functions, classes, methods, types, and exported values — each with its line number, in order. Use it to understand a file's shape before reading it in full. Supports JavaScript/TypeScript, Python, Go, and Rust. Read-only, confined to this folder.",
      inputSchema: {
        type: "object",
        properties: { path: { type: "string", minLength: 1, maxLength: 1000, description: "Path to the file, relative to the folder root." } },
        required: ["path"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      async run({ path: p }) {
        const lang = langForPath(p);
        if (!lang) throw new ToolError(`repomap does not map ${p} (supported: JavaScript/TypeScript, Python, Go, Rust).`);
        let text;
        try {
          const abs = confineFile(p, base);
          text = readText(abs, { maxBytes });
        } catch (e) {
          if (e instanceof TooLarge) throw new ToolError(`${p} is too large to read.`);
          if (e instanceof NotText) throw new ToolError(`${p} does not look like text.`);
          refuse(e);
        }
        const symbols = extractSymbols(text, lang);
        const data = { path: p, lang, symbols };
        const text2 = symbols.length ? `${p}\n` + symbols.map(sigLine).join("\n") : `${p}\n  (no symbols found)`;
        return { text: text2, data };
      },
    },

    {
      name: "find_symbol",
      title: "Find where a symbol is defined",
      description:
        "Find where a function, class, method, or type is defined across the whole folder. Answers \"where is X defined\" without reading files. Pass partial:true to match by substring. Returns each definition's file, line, kind, and whether it is exported. Read-only.",
      inputSchema: {
        type: "object",
        properties: {
          name: { type: "string", minLength: 1, maxLength: 200, description: "The symbol name to find." },
          kind: { type: "string", enum: ["function", "class", "method", "type", "trait", "variable"], description: "Restrict to one kind of symbol." },
          partial: { type: "boolean", description: "Match names that contain the text, not only exact (default false)." },
          exported_only: { type: "boolean", description: "Only symbols exported/public (default false)." },
        },
        required: ["name"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      async run({ name, kind, partial = false, exported_only = false }) {
        const hits = findSymbol(index(), name, { kind, partial, exportedOnly: exported_only });
        const data = { name, matches: hits };
        const text = hits.length
          ? hits.map((h) => `${h.path}:${h.line}  ${h.container ? `${h.kind} ${h.container}.${h.name}` : `${h.kind} ${h.name}`}${h.exported ? " (exported)" : ""}`).join("\n")
          : `No symbol named "${name}" found.`;
        return { text, data };
      },
    },

    {
      name: "list_exports",
      title: "List a folder's public API",
      description:
        "List every exported/public symbol in the folder, grouped by file — the folder's public surface. Good for understanding what a package offers. Pass a kind to narrow it. Read-only.",
      inputSchema: {
        type: "object",
        properties: { kind: { type: "string", enum: ["function", "class", "method", "type", "trait", "variable"], description: "Restrict to one kind." } },
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      async run({ kind }) {
        const groups = listExports(index(), { kind });
        const data = { files: groups };
        const text = groups.length
          ? groups.map((g) => `${g.path}\n` + g.exports.map((s) => `  ${s.kind} ${s.name}`).join("\n")).join("\n\n")
          : "No exported symbols found.";
        return { text, data };
      },
    },

    {
      name: "map_repo",
      title: "Summarize the whole folder",
      description:
        "Summarize the folder's structure: how many source files and symbols, a breakdown by kind, and a per-file symbol count. Use it to get oriented in an unfamiliar codebase. Read-only.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      async run() {
        const summary = summarizeMap(index());
        const kinds = Object.entries(summary.byKind).map(([k, n]) => `${k}: ${n}`).join(", ");
        const top = summary.perFile.slice().sort((a, b) => b.symbols - a.symbols).slice(0, 40);
        const text =
          `${summary.files} source files, ${summary.symbols} symbols (${kinds || "none"}).\n\n` +
          top.map((f) => `  ${String(f.symbols).padStart(4)}  ${f.path}`).join("\n");
        return { text, data: summary };
      },
    },
  ];
}
