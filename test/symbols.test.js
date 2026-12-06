import { test } from "node:test";
import assert from "node:assert/strict";
import { extractSymbols, langForPath } from "../lib/symbols.js";

function names(syms) {
  return syms.map((s) => `${s.kind}:${s.name}${s.exported ? "*" : ""}${s.container ? `@${s.container}` : ""}`);
}

test("langForPath maps extensions", () => {
  assert.equal(langForPath("a.ts"), "js");
  assert.equal(langForPath("a.py"), "py");
  assert.equal(langForPath("a.go"), "go");
  assert.equal(langForPath("a.rs"), "rust");
  assert.equal(langForPath("a.md"), null);
});

test("JS: functions, exports, arrow functions, variables", () => {
  const src = `export function add(a, b) { return a + b; }
function helper() {}
export const mul = (a, b) => a * b;
const PI = 3.14;
export const NAME = "x";`;
  const s = extractSymbols(src, "js");
  const n = names(s);
  assert.ok(n.includes("function:add*"));
  assert.ok(n.includes("function:helper"));
  assert.ok(n.includes("function:mul*"));
  assert.ok(n.includes("variable:PI"));
  assert.ok(n.includes("variable:NAME*"));
});

test("JS: class with methods", () => {
  const src = `export class Store {
  constructor() {}
  get(id) { return id; }
  async save(x) { return x; }
}`;
  const s = extractSymbols(src, "js");
  const n = names(s);
  assert.ok(n.includes("class:Store*"));
  assert.ok(n.includes("method:get@Store"));
  assert.ok(n.includes("method:save@Store"));
  // the constructor keyword and control keywords are not methods
  assert.ok(!n.some((x) => x.startsWith("method:constructor")));
});

test("JS: a control-flow brace does not swallow following methods", () => {
  const src = `class A {
  run() {
    if (x) { doThing(); }
  }
  stop() {}
}`;
  const s = extractSymbols(src, "js");
  const n = names(s);
  assert.ok(n.includes("method:run@A"));
  assert.ok(n.includes("method:stop@A"));
});

test("TS: interfaces, types, enums", () => {
  const src = `export interface User { id: string }
type ID = string;
export enum Color { Red, Green }`;
  const s = extractSymbols(src, "js");
  const n = names(s);
  assert.ok(n.includes("type:User*"));
  assert.ok(n.includes("type:ID"));
  assert.ok(n.includes("type:Color*"));
});

test("Python: functions, classes, methods, underscore privacy", () => {
  const src = `class Account:
    def deposit(self, n):
        return n
    def _private(self):
        pass

def top_level():
    pass`;
  const s = extractSymbols(src, "py");
  const n = names(s);
  assert.ok(n.includes("class:Account*"));
  assert.ok(n.includes("method:deposit*@Account"));
  assert.ok(n.includes("method:_private@Account")); // not exported (underscore)
  assert.ok(n.includes("function:top_level*"));
});

test("Go: functions, methods with receiver, types, exported capitalization", () => {
  const src = `package main
func Add(a, b int) int { return a + b }
func helper() {}
func (s *Store) Get(id string) string { return id }
type User struct { Name string }`;
  const s = extractSymbols(src, "go");
  const n = names(s);
  assert.ok(n.includes("function:Add*"));
  assert.ok(n.includes("function:helper")); // lowercase = unexported
  assert.ok(n.includes("method:Get*@Store")); // receiver type, not the variable
  assert.ok(n.includes("type:User*"));
});

test("Rust: fns, pub, structs, traits", () => {
  const src = `pub fn run() {}
fn helper() {}
pub struct Config { name: String }
pub trait Draw { fn draw(&self); }`;
  const s = extractSymbols(src, "rust");
  const n = names(s);
  assert.ok(n.includes("function:run*"));
  assert.ok(n.includes("function:helper"));
  assert.ok(n.includes("type:Config*"));
  assert.ok(n.includes("trait:Draw*"));
});

test("line numbers are 1-based and correct", () => {
  const src = `// comment\nexport function first() {}\n\nexport function second() {}`;
  const s = extractSymbols(src, "js");
  assert.equal(s.find((x) => x.name === "first").line, 2);
  assert.equal(s.find((x) => x.name === "second").line, 4);
});

test("empty / unknown input yields no symbols", () => {
  assert.deepEqual(extractSymbols("", "js"), []);
  assert.deepEqual(extractSymbols("x", "unknownlang"), []);
});
