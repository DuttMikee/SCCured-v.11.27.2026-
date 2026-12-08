// Runs the SCcured API server (port 3000) and the Angular dev server (port 4200, or --port) together.
// The Angular dev server forwards every /api request to the API server (see proxy.conf.json),
// so open http://localhost:4200 and sign-in, reservations and analytics all work with live reload.
import { spawn } from 'node:child_process';

const apiPort = Number(process.env['PORT'] || 3000);
const rawArgs = process.argv.slice(2);
const ngArgs = [];
for (let i = 0; i < rawArgs.length; i++) {
  const arg = rawArgs[i];
  // Ionic CLI may pass --project=app or --project app which ng serve does not accept as a flag.
  if (arg === '--project') {
    i++;
    continue;
  }
  if (arg.startsWith('--project=')) continue;
  ngArgs.push(arg);
}

const procs = [];
let stopping = false;

function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const p of procs) {
    if (p.exitCode === null) p.kill();
  }
  setTimeout(() => process.exit(code), 500);
}

function startProc(name, color, cmd) {
  const child = spawn(cmd, { shell: true, env: { ...process.env, FORCE_COLOR: '1' } });
  const tag = `${color}[${name}]\x1b[0m `;
  const pipe = (stream, out) =>
    stream.on('data', (buf) => out.write(buf.toString().replace(/^(?=.)/gm, tag)));
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on('exit', (code) => {
    console.log(`${tag}stopped (exit ${code ?? 0}). Stopping the other process…`);
    shutdown(code ?? 0);
  });
  procs.push(child);
  return child;
}

async function waitForApiReady(timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline && !stopping) {
    try {
      const res = await fetch(`http://127.0.0.1:${apiPort}/api/health`);
      if (res.ok) return true;
    } catch {
      // Wait until the API server begins listening.
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

console.log('\nSCcured is starting — waiting for the API server on port ' + apiPort + '…\n');
startProc('api', '\x1b[35m', 'npx tsx server.ts');

const apiReady = await waitForApiReady();
if (!stopping) {
  if (!apiReady) {
    console.warn('\x1b[33m[dev:live]\x1b[0m API server did not respond to /api/health within 15s; starting web server anyway.');
  }
  const webCmd = ['npx', 'ng', 'serve', ...ngArgs].join(' ');
  const portMatch = ngArgs.find((a) => a.startsWith('--port='))?.split('=')[1];
  const webPort = portMatch || (ngArgs.includes('--port') ? ngArgs[ngArgs.indexOf('--port') + 1] : null) || '4200';
  console.log(`\nStarting web dev server — open \x1b[1mhttp://localhost:${webPort}\x1b[0m once ready.\n`);
  startProc('web', '\x1b[36m', webCmd);
}
