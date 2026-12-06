import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMapFromFiles, findSymbol, listExports, summarizeMap } from "../lib/map.js";

const FILES = [
  { path: "src/math.js", text: "export function add(a,b){return a+b}\nfunction helper(){}\n" },
  { path: "src/store.js", text: "export class Store {\n get(id){return id}\n}\n" },
  { path: "README.md", text: "# not code" },
  { path: "src/empty.js", text: "// just a comment\n" },
];

test("buildMapFromFiles keeps only source files with symbols, sorted", () => {
  const files = buildMapFromFiles(FILES);
  assert.deepEqual(files.map((f) => f.path), ["src/math.js", "src/store.js"]);
});

test("findSymbol finds an exact definition", () => {
  const files = buildMapFromFiles(FILES);
  const hits = findSymbol(files, "add");
  assert.equal(hits.length, 1);
  assert.equal(hits[0].path, "src/math.js");
  assert.equal(hits[0].kind, "function");
});

test("findSymbol partial matches by substring", () => {
  const files = buildMapFromFiles(FILES);
  const hits = findSymbol(files, "el", { partial: true });
  assert.ok(hits.some((h) => h.name === "helper"));
});

test("findSymbol can restrict by kind and exported", () => {
  const files = buildMapFromFiles(FILES);
  assert.equal(findSymbol(files, "Store", { kind: "class" }).length, 1);
  assert.equal(findSymbol(files, "helper", { exportedOnly: true }).length, 0);
});

test("listExports returns only exported symbols grouped by file", () => {
  const files = buildMapFromFiles(FILES);
  const groups = listExports(files);
  const math = groups.find((g) => g.path === "src/math.js");
  assert.deepEqual(math.exports.map((s) => s.name), ["add"]);
  // store.js exports Store but not its method get
  const store = groups.find((g) => g.path === "src/store.js");
  assert.deepEqual(store.exports.map((s) => s.name), ["Store"]);
});

test("summarizeMap counts files, symbols, and kinds", () => {
  const files = buildMapFromFiles(FILES);
  const s = summarizeMap(files);
  assert.equal(s.files, 2);
  assert.ok(s.symbols >= 4);
  assert.ok(s.byKind.function >= 2);
  assert.ok(s.byKind.class >= 1);
  assert.equal(s.perFile.length, 2);
});
