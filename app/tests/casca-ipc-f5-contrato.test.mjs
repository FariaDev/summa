// F5 (M4+M5): adoção de pacote por importId opaco do host: o Rust resolve o
// destino canônico e a bancada Node recusa args fora do contrato. O que o shim
// manda é provado em `casca-adocao-pacote-fiel.test.mjs`; o Rust só se lê.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {criarFakeInvokeAdocaoNode} from './apoio-adocao-pacote.mjs';

const RAIZ = new URL('..', import.meta.url);
const ler = (relativo) => readFileSync(new URL(relativo, RAIZ), 'utf8').replace(/\r\n/g, '\n');

function assinaturaRust(fonte, comando) {
  let inicio = fonte.indexOf(`pub fn ${comando}(`);
  if (inicio < 0) inicio = fonte.indexOf(`pub(crate) fn ${comando}(`);
  assert.ok(inicio >= 0, `Rust sem comando ${comando}`);
  const fim = fonte.indexOf('{', inicio);
  assert.ok(fim > inicio, `Rust sem assinatura de ${comando}`);
  return fonte.slice(inicio, fim);
}

test('F5 contrato Rust: comandos com EstadoPacote/webview/import_id, guarda primeiro e sem destino livre', () => {
  const adocao = ler('src-tauri/src/adocao.rs');
  const lib = ler('src-tauri/src/lib.rs');
  const pacote = ler('src-tauri/src/pacote.rs');
  for (const [comando, extra] of [
    ['casca_adocao_ler_loja_pacote', 'nome'],
    ['casca_adocao_conversa_dentro', 'arquivo'],
    ['casca_adocao_ler_conversa_pacote', 'arquivo'],
  ]) {
    const assinatura = assinaturaRust(adocao, comando);
    assert.ok(assinatura.includes("estado_pacote: tauri::State<'_, EstadoPacote>"),
      `${comando}: sem EstadoPacote`);
    assert.ok(assinatura.includes('webview: tauri::Webview'), `${comando}: sem webview`);
    assert.ok(assinatura.includes('import_id: String'), `${comando}: sem import_id`);
    assert.ok(assinatura.includes(`${extra}: String`), `${comando}: sem ${extra}`);
    assert.ok(!assinatura.includes('destino'), `${comando}: assinatura aceita destino livre: ${assinatura}`);
    const inicio = adocao.indexOf(`pub fn ${comando}(`);
    const abre = adocao.indexOf('{', inicio);
    const corpo = adocao.slice(abre + 1, adocao.indexOf('\n}', abre));
    const guarda = `crate::remetente::garantir_remetente(&webview, "${comando}")?;`;
    const pos = corpo.indexOf(guarda);
    assert.ok(pos >= 0, `${comando}: sem garantir_remetente`);
    assert.equal(corpo.slice(0, pos).trim(), '', `${comando}: garantir_remetente não é a primeira instrução`);
  }
  for (const funcao of ['ler_loja_pacote', 'conversa_dentro', 'ler_conversa_pacote']) {
    const assinatura = assinaturaRust(adocao, funcao);
    assert.ok(assinatura.includes('estado_pacote: &EstadoPacote'), `${funcao}: sem EstadoPacote`);
    assert.ok(assinatura.includes('import_id: &str'), `${funcao}: sem import_id`);
    assert.ok(!assinatura.includes('destino: &str'), `${funcao}: núcleo ainda aceita destino livre`);
  }
  for (const trecho of [
    'destino_do_import',
    'MAX_CONVERSA_PACOTE_BYTES',
    'symlink_metadata',
    'importId inválido',
    'importId desconhecido',
  ]) {
    assert.ok(adocao.includes(trecho), `adocao.rs sem ${trecho}`);
  }
  assert.ok(pacote.includes('pub(crate) fn destino_do_import'), 'pacote.rs sem destino_do_import');
  assert.ok(lib.includes('.manage(pacote::EstadoPacote::novo())'), 'lib.rs sem manage(EstadoPacote)');
  for (const handler of [
    'adocao::casca_adocao_ler_loja_pacote',
    'adocao::casca_adocao_conversa_dentro',
    'adocao::casca_adocao_ler_conversa_pacote',
  ]) {
    assert.ok(lib.includes(handler), `lib.rs sem handler ${handler}`);
  }
});

test('F5 contrato fake: resolve importId opaco, recusa destino extra e importId inválido/desconhecido', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-f5-contrato-'));
  const dirCasca = path.join(base, 'casca');
  const destino = path.join(base, 'Importada');
  const importId = '0123456789abcdef0123456789abcdef';
  try {
    fs.mkdirSync(dirCasca, {recursive: true});
    fs.mkdirSync(path.join(destino, 'mesa'), {recursive: true});
    fs.mkdirSync(path.join(destino, 'conversas', 'claude'), {recursive: true});
    fs.writeFileSync(path.join(destino, 'mesa', 'review.json'), '[{"question":"q"}]');
    fs.writeFileSync(path.join(destino, 'conversas', 'claude', 'a.json'), '{"messages":[]}');
    const fake = criarFakeInvokeAdocaoNode({
      dirCasca,
      extras: {casca_pacote_importar: () => ({imported: true, destination: destino, importId})},
    });
    await fake.invoke('casca_pacote_importar', {arquivo: 'a', pastaDestino: 'b', nome: 'c'});
    const lida = await fake.invoke('casca_adocao_ler_loja_pacote', {importId, nome: 'review.json'});
    assert.deepEqual(lida, {existe: true, texto: '[{"question":"q"}]'});
    assert.equal(await fake.invoke('casca_adocao_conversa_dentro', {importId, arquivo: 'conversas/claude/a.json'}), true);
    assert.equal(await fake.invoke('casca_adocao_conversa_dentro', {importId, arquivo: '../fora.json'}), false);
    assert.equal(await fake.invoke('casca_adocao_conversa_dentro', {importId, arquivo: 'conversas'}), false);
    assert.equal(await fake.invoke('casca_adocao_conversa_dentro', {importId, arquivo: path.join(destino, 'conversas', 'claude', 'a.json')}), false);
    assert.equal(await fake.invoke('casca_adocao_ler_conversa_pacote', {importId, arquivo: 'conversas/claude/a.json'}), '{"messages":[]}');

    await assert.rejects(
      () => fake.invoke('casca_adocao_ler_loja_pacote', {importId, nome: 'review.json', destino}),
      /argumentos fora do contrato curado/,
      'destino extra não é aceito pelo contrato curado',
    );
    await assert.rejects(
      () => fake.invoke('casca_adocao_ler_loja_pacote', {importId: '../../fora', nome: 'review.json'}),
      /importId inválido/,
    );
    await assert.rejects(
      () => fake.invoke('casca_adocao_ler_loja_pacote', {importId: '0'.repeat(32), nome: 'review.json'}),
      /importId desconhecido/,
    );
    await assert.rejects(
      () => fake.invoke('casca_adocao_ler_loja_pacote', {importId, nome: 'outro.json'}),
      /nome/,
    );
  } finally {
    fs.rmSync(base, {recursive: true, force: true});
  }
});
