/**
 * Walking a folder to find the files worth looking at. It skips the noise that
 * nobody wants searched — version-control and dependency folders, hidden folders,
 * and files that look binary by their name — and it never follows a symbolic link
 * out of the tree. The result is a flat list of relative paths, sorted, so a scan
 * of the same folder always lists its files in the same order.
 */
import { readdirSync, statSync, lstatSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { looksBinaryByName } from "./text.js";

/** Folders we never descend into. They are large, generated, or private. */
export const SKIP_DIRS = new Set([
  "node_modules", ".git", ".hg", ".svn", ".cache", "dist", "build", "out", "coverage",
  ".next", ".nuxt", ".svelte-kit", "vendor", "__pycache__", ".venv", "venv", ".idea", ".vscode",
]);

const matchesGlob = (path, globber) => globber(path);

/**
 * @param {string} root an already-resolved real root
 * @param {object} [options]
 * @param {number} [options.maxFiles] stop after this many files (protects huge trees)
 * @param {(relPath:string)=>boolean} [options.accept] keep only files this returns true for
 * @param {Set<string>} [options.skipDirs] folder names to skip
 * @returns {string[]} relative paths (with "/" separators), sorted
 */
export function walk(root, { maxFiles = 20000, accept, skipDirs = SKIP_DIRS } = {}) {
  const found = [];
  const stack = [root];
  let truncated = false;
  while (stack.length) {
    const dir = stack.pop();
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      continue; // unreadable folder: skip rather than fail the whole walk
    }
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isSymbolicLink()) continue; // never follow links out of the tree
      if (entry.isDirectory()) {
        if (entry.name.startsWith(".") || skipDirs.has(entry.name)) continue;
        stack.push(full);
      } else if (entry.isFile()) {
        if (entry.name.startsWith(".")) continue;
        if (looksBinaryByName(entry.name)) continue;
        const rel = relative(root, full).split(sep).join("/");
        if (accept && !accept(rel)) continue;
        found.push(rel);
        if (found.length >= maxFiles) {
          truncated = true;
          stack.length = 0;
          break;
        }
      }
    }
  }
  found.sort();
  // Non-enumerable, so the result still deep-equals a plain array of paths.
  Object.defineProperty(found, "truncated", { value: truncated, enumerable: false });
  return found;
}

/**
 * Turn a glob like "src/**\/*.md" or "*.{js,ts}" into a test function over the
 * relative paths walk() produces. Supports * (within a segment), ** (across
 * segments), ? (one character) and {a,b} alternation. Anchored at the root.
 */
export function globber(pattern) {
  const source = "^" + pattern.split("/").map(segmentToRegex).join("/") + "$";
  const re = new RegExp(source);
  return (path) => re.test(path);
}

function segmentToRegex(segment) {
  if (segment === "**") return ".*";
  let out = "";
  for (let i = 0; i < segment.length; i++) {
    const c = segment[i];
    if (c === "*") out += "[^/]*";
    else if (c === "?") out += "[^/]";
    else if (c === "{") {
      const end = segment.indexOf("}", i);
      if (end === -1) out += "\\{";
      else {
        const alts = segment.slice(i + 1, end).split(",").map(escapeLiteral);
        out += `(?:${alts.join("|")})`;
        i = end;
      }
    } else out += escapeLiteral(c);
  }
  // A "**" that is glued to text (e.g. "a/**b") still crosses segments here, which is fine.
  return out.replace(/\[\^\/\]\*\[\^\/\]\*/g, ".*");
}

const escapeLiteral = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Accept function from a list of globs: a path passes if any glob matches it. */
export function anyGlob(patterns) {
  if (!patterns || !patterns.length) return undefined;
  const tests = patterns.map(globber);
  return (path) => tests.some((t) => matchesGlob(path, t));
}
