// @ts-check
/* Remoção da conversa nativa como a fiel 1.5.3
   (`conversation-attachments.cjs:274-296`, exposto como
   `conversations.removeNativeConversation`): apaga o descritor, o sidecar
   `.turn` e a pasta de anexos DAQUELA conversa, dentro de `conversations/`;
   nome fora de `<engine>-<uuid>.json` é recusado antes de virar caminho. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const RAIZ_TESTE = fs.mkdtempSync(path.join(os.tmpdir(), 'casca-conversa-remover-fiel-'));
const ID_A = '11111111-1111-4111-8111-111111111111';
const ID_B = '22222222-2222-4222-8222-222222222222';
const NOME_RE = /^(opencode|claude)-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.json$/;

test.after(() => fs.rmSync(RAIZ_TESTE, {recursive: true, force: true}));

/** Fake do comando Rust `casca_conversa_remover` sobre diretório temporário real. */
function invokeTemporario(/** @type {string} */ raiz, /** @type {Array<{comando: string, args: any}>} */ chamadas) {
  const conversas = path.join(raiz, 'conversations');
  return async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    chamadas.push({comando, args});
    if (comando !== 'casca_conversa_remover') throw Error(`comando inesperado no teste: ${comando}`);
    const nome = String(args.nome || '');
    const casa = NOME_RE.exec(nome);
    if (!casa) {
      throw Error(`casca_conversa_remover: recebido nome ${JSON.stringify(nome)}; esperado (opencode|claude)-<uuid>.json.`);
    }
    const pasta = path.join(conversas, 'attachments', `${casa[1]}-${casa[2]}`);
    let attachments = false;
    if (fs.existsSync(pasta)) {
      fs.rmSync(pasta, {recursive: true, force: true});
      attachments = true;
    }
    let descriptor = false;
    const arquivoDescritor = path.join(conversas, nome);
    for (const arquivo of [arquivoDescritor, path.join(conversas, `${nome}.turn`)]) {
      try {
        fs.unlinkSync(arquivo);
        if (arquivo === arquivoDescritor) descriptor = true;
      } catch (erro) {
        if (/** @type {NodeJS.ErrnoException} */ (erro).code !== 'ENOENT') throw erro;
      }
    }
    return {descriptor, attachments};
  };
}

test('remover conversa apaga descritor, sidecar .turn e a pasta de anexos só daquela conversa', async () => {
  const {removerConversaNativa} = await import('../casca-real/loja-conversa.mjs');
  const raiz = path.join(RAIZ_TESTE, 'alvo');
  const conversas = path.join(raiz, 'conversations');
  const nomeA = `opencode-${ID_A}.json`;
  const nomeB = `claude-${ID_B}.json`;
  const pastaA = path.join(conversas, 'attachments', `opencode-${ID_A}`);
  const pastaB = path.join(conversas, 'attachments', `claude-${ID_B}`);
  fs.mkdirSync(pastaA, {recursive: true});
  fs.mkdirSync(pastaB, {recursive: true});
  fs.writeFileSync(path.join(conversas, nomeA), '{}');
  fs.writeFileSync(path.join(conversas, `${nomeA}.turn`), '{}');
  fs.writeFileSync(path.join(pastaA, `${'a'.repeat(64)}.png`), 'imagem A');
  fs.writeFileSync(path.join(conversas, nomeB), '{}');
  fs.writeFileSync(path.join(pastaB, `${'f'.repeat(64)}.png`), 'sem referência');
  const sentinela = path.join(raiz, 'sentinela.txt');
  fs.writeFileSync(sentinela, 'fora');
  const chamadas = [];
  const invoke = invokeTemporario(raiz, chamadas);

  assert.deepEqual(await removerConversaNativa(invoke, ID_A), {descriptor: true, attachments: true});
  assert.equal(fs.existsSync(path.join(conversas, nomeA)), false, 'descritor alvo sai');
  assert.equal(fs.existsSync(path.join(conversas, `${nomeA}.turn`)), false, 'sidecar .turn alvo sai');
  assert.equal(fs.existsSync(pastaA), false, 'pasta de anexos alvo sai');
  assert.equal(fs.existsSync(path.join(conversas, nomeB)), true, 'outra conversa fica');
  assert.equal(fs.existsSync(path.join(pastaB, `${'f'.repeat(64)}.png`)), true, 'anexo de outra conversa fica');
  assert.equal(fs.existsSync(sentinela), true, 'fora de conversations/ fica');
  assert.deepEqual(chamadas, [{comando: 'casca_conversa_remover', args: {nome: nomeA}}]);
  assert.deepEqual(await removerConversaNativa(invoke, ID_A), {descriptor: false, attachments: false}, 'ausente vira false/false');
});

