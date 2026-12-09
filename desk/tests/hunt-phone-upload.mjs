/* Caça a bugs: envio de fotos pelo celular (`phone-host.cjs`). Nenhum
   achado nesta leva — o hunt fica como proteção das fronteiras que a
   suíte de unidade não exercita ponta a ponta: foto exatamente no teto
   de 15 MB, teto de bytes da sessão estourando antes do de fotos, tipo
   disfarçado (bytes de PDF com nome/Content-Type de JPEG), pedidos
   concorrentes disputando a última vaga e o mesmo id, e `stop()` no meio
   de um upload gotejante. Servidor HTTP de verdade em 127.0.0.1, como em
   `phone-host.test.mjs`. Hunt puro de Node, sem Electron.
   Uso: `npm run hunts -- hunt-phone-upload`. */
import assert from 'node:assert/strict';
import http from 'node:http';
import {createRequire} from 'node:module';
import {createI18n} from '../src/i18n.mjs';
import ptBR from '../src/locales/pt-BR.json' with {type: 'json'};
import en from '../src/locales/en.json' with {type: 'json'};
import {syntheticJpeg, syntheticPng} from './phone-photo-fixtures.mjs';

const require = createRequire(import.meta.url);
const {createPhoneHost} = require('../phone-host.cjs');
const core = require('../src/generated/phonedrop.core.js').default;

let crashed = null;
process.on('uncaughtException', (e) => { crashed = e; });
process.on('unhandledRejection', (e) => { crashed = e; });

function harness() {
  const i18n = createI18n({catalogs: {'pt-BR': ptBR, en}, language: 'pt-BR'});
  const events = [];
  const host = createPhoneHost({
    t: i18n.t, language: () => 'pt-BR', interfaces: () => ({}), forcedAddress: '127.0.0.1',
    send: (channel, payload) => events.push({channel, ...payload}),
  });
  return {host, photos: () => events.filter((e) => e.photo).map((e) => e.photo)};
}
function request(url, {method = 'GET', path: p, body, headers = {}} = {}) {
  const target = new URL(url);
  return new Promise((resolve, reject) => {
    const req = http.request({host: target.hostname, port: target.port, method, path: p ?? target.pathname, headers}, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({status: res.statusCode, body: Buffer.concat(chunks).toString('utf8')}));
    });
    req.on('error', reject);
    req.end(body);
  });
}
const upload = (url, body, headers = {}) => request(url, {method: 'POST', path: `${new URL(url).pathname}/photo`, body, headers: {'Content-Type': 'image/jpeg', ...headers}});
const MAX = core.maxFileBytes();
const jpegDe = (total) => Buffer.concat([syntheticJpeg(), Buffer.alloc(Math.max(0, total - syntheticJpeg().length), 7)]);

