// Preloaded into the CLI process (and its worker threads) by the offline test: any attempt to open a network connection is recorded and refused.
import net from 'node:net';
import fs from 'node:fs';
const log = process.env.NO_NETWORK_LOG;
const orig = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...a) { try { if (log) fs.appendFileSync(log, JSON.stringify({ attempt: String(a[0]?.host ?? a[0]?.path ?? a[0]) }) + '\n'); } catch { /* ignore */ } throw new Error('network access is not allowed'); };
void orig;
if (globalThis.fetch) globalThis.fetch = () => { if (log) fs.appendFileSync(log, '{"attempt":"fetch"}\n'); throw new Error('network access is not allowed'); };
