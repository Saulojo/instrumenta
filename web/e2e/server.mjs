// Servidor dos testes de ponta a ponta, com contas (Etapa 10): um PostgreSQL novo numa pasta temporária, em
// 127.0.0.1, e o servidor .NET com os e-mails gravados em arquivo. Não usa nem altera o PostgreSQL instalado, só os
// programas dele, procurados em INSTRUMENTA_PGBIN, PGBIN e nos lugares de instalação (como nos testes do .NET).
// Os dois processos são filhos deste: o Playwright encerra a árvore toda no fim.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [port, databasePort, mailDirectory] = process.argv.slice(2);
const windows = process.platform === 'win32';

function installed() {
  if (windows) {
    const key = 'HKLM\\SOFTWARE\\PostgreSQL\\Installations';
    const query = spawnSync('reg', ['query', key, '/s', '/v', 'Base Directory'], {
      encoding: 'utf8',
    });
    return [...(query.stdout ?? '').matchAll(/REG_SZ\s+(.+?)\r?$/gm)].map((m) => join(m[1], 'bin'));
  }
  const root = '/usr/lib/postgresql';
  return existsSync(root)
    ? readdirSync(root)
        .sort((a, b) => Number(b) - Number(a))
        .map((version) => join(root, version, 'bin'))
    : [];
}

const bin = [process.env.INSTRUMENTA_PGBIN, process.env.PGBIN, ...installed()].find(
  (directory) => directory && existsSync(join(directory, windows ? 'initdb.exe' : 'initdb')),
);
if (!bin)
  throw new Error('PostgreSQL não encontrado; aponte INSTRUMENTA_PGBIN para a pasta bin dele.');

// Pasta de nome fixo, só destes testes: a da rodada anterior é apagada aqui, porque o fim é um corte.
const directory = join(tmpdir(), `instrumenta-e2e-postgres-${port}`);
rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
rmSync(mailDirectory, { recursive: true, force: true });
mkdirSync(mailDirectory, { recursive: true });
execFileSync(join(bin, 'initdb'), [
  ...['-D', directory, '-U', 'postgres', '--auth=trust', '--encoding=UTF8', '--locale=C'],
  '--no-sync',
]);
const settings = [`port=${databasePort}`, 'listen_addresses=127.0.0.1', 'unix_socket_directories='];
const postgres = spawn(
  join(bin, 'postgres'),
  ['-D', directory, ...[...settings, 'fsync=off'].flatMap((s) => ['-c', s])],
  { stdio: 'inherit' },
);

const project = fileURLToPath(new URL('../../server/src/Instrumenta.Server', import.meta.url));
// Com vários ao mesmo tempo (e2e/run.mjs), a compilação é feita uma vez só, antes.
if (!process.env.E2E_BUILT) {
  execFileSync('dotnet', ['build', '-c', 'Release'], { cwd: project, stdio: 'inherit' });
}
// Roda a DLL com o dotnet (e não o .exe gerado), como o CI: o Controle de Aplicativo do Windows pode bloquear o
// executável recém-compilado. A pasta do projeto é a raiz de conteúdo (wwwroot).
const url = `http://127.0.0.1:${port}`;
const server = spawn('dotnet', ['bin/Release/net10.0/Instrumenta.Server.dll', '--urls', url], {
  cwd: project,
  stdio: 'inherit',
  env: {
    ...process.env,
    Accounts__ConnectionString: `Host=127.0.0.1;Port=${databasePort};Username=postgres;Database=instrumenta`,
    Accounts__PublicUrl: url,
    Accounts__KeysDirectory: join(tmpdir(), `instrumenta-e2e-keys-${port}`),
    Accounts__Mail__PickupDirectory: mailDirectory,
  },
});

const stop = () => {
  server.kill();
  postgres.kill();
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
server.on('exit', (code) => {
  postgres.kill();
  process.exitCode = code ?? 1;
});
