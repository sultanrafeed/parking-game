// Runs every check in parallel, limited to the number of CPU cores.
import { spawn } from 'node:child_process';
import os from 'node:os';
const jobs = [['network.test.mjs']];
for (const m of ['bankstown', 'sevenhills']) {
  for (const s of [1, 2]) jobs.push(['traffic.test.mjs', m, s, 6]);
  for (const r of ['full', 'parking', 'lanes']) jobs.push(['drive.test.mjs', m, r, 1]);
  jobs.push(['drive.test.mjs', m, 'full', 2], ['drive.test.mjs', m, 'full', 1, 'careless']);
}
let bad = 0;
const next = async () => { let j; while ((j = jobs.shift())) await new Promise(done => { let out = ''; const p = spawn(process.execPath, [new URL(j[0], import.meta.url).pathname, ...j.slice(1).map(String)]); p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d); p.on('close', c => { if (c) bad++; console.log((c ? 'FAIL ' : 'ok   ') + out.trim()); done(); }); }); };
await Promise.all(Array.from({ length: Math.max(1, os.cpus().length - 1) }, next));
console.log(bad ? `${bad} failed` : 'All passed'); process.exitCode = bad ? 1 : 0;
