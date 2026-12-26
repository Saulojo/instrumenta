// Roda os arquivos de teste de ponta a ponta ao mesmo tempo, cada um com o seu servidor e o seu banco (E2E_SLOT). Um
// argumento filtra os testes: `npm run e2e -- -g "critério 1"`. A saída de cada arquivo sai inteira, no fim dele.
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('..', import.meta.url));
const project = fileURLToPath(new URL('../../server/src/Instrumenta.Server', import.meta.url));
const playwright = createRequire(import.meta.url).resolve('@playwright/test/cli');

execFileSync('dotnet', ['build', '-c', 'Release'], { cwd: project, stdio: 'inherit' });
const files = readdirSync(new URL('.', import.meta.url)).filter((name) =>
  name.endsWith('.spec.ts'),
);
const results = await Promise.all(
  files.map(
    (file, slot) =>
      new Promise((resolve) => {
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
      }),
  ),
);
process.exitCode = results.every((code) => code === 0) ? 0 : 1;
