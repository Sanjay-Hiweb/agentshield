#!/usr/bin/env node
import fs from "node:fs";
import { scan } from "./scan.js";

const usage =
  "agentshield mcp\nagentshield scan [directory] [--threshold 0-100] [--fix] [--json | --html [report.html]]";
function parse(args) {
  if (args.shift() !== "scan") throw Error();
  const opts = {};
  while (args.length) {
    const arg = args.shift();
    if (arg === "--threshold" && /^(100|[1-9]?\d)$/.test(args[0]))
      opts.threshold = Number(args.shift());
    else if (arg === "--fix") opts.fix = true;
    else if (arg === "--json" && !opts.format) opts.format = "json";
    else if (arg === "--html" && !opts.format) {
      opts.format = "html";
      if (args[0] && !args[0].startsWith("-") && /\.html?$/i.test(args[0]))
        opts.output = args.shift();
    } else if (!arg.startsWith("-") && !opts.root) opts.root = arg;
    else throw Error();
  }
  return opts;
}

function report(r, color = false) {
  const paint = (n, s) => (color ? "\x1b[" + n + "m" + s + "\x1b[0m" : s);
  const bars = Math.round(r.score / 5);
  return [
    paint(96, "◆ AgentShield") +
      "   " +
      paint(r.status === "PASS" ? 92 : 91, r.status) +
      "   " +
      r.score +
      "/100   " +
      "█".repeat(bars) +
      "░".repeat(20 - bars),
    r.files +
      " files · " +
      r.skipped +
      " skipped · " +
      r.findings.length +
      " findings · threshold " +
      r.threshold,
    ...r.fixed.map((f) => "✓ Added ignore rule for " + f),
    ...r.findings.map(
      (h) =>
        paint(h.points >= 25 ? 91 : 93, "−" + h.points + " " + h.id) +
        "  " +
        h.file +
        ":" +
        h.line +
        "\n    " +
        h.message,
    ),
    ...r.errors.map((e) => "! " + e),
  ].join("\n");
}

function html(r) {
  const escape = (s) =>
    s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return (
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><title>AgentShield report</title><style>body{background:#101827;color:#dae5f6;margin:7vw auto;padding:0 5%;max-width:900px}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:16px/1.8 monospace}pre:first-line{color:#64dfdd;font-weight:bold}</style><pre>' +
    escape(report(r)) +
    "</pre>"
  );
}

const args = process.argv.slice(2);
if (args.length === 1 && args[0] === "mcp")
  await (await import("./mcp.js")).serve();
else if (args.includes("--help") || args.includes("-h")) console.log(usage);
else {
  let opts;
  try {
    opts = parse(args);
    const r = scan(opts.root ?? ".", opts);
    if (opts.format === "json") console.log(JSON.stringify(r, null, 2));
    else if (opts.format === "html" && !opts.output) console.log(html(r));
    else {
      if (opts.output)
        fs.writeFileSync(opts.output, html(r), { flag: "wx", mode: 0o600 });
      console.log(
        report(r, process.stdout.isTTY && !("NO_COLOR" in process.env)),
      );
    }
    process.exitCode = { PASS: 0, FAIL: 1, INCOMPLETE: 2 }[r.status];
  } catch {
    console.error(
      opts
        ? "Cannot scan directory or create report. Check access and choose a new output file."
        : usage,
    );
    process.exitCode = 2;
  }
}
