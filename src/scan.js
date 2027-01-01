import fs from "node:fs";
import path from "node:path";
import { inspect } from "./rules.js";

const limit = 2 * 1024 * 1024;
const excluded = new Set([".git", "node_modules"]);
const clean = (s) => s.replace(/[\p{Cc}\p{Cf}]/gu, "?");

function ignored(file, policies) {
  let result = false;
  for (const [dir, lines] of policies) {
    const relative = file.slice(dir.length + (dir ? 1 : 0));
    for (const line of lines) {
      const pattern = line.replace(/^!/, "").replace(/^\//, "");
      const target =
        line.startsWith("/") || line.startsWith("!/") || pattern.includes("/")
          ? relative
          : path.posix.basename(file);
      if (
        pattern === target ||
        pattern === "*" ||
        (pattern.endsWith("*") && target.startsWith(pattern.slice(0, -1)))
      )
        result = !line.startsWith("!");
    }
  }
  return result;
}

function appendRule(filename, rule, existing) {
  const stat = fs.lstatSync(filename, { throwIfNoEntry: false });
  if (stat && (!stat.isFile() || stat.nlink !== 1))
    throw Error("Unsafe ignore target");
  const fd = fs.openSync(
    filename,
    stat
      ? fs.constants.O_APPEND | fs.constants.O_WRONLY | fs.constants.O_NOFOLLOW
      : "wx",
  );
  try {
    const current = fs.fstatSync(fd);
    if (
      stat &&
      (stat.ino !== current.ino ||
        stat.dev !== current.dev ||
        current.nlink !== 1)
    )
      throw Error("Changed target");
    const newline = existing.includes("\r\n") ? "\r\n" : "\n";
    fs.writeFileSync(
      fd,
      (existing && !existing.endsWith("\n") ? newline : "") + rule + newline,
    );
  } finally {
    fs.closeSync(fd);
  }
}

export function scan(root, { fix = false, threshold = 80 } = {}) {
  root = fs.realpathSync(root);
  if (!fs.statSync(root).isDirectory()) throw Error("Expected directory");
  const findings = [],
    errors = [],
    fixed = [];
  let files = 0,
    skipped = 0;
  function visit(dir, parents) {
    const absolute = path.join(root, dir);
    const entries = fs
      .readdirSync(absolute, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name, "en"));
    const ignorePath = path.join(absolute, ".gitignore");
    let policy = "";
    const ignoreEntry = entries.find((e) => e.name === ".gitignore");
    if (ignoreEntry?.isFile() && fs.statSync(ignorePath).size <= limit)
      policy = fs.readFileSync(ignorePath, "utf8");
    const policies = [...parents, [dir, policy.split(/\r?\n/)]];
    for (const entry of entries) {
      const file = dir ? dir + "/" + entry.name : entry.name;
      const full = path.join(root, file);
      try {
        if (excluded.has(entry.name)) {
          skipped++;
          continue;
        }
        if (entry.isDirectory()) {
          visit(file, policies);
          continue;
        }
        if (!entry.isFile()) {
          skipped++;
          continue;
        }
        if (fs.statSync(full).size > limit) {
          errors.push(clean(file) + " exceeds 2 MiB");
          continue;
        }
        const bytes = fs.readFileSync(full);
        if (bytes.includes(0)) {
          skipped++;
          continue;
        }
        files++;
        const hits = inspect(
          file,
          bytes.toString("utf8").replace(/^\uFEFF/, ""),
        );
        for (const hit of hits) findings.push({ ...hit, file: clean(file) });
        if (
          hits.some((h) => h.id === "environment") &&
          !ignored(file, policies)
        ) {
          if (
            fix &&
            /^\.env(?:\.[a-z0-9_.-]+)?$/.test(entry.name) &&
            !policy.includes("\0") &&
            (!ignoreEntry || fs.lstatSync(ignorePath).size <= limit)
          ) {
            appendRule(ignorePath, entry.name, policy);
            policy += "\n" + entry.name + "\n";
            fixed.push(clean(file));
          } else
            findings.push({
              file: clean(file),
              line: 1,
              id: "ignore",
              points: 10,
              message:
                "Missing ignore rule · Add the filename to .gitignore and check tracking.",
            });
        }
      } catch {
        errors.push(clean(file) + " could not be read, parsed or fixed");
      }
    }
  }
  visit("", []);
  const score = Math.max(
    0,
    100 - findings.reduce((sum, h) => sum + h.points, 0),
  );
  return {
    score,
    threshold,
    status: errors.length ? "INCOMPLETE" : score < threshold ? "FAIL" : "PASS",
    files,
    skipped,
    findings,
    fixed,
    errors,
  };
}
