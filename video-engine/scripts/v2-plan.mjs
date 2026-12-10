// CLI for the backend planner (Laravel runs it with Node, like edu-core/bin/math-verify.mjs). Reads a JSON request file, writes a JSON answer file.
//   node scripts/v2-plan.mjs digest <in.json> <out.json>   in: {modes?, script?, maxCost?, examples?}   out: {text, components, layouts, atHelp}
//   node scripts/v2-plan.mjs check  <in.json> <out.json>   in: {items:[{id, sentences, scene}], modes?, maxPanels?}   out: {results:[{id, issues}]}
//   node scripts/v2-plan.mjs bind   <in.json> <out.json>   in: {items:[{id, scene, sentences:[{text, tokens}]}]}   out: {results:[{id, scene, report}]}
// Local only: no network, no database. Exit 0 with the answer written, 2 for a bad request, 1 for an unexpected failure.
import fs from 'node:fs';
import {AT_HELP, bindScene, checkScenes, digest} from './v2-plan/lib.mjs';

const [cmd, inFile, outFile] = process.argv.slice(2);
const fail = (msg, code = 2) => { process.stderr.write(msg + '\n'); process.exit(code); };
if (!cmd || !inFile || !outFile) fail('usage: v2-plan.mjs digest|check|bind <in.json> <out.json>');

let req;
try { req = JSON.parse(fs.readFileSync(inFile, 'utf8')); } catch (e) { fail(`cannot read ${inFile}: ${e.message}`); }

try {
  let res;
  if (cmd === 'digest') res = {...(await digest(req ?? {})), atHelp: AT_HELP};
  else if (cmd === 'check') res = {results: await checkScenes(req.items ?? [], req)};
  else if (cmd === 'bind') res = {results: (req.items ?? []).map((it) => ({id: it.id, ...bindScene(it.scene, it.sentences ?? [])}))};
  else fail(`unknown command "${cmd}"`);
  fs.writeFileSync(outFile, JSON.stringify(res));
} catch (e) {
  fail(String(e && e.stack ? e.stack : e).split('\n').slice(0, 4).join('\n'), 1);
}
