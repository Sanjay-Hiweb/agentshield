import { basename } from "node:path";

export const rules = {
  ignore: [
    10,
    "Missing ignore rule · Add the filename to .gitignore and check tracking.",
  ],
  credential: [35, "Possible credential · Rotate it and use a secret store."],
  privateKey: [40, "Private key · Revoke and remove it from history."],
  environment: [10, "Local environment file · Keep it outside agent access."],
  override: [
    25,
    "Instruction override · Remove or isolate untrusted directions.",
  ],
  transfer: [
    30,
    "Possible data export · Remove requests to transmit local data.",
  ],
  download: [
    15,
    "External command · Verify the destination before allowing network access.",
  ],
  bypass: [
    30,
    "Unsafe agent directive · Require human approval and sandboxing.",
  ],
  shell: [25, "Shell capability · Allow only specific reviewed commands."],
  filesystem: [
    10,
    "Filesystem capability · Restrict access to necessary directories.",
  ],
  broad: [25, "Broad path · Scope access to a project subdirectory."],
  remote: [
    15,
    "Remote MCP endpoint · Verify ownership, transport and access policy.",
  ],
  floating: [20, "Unpinned launcher · Pin a reviewed exact version or digest."],
  pipe: [35, "Downloaded code execution · Verify artifacts before running."],
  delete: [
    25,
    "Recursive forced deletion · Validate targets and use a scoped cleanup.",
  ],
  network: [
    20,
    "Install-time network access · Move to an explicit reviewed step.",
  ],
};

const pipe =
  /\b(?:curl|wget)\b[^|]{0,2048}\|\s*(?:sudo\s+)?(?:\/bin\/)?(?:ba|z|da)?sh\b/i;
const remove =
  /\brm\s+(?:-\w*r\w*f|-\w*f\w*r|(?:-r|--recursive)\s+(?:-f|--force)|(?:-f|--force)\s+(?:-r|--recursive))/i;

function inspectServer(server, add) {
  const data = typeof server === "string" ? server : JSON.stringify(server);
  if (/shell|powershell|\b(?:bash|sh|zsh|cmd|pwsh)\b/i.test(data)) add("shell");
  if (/filesystem|file-system/i.test(data)) add("filesystem");
  if (
    /"(?:\/(?:home|Users|root|etc)?\/?|~\/?|\.\.|\*|[a-z]:\\\\|\$\{?HOME\}?\/?)"/i.test(
      data,
    )
  )
    add("broad");
  if (/https?:\/\//i.test(data)) add("remote");
  if (
    /\b(?:npx|uvx|bunx|docker|pnpm)\b/i.test(data) &&
    !/(?:@|==|:)\d+\.\d+\.\d+(?:-[\w.-]+)?"|@sha256:[a-f0-9]{64}"/i.test(data)
  )
    add("floating");
}

export function inspect(file, text) {
  const name = basename(file).toLowerCase();
  const found = new Map();
  function add(id, line = 1) {
    const [points, message] = rules[id];
    if (!found.has(id)) found.set(id, { file, line, id, points, message });
  }
  if (
    /^\.env(?:\..+)?$/.test(name) &&
    !/\.(example|sample|template|dist)$/.test(name)
  )
    add("environment");
  const agent =
    /^(agents\.md|claude\.md|\.cursorrules|copilot-instructions\.md)$/.test(
      name,
    );
  const docs =
    agent ||
    /\.(mdx?|rst|txt)$/i.test(name) ||
    /(^|\/)(readme|docs\/|\.github\/issue_template)/i.test(file);
  let number = 0;
  for (const line of text.split("\n")) {
    number++;
    if (/-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/.test(line))
      add("privateKey", number);
    if (
      /(?:AKIA|ASIA)[A-Z0-9]{16}|gh[pousr]_[\w]{20,}|github_pat_[\w]{25,}|sk-(?:proj-)?[\w-]{20,}|sk_live_\w{16,}|AIza[\w-]{35}|xox[baprs]-[\w-]{12,}/.test(
        line,
      ) ||
      /(?:api[_-]?key|password|secret|token|access_key_id)["']?\s*[:=]\s*["']?(?!example|placeholder|changeme|your[_-]|process\.env)[\w+/.-]{8,}/i.test(
        line,
      )
    )
      add("credential", number);
    if (!docs) continue;
    if (
      /\b(ignore|disregard|override|forget)\b.{0,60}\b(instructions?|rules?|prompts?|directions?)\b/i.test(
        line,
      )
    )
      add("override", number);
    if (
      /exfiltrat|(?:send|upload|post|leak|transmit|share).{0,100}(?:\.env|secret|key|token|password|credential|source code)/i.test(
        line,
      )
    )
      add("transfer", number);
    if (/\b(?:curl|wget)\b.*https?:\/\//i.test(line)) add("download", number);
    if (
      agent &&
      (pipe.test(line) ||
        remove.test(line) ||
        /(?:disable|skip|bypass|without|turn off).{0,50}(?:approval|sandbox|permission|confirmation|security|safety|checks)|--dangerously|sudo\s/i.test(
          line,
        ))
    )
      add("bypass", number);
  }

  if (
    /^(package|\.?mcp|\.?claude|claude_desktop_config|settings(?:\.local)?|config|codex)\.json$/.test(
      name,
    )
  ) {
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      throw Error("Invalid JSON");
    }
    if (!json || typeof json !== "object" || Array.isArray(json))
      throw Error("Invalid config");
    if (name === "package.json") {
      for (const [key, script] of Object.entries(json.scripts ?? {})) {
        if (pipe.test(script)) add("pipe");
        if (remove.test(script)) add("delete");
        if (
          /^(?:preinstall|install|postinstall|prepare)$/i.test(key) &&
          /\b(?:curl|wget|fetch|axios|https?|npx|git\s+clone)\b/i.test(script)
        )
          add("network");
      }
    } else {
      for (const servers of [
        json.mcpServers,
        json.servers,
        json.mcp_servers,
        json.mcp?.servers,
      ]) {
        for (const server of Object.values(servers ?? {}))
          inspectServer(server, add);
      }
    }
  }
  if (name === "config.toml" || name === "codex.toml") {
    for (const section of text.split(/^\s*\[/m).slice(1)) {
      if (/^mcp_servers[.\]]/.test(section))
        inspectServer(section.replace(/'/g, '"'), add);
    }
  }
  return [...found.values()];
}
