import { test } from "node:test";
import assert from "node:assert/strict";
import { realpathSync } from "node:fs";
import { createServer } from "../lib/protocol.js";
import { createTools } from "../lib/tools.js";
import { fixture, cleanup } from "./helper.js";

function serverOn(files) {
  const root = realpathSync(fixture(files));
  const server = createServer({ info: { name: "repomap", version: "test" }, tools: createTools({ root }) });
  return { server, root, done: () => cleanup(root) };
}

async function init(server) {
  await server.handle({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {} } });
}
const call = (server, name, args) =>
  server.handle({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name, arguments: args } });

const SAMPLE = {
  "src/math.js": "export function add(a,b){return a+b}\nexport const PI = 3.14\n",
  "src/store.js": "export class Store {\n get(id){return id}\n save(x){return x}\n}\n",
  "README.md": "# docs",
};

test("initialize advertises the four tools", async () => {
  const { server, done } = serverOn(SAMPLE);
  try {
    const r = await server.handle({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {} } });
    assert.equal(r.result.protocolVersion, "2025-06-18");
    const list = await server.handle({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    assert.deepEqual(list.result.tools.map((t) => t.name), ["outline_file", "find_symbol", "list_exports", "map_repo"]);
  } finally {
    done();
  }
});

test("outline_file returns a file's symbols", async () => {
  const { server, done } = serverOn(SAMPLE);
  try {
    await init(server);
    const r = await call(server, "outline_file", { path: "src/store.js" });
    assert.equal(r.result.isError, false);
    const names = r.result.structuredContent.symbols.map((s) => s.name);
    assert.ok(names.includes("Store"));
    assert.ok(names.includes("get"));
  } finally {
    done();
  }
});

test("find_symbol locates a definition across files", async () => {
  const { server, done } = serverOn(SAMPLE);
  try {
    await init(server);
    const r = await call(server, "find_symbol", { name: "add" });
    assert.equal(r.result.isError, false);
    assert.equal(r.result.structuredContent.matches[0].path, "src/math.js");
  } finally {
    done();
  }
});

test("list_exports returns the public API", async () => {
  const { server, done } = serverOn(SAMPLE);
  try {
    await init(server);
    const r = await call(server, "list_exports", {});
    const files = r.result.structuredContent.files.map((f) => f.path);
    assert.ok(files.includes("src/math.js"));
    assert.ok(files.includes("src/store.js"));
  } finally {
    done();
  }
});

test("map_repo summarizes the folder", async () => {
  const { server, done } = serverOn(SAMPLE);
  try {
    await init(server);
    const r = await call(server, "map_repo", {});
    assert.equal(r.result.structuredContent.files, 2);
    assert.ok(r.result.structuredContent.symbols >= 4);
  } finally {
    done();
  }
});

test("outline_file refuses a path outside the root", async () => {
  const { server, done } = serverOn(SAMPLE);
  try {
    await init(server);
    const r = await call(server, "outline_file", { path: "../../etc/passwd" });
    assert.equal(r.result.isError, true);
  } finally {
    done();
  }
});
