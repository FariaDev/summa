/* A versão que o app mostra é a do pacote. Com o número velho, o Sobre e o
   relatório de problema mentem e as Novidades da versão nova não abrem. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {VERSAO_SUMMA} from '../casca-real/config-metodos.mjs';
import {pendingReleaseNotes} from '../casca-real/src/release-notes.mjs';

const ler = (/** @type {string} */ caminho) => readFileSync(new URL(caminho, import.meta.url), 'utf8');

test('Sobre, Tauri e Cargo usam a mesma versão do package.json', () => {
  const {version} = JSON.parse(ler('../package.json'));
  assert.equal(VERSAO_SUMMA, version);
  assert.equal(JSON.parse(ler('../src-tauri/tauri.conf.json')).version, version);
  assert.equal(/^version = "([^"]+)"/m.exec(ler('../src-tauri/Cargo.toml'))?.[1], version);
});

test('quem vem da 1.5.3 vê as Novidades da versão nova uma vez', () => {
  const vindo = pendingReleaseNotes({seen: '1.5.3', current: VERSAO_SUMMA, firstRun: false});
  assert.deepEqual(vindo.notes.map((nota) => nota.version), ['2.0.0']);
  assert.equal(vindo.seen, VERSAO_SUMMA);
  assert.deepEqual(pendingReleaseNotes({seen: VERSAO_SUMMA, current: VERSAO_SUMMA, firstRun: false}).notes, []);
});
