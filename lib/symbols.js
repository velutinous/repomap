// Extract the symbols (functions, classes, methods, types, exported values)
// from a source file. Pure — takes text + language, returns structured symbols.
// Heuristic line scanning, not a full parser: fast, zero-dep, language-agnostic,
// and good enough to map and navigate a codebase. It can miss or over-report in
// unusual code; that's a documented tradeoff.
//
//   extractSymbols(text, lang) -> [ { kind, name, line, exported, container? } ]
//   langForPath(path) -> "js" | "py" | "go" | "rust" | null

import path from "node:path";

const EXT_LANG = {
  ".js": "js", ".jsx": "js", ".mjs": "js", ".cjs": "js",
  ".ts": "js", ".tsx": "js", ".mts": "js", ".cts": "js",
  ".py": "py",
  ".go": "go",
  ".rs": "rust",
};

export function langForPath(p) {
  return EXT_LANG[path.extname(p).toLowerCase()] || null;
}

const JS_KEYWORDS = new Set([
  "if", "for", "while", "switch", "catch", "return", "function", "constructor",
  "else", "do", "try", "finally", "with", "await", "typeof", "new", "super",
]);

function braces(line) {
  let open = 0;
  for (const ch of line) {
    if (ch === "{") open++;
    else if (ch === "}") open--;
  }
  return open;
}

function extractJs(text) {
  const out = [];
  const lines = text.split("\n");
  let depth = 0;
  const classStack = []; // { name, bodyDepth }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    const ln = i + 1;
    const exported = /^export\b/.test(trimmed);

    let m;
    if ((m = trimmed.match(/^(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z0-9_$]+)/))) {
      out.push({ kind: "function", name: m[1], line: ln, exported });
    } else if ((m = trimmed.match(/^(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z0-9_$]+)/))) {
      out.push({ kind: "class", name: m[1], line: ln, exported });
      classStack.push({ name: m[1], bodyDepth: depth + 1 });
    } else if ((m = trimmed.match(/^(?:export\s+)?(?:declare\s+)?(?:interface|type|enum)\s+([A-Za-z0-9_$]+)/))) {
      out.push({ kind: "type", name: m[1], line: ln, exported });
    } else if ((m = trimmed.match(/^(?:export\s+)?(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z0-9_$]+)\s*=>/))) {
      out.push({ kind: "function", name: m[1], line: ln, exported });
    } else if ((m = trimmed.match(/^(?:export\s+)?(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=/))) {
      out.push({ kind: "variable", name: m[1], line: ln, exported });
    } else if (
      classStack.length &&
      depth === classStack[classStack.length - 1].bodyDepth &&
      (m = trimmed.match(/^(?:static\s+)?(?:async\s+)?(?:get\s+|set\s+)?(?:\*\s*)?([A-Za-z0-9_$]+)\s*\([^;=]*\)\s*\{/))
    ) {
      if (!JS_KEYWORDS.has(m[1])) {
        out.push({ kind: "method", name: m[1], line: ln, exported: false, container: classStack[classStack.length - 1].name });
      }
    }

    depth += braces(line);
    while (classStack.length && depth < classStack[classStack.length - 1].bodyDepth) classStack.pop();
  }
  return out;
}

function extractPy(text) {
  const out = [];
  const lines = text.split("\n");
  const classStack = []; // { name, indent }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const ln = i + 1;
    const indentMatch = line.match(/^(\s*)\S/);
    if (!indentMatch) continue;
    const indent = indentMatch[1].length;
    while (classStack.length && indent <= classStack[classStack.length - 1].indent) classStack.pop();

    let m;
    if ((m = line.match(/^\s*class\s+([A-Za-z0-9_]+)/))) {
      out.push({ kind: "class", name: m[1], line: ln, exported: !m[1].startsWith("_") });
      classStack.push({ name: m[1], indent });
    } else if ((m = line.match(/^\s*(?:async\s+)?def\s+([A-Za-z0-9_]+)/))) {
      const container = classStack.length ? classStack[classStack.length - 1].name : undefined;
      out.push({
        kind: container ? "method" : "function",
        name: m[1],
        line: ln,
        exported: !m[1].startsWith("_"),
        ...(container ? { container } : {}),
      });
    }
  }
  return out;
}

function extractGo(text) {
  const out = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const ln = i + 1;
    let m;
    if ((m = line.match(/^func\s+\(([^)]*)\)\s+([A-Za-z0-9_]+)\s*\(/))) {
      const recv = (m[1].match(/([A-Za-z0-9_]+)\s*$/) || [])[1];
      out.push({ kind: "method", name: m[2], line: ln, exported: /^[A-Z]/.test(m[2]), container: recv });
    } else if ((m = line.match(/^func\s+([A-Za-z0-9_]+)\s*\(/))) {
      out.push({ kind: "function", name: m[1], line: ln, exported: /^[A-Z]/.test(m[1]) });
    } else if ((m = line.match(/^type\s+([A-Za-z0-9_]+)\s+(?:struct|interface|func|map|\[)/))) {
      out.push({ kind: "type", name: m[1], line: ln, exported: /^[A-Z]/.test(m[1]) });
    }
  }
  return out;
}

function extractRust(text) {
  const out = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    const ln = i + 1;
    const exported = /^pub\b/.test(trimmed);
    let m;
    if ((m = trimmed.match(/^(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(?:unsafe\s+)?(?:const\s+)?fn\s+([A-Za-z0-9_]+)/))) {
      out.push({ kind: "function", name: m[1], line: ln, exported });
    } else if ((m = trimmed.match(/^(?:pub(?:\([^)]*\))?\s+)?(struct|enum|trait|union)\s+([A-Za-z0-9_]+)/))) {
      out.push({ kind: m[1] === "trait" ? "trait" : "type", name: m[2], line: ln, exported });
    }
  }
  return out;
}

export function extractSymbols(text, lang) {
  if (!text || typeof text !== "string") return [];
  switch (lang) {
    case "js":
      return extractJs(text);
    case "py":
      return extractPy(text);
    case "go":
      return extractGo(text);
    case "rust":
      return extractRust(text);
    default:
      return [];
  }
}
