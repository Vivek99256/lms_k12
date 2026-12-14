// Preloaded with --require. Makes ANY outbound network use a hard failure and records the attempt to BLOCK_LOG.
// --require (unlike --import) is honoured by worker_threads, which is where tesseract.js runs; the offline test proves it with a probe.
const net = require('node:net');
const dns = require('node:dns');
const fs = require('node:fs');

const log = (what) => { try { fs.appendFileSync(process.env.BLOCK_LOG, what + '\n'); } catch {} };
const deny = (what) => { log(what); const e = new Error(`NETWORK BLOCKED: ${what}`); e.code = 'EBLOCKED'; return e; };

const origConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const a = args[0];
  // Local IPC (named pipes / unix sockets) is not network; anything with a host or port is.
  if (a && typeof a === 'object' && a.path && !a.port) return origConnect.apply(this, args);
  if (typeof a === 'string' && Number.isNaN(Number(a))) return origConnect.apply(this, args);
  throw deny(`tcp ${JSON.stringify(a)}`);
};
dns.lookup = (host, ...rest) => { const cb = rest.pop(); const e = deny(`dns ${host}`); process.nextTick(cb, e); };
dns.promises.lookup = async (host) => { throw deny(`dns ${host}`); };
globalThis.fetch = async (u) => { throw deny(`fetch ${u}`); };
globalThis.WebSocket = class { constructor(u) { throw deny(`ws ${u}`); } };
