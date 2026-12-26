// Grava as mensagens de uma planta de verdade como dados fixos das telas (ui-tests). Uso, com o servidor em
// http://localhost:5080: node ui-tests/record-fixtures.mjs
import { writeFileSync } from 'node:fs';

const base = process.env.SERVER ?? 'http://localhost:5080';
const json = (r) => r.json();
const scenarios = await fetch(`${base}/api/scenarios`).then(json);
const health = await fetch(`${base}/api/health`).then(json);
const created = await fetch(`${base}/api/plants`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ scenarioId: 'caldeira', noiseSeed: 101 }),
});
const plant = await created.json();
// A planta é deste visitante: o cookie vai em todos os pedidos.
const headers = { cookie: created.headers.getSetCookie()[0].split(';')[0] };
const protocol = (await import('../src/net/contracts.generated.ts').catch(() => null))
  ?.PlantSocketProtocol;

const messages = {};
const states = [];
const socket = new WebSocket(`${base.replace('http', 'ws')}/api/plants/${plant.id}/ws`, {
  headers,
});
await new Promise((resolve) => (socket.onopen = resolve));
socket.send(JSON.stringify({ type: 'hello', protocolVersion: protocol?.version ?? 5 }));
socket.onmessage = (event) => {
  const message = JSON.parse(event.data);
  messages[message.type] = message;
  if (message.type === 'state') states.push(message);
  if (message.type === 'welcome')
    socket.send(JSON.stringify({ type: 'subscribeMonitor', enabled: true }));
};
// Um degrau na carga (FV-103) aos 5 s, para os gráficos terem uma resposta para mostrar.
await new Promise((resolve) => setTimeout(resolve, 5_000));
socket.send(JSON.stringify({ type: 'setDisturbance', input: 'FV-103_command', value: 0.7 }));
await new Promise((resolve) => setTimeout(resolve, 25_000));
socket.close();
// O histórico que um cliente que chegasse agora receberia: os estados recebidos, em ordem.
messages.history = {
  type: 'history',
  run: states.at(-1).run,
  times: states.map((s) => s.time),
  inputs: states.map((s) => s.inputs),
  outputs: states.map((s) => s.outputs),
};
const ioMap = await fetch(`${base}/api/plants/${plant.id}/io-map`, { headers }).then(json);
await fetch(`${base}/api/plants/${plant.id}`, { method: 'DELETE', headers });

writeFileSync(
  new URL('./fixtures/caldeira.json', import.meta.url),
  JSON.stringify({ health, scenarios, plant, ioMap, messages }, null, 1) + '\n',
);
console.log('mensagens gravadas:', Object.keys(messages).join(', '));
