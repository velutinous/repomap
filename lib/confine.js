/**
 * Keeping the server inside its folder. An AI assistant chooses the paths these
 * tools read, sometimes from text it found somewhere untrusted, so the server, not
 * the assistant, decides what may be read. Every path is resolved and its real
 * location (after following symbolic links) must sit inside the configured root.
 */
import { realpathSync, statSync } from "node:fs";
import { isAbsolute, join, resolve, sep } from "node:path";

export class Outside extends Error {}

/** Resolve the root once, following links, so later checks compare real paths. */
export function realRoot(root, cwd = process.cwd()) {
  try {
    return realpathSync(resolve(cwd, root));
  } catch {
    throw new Outside(`The root folder ${root} does not exist.`);
  }
}

/** Is `real` the root itself or something inside it? Compares resolved, real paths. */
export function within(real, root) {
  return real === root || real.startsWith(root.endsWith(sep) ? root : root + sep);
}

/**
 * Turn a path the assistant asked for into a real path inside `root`, or throw.
 * A relative path is taken from the root; an absolute path must still land inside
 * it. Symbolic links are followed first, so a link cannot lead out of the folder.
 *
 * @param {string} requested the path the assistant gave
 * @param {string} root an already-resolved real root (from realRoot)
 * @returns {string} the real, confined path
 */
export function confine(requested, root) {
  const wanted = isAbsolute(requested) ? requested : join(root, requested);
  // Guard the common escape before touching the disk, for a clearer message.
  const resolved = resolve(root, requested);
  if (!within(resolved, root)) throw new Outside(`${requested} is outside the folder this server may read.`);
  let real;
  try {
    real = realpathSync(wanted);
  } catch {
    throw new Outside(`${requested} does not exist inside the folder.`);
  }
  if (!within(real, root)) throw new Outside(`${requested} points outside the folder this server may read.`);
  return real;
}

/** The same check for a path that must be a regular file, not a directory. */
export function confineFile(requested, root) {
  const real = confine(requested, root);
  if (statSync(real).isDirectory()) throw new Outside(`${requested} is a folder, not a file.`);
  return real;
}
