# repomap

An **MCP server** (and CLI) that gives an AI assistant a fast **structural map of a codebase** — every file's functions, classes, methods, types, and exports, with line numbers — so it can navigate a large repo without re-reading files.

Instead of opening five files to find where something lives, Claude asks `find_symbol` and gets the answer in one call.

```
$ repomap map
11 files, 181 symbols (class 5, function 49, variable 127)

$ repomap find extractSymbols
lib/symbols.js:145  function extractSymbols (exported)
```

## Tools

| Tool | What it does |
|------|--------------|
| `map_repo` | Summarize the folder: file and symbol counts, a breakdown by kind, a per-file count. Get oriented fast. |
| `outline_file` | List one file's symbols with line numbers — understand its shape before reading it in full. |
| `find_symbol` | "Where is `X` defined?" across the whole folder. Exact or `partial`, filter by `kind`. |
| `list_exports` | The folder's public API — every exported/public symbol, grouped by file. |

Languages: **JavaScript/TypeScript, Python, Go, Rust**. Everything is **read-only** and confined to the folder the server starts in.

## Add to Claude Code

```
claude mcp add repomap -- npx -y github:velutinous/repomap
```

Or in an MCP config (Claude Desktop, etc.):

```json
{
  "mcpServers": {
    "repomap": { "command": "npx", "args": ["-y", "github:velutinous/repomap"] }
  }
}
```

Point it at a specific folder with the `REPOMAP_ROOT` environment variable.

## CLI

```
repomap map                  # summarize the folder
repomap outline src/app.js   # one file's symbols
repomap find handleRequest   # where is it defined? (--partial, --kind function)
repomap exports              # the public API (--kind class)
```

Add `--root DIR` to point anywhere, `--json` for machine-readable output.

## How it reads code

repomap scans source with fast, per-language heuristics — not a full compiler. That keeps it zero-dependency and instant, and it's accurate for the overwhelming majority of real code, but it can occasionally miss or over-report a symbol in unusual syntax. It's a map for navigation, not a type checker.

## What it is not

Not a language server and not a search engine. For full-text search of a folder, use a search tool; repomap answers *structural* questions — what's defined, where, and what's exported.

## Development

```
node --test
```

Zero runtime dependencies. The symbol extractor and map (`lib/symbols.js`, `lib/map.js`) are pure and fully unit-tested; the MCP server is tested end to end (23 tests). The protocol layer is a from-scratch MCP implementation (no SDK), shared with the other `velutinous` MCP servers.

## License

MIT