test('remoção parcial devolve o que existia e aceita nome gerenciado', async () => {
  const {removerConversaNativa} = await import('../casca-real/loja-conversa.mjs');
  const raiz = path.join(RAIZ_TESTE, 'parcial');
  const conversas = path.join(raiz, 'conversations');
  const nomeSoAnexos = `opencode-${ID_A}.json`;
  fs.mkdirSync(path.join(conversas, 'attachments', `opencode-${ID_A}`), {recursive: true});
  fs.writeFileSync(path.join(conversas, 'attachments', `opencode-${ID_A}`, `${'b'.repeat(64)}.png`), 'só anexo');
  const nomeSoTurno = `opencode-${ID_B}.json`;
  fs.writeFileSync(path.join(conversas, `${nomeSoTurno}.turn`), '{}');
  const chamadas = [];
  const invoke = invokeTemporario(raiz, chamadas);

  assert.deepEqual(await removerConversaNativa(invoke, nomeSoAnexos), {descriptor: false, attachments: true},
    'sem descritor mas com pasta de anexos');
  assert.equal(fs.existsSync(path.join(conversas, 'attachments', `opencode-${ID_A}`)), false);
  assert.deepEqual(await removerConversaNativa(invoke, nomeSoTurno), {descriptor: false, attachments: false},
    'só sidecar .turn não marca descritor');
  assert.equal(fs.existsSync(path.join(conversas, `${nomeSoTurno}.turn`)), false, 'sidecar .turn sai mesmo sem descritor');
});

test('id malicioso ou fora do formato é recusado com o valor recebido antes de tocar o disco', async () => {
  const {removerConversaNativa} = await import('../casca-real/loja-conversa.mjs');
  const raiz = path.join(RAIZ_TESTE, 'malicioso');
  const conversas = path.join(raiz, 'conversations');
  fs.mkdirSync(path.join(conversas, 'attachments', `opencode-${ID_A}`), {recursive: true});
  fs.writeFileSync(path.join(conversas, `opencode-${ID_A}.json`), '{}');
  const sentinela = path.join(raiz, 'escape.json');
  fs.writeFileSync(sentinela, 'fora');
  const chamadas = [];
  const invoke = invokeTemporario(raiz, chamadas);

  for (const malicioso of [
    '../escape.json',
    '../../escape.json',
    'opencode-../escape.json',
    'opencode-11111111-1111-4111-8111-111111111111.json.turn',
    `conversations/opencode-${ID_A}.json`,
    path.join(conversas, `opencode-${ID_A}.json`),
    '',
  ]) {
    await assert.rejects(removerConversaNativa(invoke, malicioso), (erro) => {
      assert.match(String(erro.message), /conversa nativa: recebido/);
      assert.match(String(erro.message), /esperado UUID ou \(opencode\|claude\)-<uuid>\.json/);
      assert.ok(String(erro.message).includes(JSON.stringify(malicioso)), `erro cita o valor recebido: ${erro.message}`);
      return true;
    });
  }
  assert.deepEqual(chamadas, [], 'comando não é chamado com nome inválido');
  assert.equal(fs.existsSync(sentinela), true, 'arquivo fora de conversations/ intacto');
  assert.equal(fs.existsSync(path.join(conversas, `opencode-${ID_A}.json`)), true, 'conversa válida intacta');
});
