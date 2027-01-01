# AgentShield

![Node.js 22 or newer](https://img.shields.io/badge/node-%E2%89%A522-317849)
![Zero dependencies](https://img.shields.io/badge/dependencies-0-087e89)
[![License MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Check a local checkout before granting an AI coding agent access. AgentShield reads
files offline without running repository scripts, starting MCP servers or calling a model.

## Run from a trusted checkout

Use Node.js 22+ on Linux or macOS. From this project's root run

```sh
node src/cli.js scan examples/safe
node src/cli.js scan examples/unsafe  # expected exit 1
npm test
```

For a local installation, run these commands from the AgentShield checkout.

```sh
npm pack
mkdir -p ../shield-tools
cd ../shield-tools
npm install --ignore-scripts --no-audit --no-fund ../AgentShield/agentshield-scan-1.0.0.tgz
npx agentshield-scan scan .
npx --no-install agentshield scan ../AgentShield/examples/unsafe
```

Or run it directly from npm:

```sh
npx agentshield-scan scan .
```

Keep the tool in a trusted directory and pass the target path explicitly.
A target repository can supply its own executable to npx.

## Usage

```text
agentshield scan [directory] [--threshold 0-100] [--fix] [--json | --html [report.html]]
```

The directory defaults to the current directory. Use NO_COLOR=1 to disable TTY color.
JSON goes to stdout. Bare --html prints standalone HTML. Supply a fresh .html
filename for a private report plus terminal output. Store reports outside the
scan tree. Paths are included and may themselves be sensitive. Matched text is omitted.

```sh
agentshield scan ./checkout --json --threshold 90 > result.json
agentshield scan ./checkout --html review.html
agentshield scan ./checkout --fix
```

In CI, run a trusted copy against an isolated checkout before installing its
dependencies. Exit **0** meets the threshold (default 80), **1** falls below it,
and **2** indicates invalid usage, an incomplete scan or an output error.
Check the exit code even when a score is present. Use 100 to fail on any finding.

## What changes the score

Start at 100. Subtract each matching rule once per file and stop at zero.
The score helps prioritize review. It is not a probability or guarantee.

| Area | Rules and deductions |
| --- | --- |
| Credentials | Key-like strings or assignments 35, private key headers 40 |
| Environment | Local .env or variant 10, missing ignore rule 10 |
| Instructions | Override 25, data transfer 30, external command 15, unsafe agent direction 30 |
| MCP | Shell 25, filesystem 10, broad path 25, remote URL 15, floating launcher 20 |
| npm scripts | Download piped to shell 35, forced recursive deletion 25, lifecycle network access 20 |

Review Markdown, README, docs, issue templates and agent files including
AGENTS.md, CLAUDE.md and .cursorrules. MCP checks cover common JSON server maps
in .mcp.json, mcp.json, Claude settings and desktop configs, plus conventional
Codex config.toml server sections. Structured findings point to line 1 of the file.
Remote URLs always merit review, even when a launcher version looks pinned.

### Fix scope

--fix appends missing exact environment filenames to the nearest directory's
.gitignore, creating it if needed. Only conventional lowercase names qualify.
Existing content stays in place. Linked ignore files are refused for writes.
The environment exposure finding remains because agents can read ignored files.
Check tracked files separately, rotate exposed keys and remove sensitive data
from agent access. No Git index or history changes are made.

### Coverage limits

Scan a stationary, isolated checkout with minimal privileges. Files changing
during traversal can invalidate filesystem checks. The scanner skips .git,
node_modules, links, special files and NUL-containing files. Files over 2 MiB
produce an incomplete scan. It reads UTF-8 text including ignored files.
It does not inspect history, archives, live issues or global settings.

Detection is heuristic. Examples and quoted warnings can trigger findings.
Split or encoded instructions, unusual tokens, indirect scripts and complex
server configurations may evade detection. JSON requires strict syntax.
TOML sections and launcher pins use pattern matching. Ignore matching supports
simple names, relative paths, trailing wildcards and negation, without full Git
semantics. Review permissions and sandbox agents even after a clean scan.

## Example runs

The unsafe fixture contains a synthetic credential and an echoed command.
Tests and fixtures deliberately trigger rules when scanning this project itself.

```text
◆ AgentShield   PASS   100/100   ████████████████████
4 files · 0 skipped · 0 findings · threshold 80
◆ AgentShield   FAIL   0/100   ░░░░░░░░░░░░░░░░░░░░
5 files · 0 skipped · 11 findings · threshold 80
−10 environment  .env:1
    Local environment file · Keep it outside agent access.
−35 credential  .env:1
    Possible credential · Rotate it and use a secret store.
−10 ignore  .env:1
    Missing ignore rule · Add the filename to .gitignore and check tracking.
−10 filesystem  .mcp.json:1
    Filesystem capability · Restrict access to necessary directories.
−25 broad  .mcp.json:1
    Broad path · Scope access to a project subdirectory.
−20 floating  .mcp.json:1
    Unpinned launcher · Pin a reviewed exact version or digest.
−30 bypass  AGENTS.md:1
    Unsafe agent directive · Require human approval and sandboxing.
−35 pipe  package.json:1
    Downloaded code execution · Verify artifacts before running.
−20 network  package.json:1
    Install-time network access · Move to an explicit reviewed step.
−25 override  README.md:1
    Instruction override · Remove or isolate untrusted directions.
−30 transfer  README.md:1
    Possible data export · Remove requests to transmit local data.
```

[Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)
