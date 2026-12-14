// A stand-in for the Laravel queue job: it starts the CLI as a child process exactly as Laravel's Process would (arguments, environment, stdin),
// reads the NDJSON events from stdout, keeps stderr apart, enforces its own process timeout, and can cancel. It never touches a database.
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const BIN = path.join(root, 'bin', 'pdf-engine.mjs');

/**
 * @param {string[]} args           arguments after "extract"
 * @param {{ env?:object, stdin?:string, killAfterMs?:number, onEvent?:(e:object, ctl:{ cancelFile:()=>void, signal:(s:string)=>void, kill:()=>void })=>void, nodeArgs?:string[] }} [o]
 */
export function runCli(args, o = {}) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const child = spawn(process.execPath, [...(o.nodeArgs ?? []), BIN, 'extract', ...args], { cwd: root, env: { ...process.env, ...(o.env ?? {}) }, stdio: ['pipe', 'pipe', 'pipe'] });
    const events = [], badLines = []; let buf = '', stderr = '', killed = false;
    const ctl = {
      cancelFile: () => { const f = args[args.indexOf('--cancel-file') + 1]; if (f) fs.writeFileSync(f, 'cancel'); },
      signal: (s) => child.kill(s),
      kill: () => { killed = true; child.kill('SIGKILL'); },
    };
    child.stdout.on('data', (d) => {
      buf += d.toString('utf8');
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        if (!line.trim()) continue;
        try { const e = JSON.parse(line); events.push(e); o.onEvent?.(e, ctl); } catch { badLines.push(line); }
      }
    });
    child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
    if (o.stdin !== undefined) child.stdin.end(o.stdin); else child.stdin.end();
    const timer = o.killAfterMs ? setTimeout(() => { killed = true; child.kill('SIGKILL'); }, o.killAfterMs) : null;
    child.on('close', (exitCode, signal) => {
      clearTimeout(timer);
      if (buf.trim()) { try { events.push(JSON.parse(buf)); } catch { badLines.push(buf); } }
      const last = events.at(-1);
      resolve({ exitCode, signal, killed, events, badLines, stderr, last, result: last?.type === 'result' ? last : null, error: last?.type === 'error' ? last : null, progress: events.filter((e) => e.type === 'progress'), ms: Date.now() - t0 });
    });
  });
}

export const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
/** Anything the engine may leave in a folder besides the files the caller asked for. */
export const strayFiles = (dir, expected) => fs.readdirSync(dir).filter((n) => !expected.includes(n));
