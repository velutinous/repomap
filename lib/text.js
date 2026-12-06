/**
 * Reading files as text. The index and the search both work on text, so a file
 * is only useful once it has been turned into one. This module decides whether a
 * file is text at all, reads it within a size limit, and pulls readable words out
 * of an HTML file so that markup never drowns the content.
 */
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { htmlToText } from "./html.js";

export { htmlToText };

/** Extensions we treat as text even without sniffing, and the few we strip as HTML. */
const HTML_EXT = new Set([".html", ".htm", ".xhtml"]);
const BINARY_EXT = new Set(
  (
    ".png .jpg .jpeg .gif .webp .avif .ico .bmp .tiff .psd .pdf .zip .gz .tar .tgz .bz2 .7z .rar " +
    ".mp3 .wav .flac .ogg .mp4 .mov .avi .mkv .webm .woff .woff2 .ttf .otf .eot .wasm .exe .dll " +
    ".so .dylib .class .jar .bin .dat .db .sqlite .lock .pyc .node"
  ).split(" "),
);

/** Does this buffer look like text? A NUL byte is the classic giveaway of binary. */
export function looksLikeText(buffer) {
  const n = Math.min(buffer.length, 8000);
  if (n === 0) return true; // an empty file is harmless text
  let suspicious = 0;
  for (let i = 0; i < n; i++) {
    const b = buffer[i];
    if (b === 0) return false;
    // Control characters other than tab, newline, carriage return and form feed.
    if (b < 9 || (b > 13 && b < 32)) suspicious++;
  }
  return suspicious / n < 0.1;
}

/** A quick guess from the name alone, used while walking so binaries are skipped cheaply. */
export const looksBinaryByName = (path) => BINARY_EXT.has(extname(path).toLowerCase());

export class TooLarge extends Error {}
export class NotText extends Error {}

/**
 * Read a file as text, within `maxBytes`. HTML is reduced to its readable words.
 * Throws TooLarge or NotText so the caller can skip the file with a clear reason.
 * `read` and `ext` are injectable so the logic can be tested without a disk.
 */
export function readText(path, { maxBytes = 2 * 1024 * 1024, read = readFileSync } = {}) {
  const buffer = read(path);
  if (buffer.length > maxBytes) throw new TooLarge(`${path} is larger than ${maxBytes} bytes`);
  if (!looksLikeText(buffer)) throw new NotText(`${path} is not a text file`);
  const text = buffer.toString("utf8");
  return HTML_EXT.has(extname(path).toLowerCase()) ? htmlToText(text) : text;
}
