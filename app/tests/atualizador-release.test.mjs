import assert from 'node:assert/strict';
import {createHash, generateKeyPairSync, sign} from 'node:crypto';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {crc32} from 'node:zlib';

import {assinaturaConfere, montarLatest, pacotes} from '../scripts/assinar-atualizador.mjs';
import {chavePublicaDeVerdade} from '../scripts/atualizador-ligado.mjs';
import {gerarZipPonte} from '../scripts/gerar-zip-ponte.mjs';

const conf = JSON.parse(readFileSync(new URL('../src-tauri/tauri.updater.conf.json', import.meta.url), 'utf8'));

test('o app novo procura o latest.json na tag fixa das releases da summa', () => {
  assert.deepEqual(conf.plugins.updater.endpoints, ['https://github.com/FariaDev/summa/releases/download/atualizador/latest.json']);
});

test('a chave pública do app é a de verdade', () => {
  assert.equal(chavePublicaDeVerdade(conf.plugins.updater.pubkey), true);
  assert.match(Buffer.from(conf.plugins.updater.pubkey, 'base64').toString(), /^untrusted comment: minisign public key: 55EBF57475700D19\n/);
});

test('só vale a assinatura feita com a chave do app, sobre o mesmo arquivo', () => {
  const minisign = (...partes) => Buffer.from(`untrusted comment: x\n${Buffer.concat(partes).toString('base64')}\n`).toString('base64');
  const {publicKey, privateKey} = generateKeyPairSync('ed25519');
  const id = Buffer.from('12345678'), conteudo = Buffer.from('pacote');
  const chavePublica = minisign(Buffer.from('Ed'), id, Buffer.from(publicKey.export({format: 'jwk'}).x, 'base64url'));
  const assinatura = minisign(Buffer.from('ED'), id, sign(null, createHash('blake2b512').update(conteudo).digest(), privateKey));
  assert.equal(assinaturaConfere({conteudo, assinatura, chavePublica}), true);
  assert.equal(assinaturaConfere({conteudo: Buffer.from('outro'), assinatura, chavePublica}), false);
  assert.equal(assinaturaConfere({conteudo, assinatura, chavePublica: conf.plugins.updater.pubkey}), false);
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
