# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this repository is

A curated **Claude Skills library** — not an application. There is no build system, no test suite, no package manager, and no `.git`. Each top-level entry under `Skills/` is a self-contained Agent Skill that another Claude Code session loads to gain a specialized capability (scroll-driven website builds, PDF manipulation, brand extraction, MCP server scaffolding, internal-comms templates, etc.). `Assets/{Icons,Photos,Videos}` are empty drop folders where users place media that skills consume.

Work here is editing skill markdown and the helper scripts/references that ship inside each skill. Treat each `Skills/<name>/` directory as the unit of change.

## Skill anatomy

Every skill is a directory containing a single primary markdown file with YAML frontmatter, plus optional sibling resources:

```
Skills/<skill-name>/
  <PRIMARY>.md          # frontmatter + instructions (the skill itself)
  scripts/              # executable helpers the skill invokes (Python, etc.)
  references/           # bulky docs the skill loads on demand
  examples/             # canned templates the skill picks from
  assets/  rules/  themes/   # skill-specific (HTML templates, font files, rule files)
  LICENSE.txt           # ships with several skills
```

The primary markdown filename is **inconsistent across skills** — `sk_<Name>.md`, `SKILL_<Name>.md`, or plain `SKILL.md` all appear. **The canonical identifier is the `name:` field in the frontmatter**, not the filename. When referencing a skill, read the frontmatter rather than inferring from the path.

Required frontmatter:
- `name` — kebab-case skill identifier (e.g. `brand-extractor`, `3d-animation-creator`)
- `description` — the trigger surface. This is what causes future Claudes to invoke the skill, so it must enumerate the natural-language phrases and contexts that should fire it. Several skills (e.g. `seo-strategy`, `Website-Intelligence`, `image-generator`) use long, phrase-rich descriptions on purpose — don't shorten them on instinct.

Optional frontmatter seen in the repo: `license`, `allowed-tools` (e.g. `Website-Intelligence` restricts to `Read, Write, Grep, Glob, Bash, WebFetch`), `metadata.tags`.

## Conventions when editing skills

- **The context window is shared.** SKILL files are loaded into other Claudes' context when triggered — keep them tight. Move long reference material into `references/<topic>.md` and have the skill load it on demand (this is the established pattern in `pdf`, `mcp-builder`, `remotion`, `Website-Intelligence`).
- **Frontmatter `description` controls discoverability.** When changing what a skill does, update the description's trigger phrases too, or it will stop firing (or fire in the wrong cases).
- **Don't rename the primary markdown file** unless you also update every cross-reference. Skills point to each other and to their own `scripts/`/`references/` by relative path.
- **Scripts inside skills are invoked from skill instructions**, not from a top-level entry point. Example: `brand-extractor/sk_brandextractor.md` documents `python scripts/scrape_brand_data.py <url>`. When editing a script, keep the CLI surface in sync with the markdown that documents it.
- **Some skills hardcode environment paths.** `VideotoWebsite/sk_Video2Website.md` declares "FFmpeg and FFprobe are already installed at `C:\Users\nateh\bin\` and on PATH." That path is a leftover from another machine — flag it if you touch that skill, but don't silently rewrite it without confirming the current environment.

## External dependencies (per-skill, not shared)

Skills assume different runtimes and services. There is no central manifest — each skill states its own requirements in its body:
- **Python** — `brand-extractor` (firecrawl-py), `pdf` (pypdf and others), `mcp-builder` (FastMCP), `skill-creator` (init/validate/package scripts)
- **FFmpeg/FFprobe** — `3D-Animation-Creator`, `VideotoWebsite`
- **Firecrawl** — `brand-extractor` (HTTP API + key), `Website-Intelligence` (MCP tools `mcp__firecrawl__*`)
- **Web stack libs** referenced in generated output — Remotion, GSAP, Lenis, Three.js, Tailwind, Motion. These are dependencies of the *output* skills produce, not of the skills themselves.

When a skill needs an API key or external tool, the established pattern is for the skill to detect-and-prompt at runtime (see the Firecrawl setup block in `Website-Intelligence/sk_WebsiteIntelligence.md`), not to assume preconfiguration.

## Creating or modifying a skill

The `skill-creator` skill is the source of truth for skill design and ships helpers in `Skills/skill-creator/scripts/`:
- `init_skill.py` — scaffold a new skill directory
- `quick_validate.py` — sanity-check a skill's structure/frontmatter
- `package_skill.py` — bundle a skill for distribution

Its `references/output-patterns.md` and `references/workflows.md` document the conventions the rest of the library follows (concise SKILL bodies, on-demand reference loading, appropriate degrees of freedom). Read those before adding a new skill or doing structural edits across multiple skills.

## What this repo deliberately doesn't have

No `package.json`, no `requirements.txt`, no CI, no tests, no git history. Don't add any of these speculatively — if a future task needs them, the user will say so. Notably, several skills depend on Python libraries that are expected to be installed in the *user's* environment, not pinned here.
