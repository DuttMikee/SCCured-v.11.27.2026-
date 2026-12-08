// Runs the SCcured API server (port 3000) and the Angular dev server (port 4200) together.
// The Angular dev server forwards every /api request to the API server (see proxy.conf.json),
// so open http://localhost:4200 and sign-in, reservations and analytics all work with live reload.
import { spawn } from 'node:child_process';

const procs = [
  { name: 'api', color: '\x1b[35m', cmd: 'npx tsx server.ts' },
  { name: 'web', color: '\x1b[36m', cmd: 'npx ng serve' },
].map(({ name, color, cmd }) => {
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
  return child;
});

let stopping = false;
function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const p of procs) if (p.exitCode === null) p.kill();
  setTimeout(() => process.exit(code), 500);
}
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

console.log('\nSCcured is starting — open \x1b[1mhttp://localhost:4200\x1b[0m once the web server is ready.\n');