/* 1. Exatamente no teto de 15 MB aceita; um byte acima recusa por tamanho. */
{
  const {host, photos} = harness();
  const {url} = await host.start();
  try {
    assert.equal((await upload(url, jpegDe(MAX))).status, 201, 'foto no teto exato entra');
    const acima = await upload(url, jpegDe(MAX + 1));
    assert.equal(acima.status, 413);
    assert.equal(JSON.parse(acima.body).reason, 'size');
    assert.equal(photos().length, 1);
  } finally { host.stop(); }
}
/* 2. Teto de bytes da sessão: seis fotos de 15 MB passam (90 MB); a sétima
      estoura os 100 MB da sessão antes de completar as 12 fotos. */
{
  const {host, photos} = harness();
  const {url} = await host.start();
  try {
    const grande = jpegDe(MAX);
    const statuses = [];
    for (let i = 0; i < 7; i++) statuses.push((await upload(url, grande)).status);
    assert.deepEqual(statuses, [201, 201, 201, 201, 201, 201, 413]);
    assert.equal(photos().length, 6);
  } finally { host.stop(); }
}
/* 3. Tipo disfarçado: o que vale são os bytes, nunca o nome nem o
      Content-Type; PNG com nome de JPEG entra como PNG. */
{
  const {host, photos} = harness();
  const {url} = await host.start();
  try {
    const pdf = Buffer.from(`%PDF-1.7\n${'1 0 obj\n<<>>\nendobj\n'.repeat(8)}trailer\n%%EOF\n${'x'.repeat(200)}`);
    const pdfDisguised = await upload(url, pdf);
    assert.equal(pdfDisguised.status, 415, 'bytes de PDF com Content-Type de JPEG são recusados');
    assert.equal(JSON.parse(pdfDisguised.body).reason, 'type');
    const cabecaJpegCorpoPdf = Buffer.concat([syntheticJpeg().subarray(0, 20), Buffer.from('%PDF-1.7 resto que não é segmento')]);
    assert.equal((await upload(url, cabecaJpegCorpoPdf)).status, 415, 'cabeça de JPEG com corpo que não fecha recusa');
    assert.equal((await upload(url, syntheticPng({text: false}))).status, 201, 'PNG de verdade entra');
    assert.equal(photos().at(-1).mimeType, 'image/png', 'o tipo emitido é o dos bytes, não o do Content-Type');
    assert.equal(photos().length, 1);
  } finally { host.stop(); }
}
/* 4. Concorrência: o mesmo id em cinco pedidos paralelos emite uma foto
      só; cinco pedidos disputando a última vaga aceitam exatamente um. */
{
  const {host, photos} = harness();
  const {url} = await host.start();
  try {
    const headers = {'X-Mesa-Photo-Id': 'foto-concorrente-1'};
    const same = await Promise.all(Array.from({length: 5}, () => upload(url, syntheticJpeg(), headers)));
    assert.deepEqual(same.map((r) => r.status).sort(), [200, 200, 200, 200, 201]);
    assert.equal(photos().length, 1, 'o id repetido em paralelo não duplica a foto');
    for (let i = 0; i < 10; i++) await upload(url, syntheticJpeg());
    const race = await Promise.all(Array.from({length: 5}, () => upload(url, syntheticJpeg())));
    assert.equal(race.filter((r) => r.status === 201).length, 1, 'uma vaga, um aceite');
    assert.equal(race.filter((r) => r.status === 413 && JSON.parse(r.body).reason === 'full').length, 4);
    assert.equal(photos().length, 12);
    assert.equal((await upload(url, syntheticJpeg())).status, 413, 'a 13ª foto é recusada');
  } finally { host.stop(); }
}
/* 5. stop() no meio de um upload: o cliente cai, nada é emitido, nada
      vaza para a sessão seguinte e o processo não quebra no caminho de
      erro. */
{
  const {host, photos} = harness();
  const {url} = await host.start();
  const target = new URL(url);
  const clientDone = new Promise((resolve) => {
    const req = http.request({host: target.hostname, port: target.port, method: 'POST', path: `${target.pathname}/photo`, headers: {'Content-Type': 'image/jpeg'}}, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({status: res.statusCode}));
    });
    req.on('error', (e) => resolve({error: e.code || e.message}));
    req.write(syntheticJpeg().subarray(0, 20));
    /* Espera fixa: tempo de o servidor começar a ler o corpo antes do
       stop — sem ela a corrida vira cabeçalho contra closeAllConnections. */
    setTimeout(() => {
      host.stop();
      setTimeout(() => { req.write(Buffer.from('resto')); req.end(); }, 60);
    }, 250);
  });
  const answer = await clientDone;
  assert.ok(answer.error || answer.status === 404, `o envio cortado não é aceito (${JSON.stringify(answer)})`);
  assert.equal(photos().length, 0, 'nada do upload cortado é emitido');
  assert.equal(host.snapshot().state, 'stopped');
  const again = await host.start();
  try {
    const late = await request(new URL(again.url).origin, {method: 'POST', path: `${target.pathname}/photo`, body: syntheticJpeg()});
    assert.equal(late.status, 404, 'o token da sessão parada não vale na nova');
    assert.equal(photos().length, 0, 'o upload cortado não aparece na sessão nova');
  } finally { host.stop(); }
}
assert.equal(crashed, null, `nenhuma exceção escapou no caminho de erro: ${crashed && crashed.message}`);

console.log('HUNT phone-upload PASSED');
