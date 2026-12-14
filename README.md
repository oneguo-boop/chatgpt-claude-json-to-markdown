# ChatGPT & Claude `conversations.json` to Markdown (100% Local)

Convert your official **ChatGPT** export (`.zip` or `conversations.json`) or **Claude** export (`conversations.json`) into clean, searchable Markdown files — with optional **Obsidian YAML frontmatter** — completely offline inside a single browser page.

- **Live hosted version (zero upload):** https://lukaslabs.top/tools/chatgpt-json-to-markdown
- **Zero dependencies:** pure vanilla HTML + JavaScript, no CDN, no build step, no telemetry.
- **Privacy check:** open DevTools &rarr; Network tab (or disconnect from Wi-Fi after loading `index.html`) — zero bytes leave your computer.

## Features

- **Direct `.zip` or `.json` input:** drop OpenAI's official export `.zip` directly (extracted locally via the browser's `DecompressionStream`) or drop `conversations.json` from ChatGPT or Claude.
- **Follows active conversation branches:** traverses ChatGPT's `mapping` tree cleanly from `current_node` back to root (walking through hidden/system/tool nodes as ancestry bridges before filtering them out). When `current_node` is missing or dangling, falls back deterministically by highest `create_time` → deepest parent chain → lowest node ID (UTF-16 code-unit order, locale-independent) and emits `branch: inferred` in frontmatter.
- **Obsidian-ready YAML frontmatter:** toggleable `title`, `created`, `updated`, `source`, `source_id`, `branch` (`inferred` only when fallback fired), `messages`, and `tags` properties for Dataview / Obsidian Bases.
- **Instant local search & batch `.zip` export:** filter hundreds of chats by title or message text, preview formatted Markdown, copy/download one `.md` file, or bundle selected chats into a single `.zip` with case-insensitive collision-safe filenames (normal files keep clean `YYYY-MM-DD-<title>.md` names; colliding filenames in a batch append a deterministic 8-char `source_id` suffix, falling back to `-2`/`-3` when no `source_id` exists).

## Re-importing & Reconciling Quarterly Exports

Because this tool runs statelessly inside your browser without touching your Obsidian vault filesystem, follow two rules when scripting quarterly vault reconciliation:

1. **Precedence per `source_id`:** When two notes share the same `source_id`, a **verified note (no `branch: inferred`) always beats an inferred note (`branch: inferred`) regardless of file or export timestamps**. Only when provenance matches should a newer `updated` timestamp win. (Timestamp-first merging would let a re-unzipped dangling export clobber a verified note.) When the winning note has a different filename (e.g., after a title rename or batch collision suffix), remove or replace the superseded file path rather than leaving both in the vault.
2. **Stage partial exports:** Within one ZIP batch, same-day/same-title collisions automatically receive an 8-character `source_id` suffix. Across *separate* partial exports, unzip into a staging directory before reconciling by `source_id` so two distinct same-day chats with the same title can never silently overwrite each other.

## Tests

```bash
node --test test/zip-filenames.test.mjs
```

## Quick Start (Offline)

```bash
git clone https://github.com/oneguo-boop/chatgpt-claude-json-to-markdown.git
open chatgpt-claude-json-to-markdown/index.html
```

Or use the static page directly at [lukaslabs.top/tools/chatgpt-json-to-markdown](https://lukaslabs.top/tools/chatgpt-json-to-markdown).

## Want live folders & one-click Markdown export inside ChatGPT and Claude?

Waiting for official account export emails works great for migrating old history, not for saving today's chat.

If you want folders, pins, search, saved prompts, and one-click Markdown export directly inside `chatgpt.com` and `claude.ai` (still 100% local, no account required for free), check out **[ThreadAttic](https://chromewebstore.google.com/detail/jbpchphgogfbdbdkdcclajmngjdapkab?utm_source=github&utm_medium=oss_readme)** (Chrome Web Store, free up to 20 folders).

## License

MIT — built by [Lukas Labs](https://lukaslabs.top). Independent tool, not affiliated with OpenAI, Anthropic, or Obsidian.
