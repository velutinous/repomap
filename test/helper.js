import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";

/** Write a map of {relative path -> contents} into a fresh temp folder and return its path. */
export function fixture(files) {
  const root = mkdtempSync(join(tmpdir(), "findmcp-"));
  for (const [rel, body] of Object.entries(files)) {
    const full = join(root, rel);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, body);
  }
  return root;
}

export const cleanup = (root) => rmSync(root, { recursive: true, force: true });
