// Roda os arquivos de teste de ponta a ponta ao mesmo tempo, cada um com o seu servidor e o seu banco (E2E_SLOT), até o
// número que a máquina aguenta: os testes que medem tempo falham se os outros tomam a CPU (medido no CI, Etapa 11). Um
// argumento filtra os testes: `npm run e2e -- -g "critério 1"`. A saída de cada arquivo sai inteira, no fim dele.
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { readdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('..', import.meta.url));
const project = fileURLToPath(new URL('../../server/src/Instrumenta.Server', import.meta.url));
const playwright = createRequire(import.meta.url).resolve('@playwright/test/cli');

execFileSync('dotnet', ['build', '-c', 'Release'], { cwd: project, stdio: 'inherit' });
// Os que medem tempo primeiro; a cena 3D, que sem placa de vídeo é desenhada pela CPU, e os que abrem mais
// navegadores, por último.
const last = ['accounts.spec.ts', 'collaboration.spec.ts', 'classes.spec.ts', 'scene.spec.ts'];
const files = readdirSync(new URL('.', import.meta.url))
  .filter((name) => name.endsWith('.spec.ts'))
  .sort((a, b) => last.indexOf(a) - last.indexOf(b) || a.localeCompare(b));
const atOnce = Math.max(1, Math.floor((availableParallelism() * 3) / 4));
const running = new Set();
const results = await Promise.all(
  files.map(async (file, slot) => {
    while (running.size >= atOnce) await Promise.race(running);
    const run = runFile(file, slot);
    running.add(run);
    const code = await run;
    running.delete(run);
    return code;
  }),
);
process.exitCode = results.every((code) => code === 0) ? 0 : 1;

function runFile(file, slot) {
  return new Promise((resolve) => {
    const run = spawn(
      process.execPath,
      [playwright, 'test', file, '--pass-with-no-tests', ...process.argv.slice(2)],
      { cwd: web, env: { ...process.env, E2E_SLOT: String(slot), E2E_BUILT: '1' } },
    );
    const output = [];
    run.stdout.on('data', (data) => output.push(data));
    run.stderr.on('data', (data) => output.push(data));
    run.on('close', (code) => {
      console.log(`\n== ${file} (código ${code})`);
      process.stdout.write(Buffer.concat(output));
      resolve(code);
    });
  });
}
