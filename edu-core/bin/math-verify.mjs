#!/usr/bin/env node
// JSON in, JSON out. stdin: {"requests":[{"id","type",...}]}  stdout: {"results":[...]}
// Exit 0 for a well-formed envelope (per-request failures are reported in the results), exit 2 for malformed JSON/envelope.
// Types: evaluate, equals, steps, solve, analyse, scan_text. See edu-core/SPEC.md.

import { readFileSync } from 'node:fs';
import { handleEnvelope } from '../math/requests.mjs';

let input = '';
try {
  input = readFileSync(0, 'utf8');
} catch {
  input = '';
}

let envelope;
try {
  envelope = JSON.parse(input.replace(/^\uFEFF/, ''));
} catch {
  process.stdout.write(`${JSON.stringify({ error: { code: 'malformed_json', message: 'The input is not valid JSON.' } })}\n`);
  process.exit(2);
}

const out = handleEnvelope(envelope);
if (!out) {
  process.stdout.write(`${JSON.stringify({ error: { code: 'malformed_envelope', message: 'Expected {"requests":[...]}.' } })}\n`);
  process.exit(2);
}
process.stdout.write(`${JSON.stringify(out)}\n`);
