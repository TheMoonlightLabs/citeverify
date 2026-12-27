#!/usr/bin/env node
/**
 * CiteVerify CLI — Verify BibTeX or plain-text DOIs/PMIDs/arXiv IDs
 * against live Crossref, OpenAlex, and Europe PMC APIs.
 */

import { readFileSync } from 'node:fs';
import { parseInput } from '../src/parser.mjs';
import { verifyBatch, formatMarkdown, formatCsv } from '../src/verifier.mjs';

function printHelp() {
  console.log(`CiteVerify v0.1.0 — Open-Science Citation & Retraction Verifier

Usage:
  citeverify <file.bib|refs.txt> [--json] [--md] [--csv] [--strict]
  cat refs.bib | citeverify --md --strict

Options:
  --json     Output full JSON report
  --md       Output Markdown table report
  --csv      Output CSV report
  --strict   Exit with code 1 if any RETRACTED or HALLUCINATED citations are found
  --help     Show this help message`);
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    printHelp();
    process.exit(0);
  }

  const strict = args.includes('--strict');
  const asJson = args.includes('--json');
  const asMd = args.includes('--md');
  const asCsv = args.includes('--csv');
  const fileArg = args.find((a) => !a.startsWith('-'));

  let raw = '';
  if (fileArg) {
    raw = readFileSync(fileArg, 'utf8');
  } else if (!process.stdin.isTTY) {
    raw = await readStdin();
  } else {
    printHelp();
    process.exit(1);
  }

  const entries = parseInput(raw);
  const report = await verifyBatch(entries);

  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
  } else if (asCsv) {
    console.log(formatCsv(report));
  } else if (asMd) {
    console.log(formatMarkdown(report));
  } else {
    console.log(formatMarkdown(report));
  }

  if (strict && (report.summary.retracted > 0 || report.summary.hallucinated > 0)) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`citeverify error: ${err.message}`);
  process.exit(2);
});
