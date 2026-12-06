// Build and query a structural map of a codebase from extracted symbols.
// Pure — operates on already-read { path, text } entries, so it is fully
// testable without the filesystem. tools.js supplies the real files.

import { extractSymbols, langForPath } from "./symbols.js";

// entries: [ { path, text } ]  ->  [ { path, lang, symbols: [...] } ]
export function buildMapFromFiles(entries) {
  const files = [];
  for (const e of entries) {
    const lang = langForPath(e.path);
    if (!lang) continue;
    const symbols = extractSymbols(e.text, lang);
    if (symbols.length === 0) continue;
    files.push({ path: e.path, lang, symbols });
  }
  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return files;
}

// Find every symbol whose name matches. exact by default; partial = substring.
export function findSymbol(files, name, { kind, partial = false, exportedOnly = false } = {}) {
  const needle = String(name);
  const low = needle.toLowerCase();
  const hits = [];
  for (const f of files) {
    for (const s of f.symbols) {
      if (kind && s.kind !== kind) continue;
      if (exportedOnly && !s.exported) continue;
      const match = partial ? s.name.toLowerCase().includes(low) : s.name === needle;
      if (match) hits.push({ path: f.path, ...s });
    }
  }
  return hits;
}

export function listExports(files, { kind } = {}) {
  const out = [];
  for (const f of files) {
    const exported = f.symbols.filter((s) => s.exported && (!kind || s.kind === kind));
    if (exported.length) out.push({ path: f.path, exports: exported });
  }
  return out;
}

export function summarizeMap(files) {
  const byKind = {};
  let total = 0;
  for (const f of files) {
    for (const s of f.symbols) {
      byKind[s.kind] = (byKind[s.kind] || 0) + 1;
      total++;
    }
  }
  return {
    files: files.length,
    symbols: total,
    byKind,
    perFile: files.map((f) => ({
      path: f.path,
      lang: f.lang,
      symbols: f.symbols.length,
      exported: f.symbols.filter((s) => s.exported).length,
    })),
  };
}
