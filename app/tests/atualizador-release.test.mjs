import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {crc32} from 'node:zlib';

import {montarLatest, pacotes} from '../scripts/assinar-atualizador.mjs';
import {chavePublicaDeVerdade} from '../scripts/atualizador-ligado.mjs';
import {gerarZipPonte} from '../scripts/gerar-zip-ponte.mjs';

const conf = JSON.parse(readFileSync(new URL('../src-tauri/tauri.updater.conf.json', import.meta.url), 'utf8'));

test('o app novo procura o latest.json na tag fixa das releases da summa', () => {
  assert.deepEqual(conf.plugins.updater.endpoints, ['https://github.com/FariaDev/summa/releases/download/atualizador/latest.json']);
});

test('chave de exemplo não liga o atualizador; uma chave pública liga', () => {
  assert.equal(chavePublicaDeVerdade(Buffer.from('untrusted comment: minisign public key: SUBSTITUIR\nX').toString('base64')), false);
  assert.equal(chavePublicaDeVerdade(Buffer.from('untrusted comment: minisign public key: AB12\nRWQ').toString('base64')), true);
  assert.equal(chavePublicaDeVerdade(''), false);
});

test('latest.json aponta cada sistema para o seu pacote; faltando um, não assina nada', () => {
  const pasta = mkdtempSync(join(tmpdir(), 'summa-latest-'));
  try {
    const assinados = [];
    const assinar = (arquivo) => { assinados.push(arquivo); writeFileSync(`${arquivo}.sig`, 'sig\n'); };
    const entrada = {versao: '2.0.0', pasta, notas: 'n', data: new Date('2027-01-02T03:04:05.678Z'), assinar};
    assert.throws(() => montarLatest(entrada), /faltam/);
    assert.equal(assinados.length, 0);
    for (const {arquivo} of pacotes('2.0.0')) writeFileSync(join(pasta, arquivo), arquivo);
    const latest = montarLatest(entrada);
    assert.deepEqual(Object.keys(latest.platforms).sort(), ['darwin-aarch64', 'darwin-aarch64-app', 'linux-x86_64-appimage', 'windows-x86_64-nsis']);
    assert.equal(latest.platforms['windows-x86_64-nsis'].url, 'https://github.com/FariaDev/summa/releases/download/v2.0.0/Summa-Setup-2.0.0.exe');
    assert.equal(latest.pub_date, '2027-01-02T03:04:05Z');
  } finally {
    rmSync(pasta, {recursive: true, force: true});
  }
});

test('zip da ponte: sem desk/package.json, com CRC certo e bytes estáveis', () => {
  const pasta = mkdtempSync(join(tmpdir(), 'summa-zip-'));
  try {
    const um = readFileSync(gerarZipPonte({versao: '2.0.0', destino: pasta}));
    const dois = readFileSync(gerarZipPonte({versao: '2.0.0', destino: pasta}));
    assert.ok(um.equals(dois));
    assert.ok(!um.includes('desk/package.json'));
    const nome = um.readUInt16LE(26);
    const tamanho = um.readUInt32LE(18);
    assert.equal(um.readUInt32LE(14), crc32(um.subarray(30 + nome, 30 + nome + tamanho)));
  } finally {
    rmSync(pasta, {recursive: true, force: true});
  }
});
