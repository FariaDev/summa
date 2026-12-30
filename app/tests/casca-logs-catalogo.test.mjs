// @ts-check
/* Catálogo do texto de log do tutor (correção 1 de logs-153-lacunas-3, item 5):
   a tradução do `logText` fiel (`language-host.cjs:75`) usa a fonte única
   `casca-real/src/locales/pt-BR.json`, não uma lista à mão. Toda chave usada em
   `marcaCatalogo`/`mensagemTutor` no shim precisa traduzir sem devolver o
   código de chave cru. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {textoLogTutorPtBr} from '../casca-real/tutor-falhas.mjs';
import {mensagemTutor} from '../casca-real/tutor-fake.mjs';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const catalogo = JSON.parse(fs.readFileSync(path.join(RAIZ, 'casca-real', 'src', 'locales', 'pt-BR.json'), 'utf8'));

test('catálogo do log: toda chave usada em marcaCatalogo/mensagemTutor no shim traduz pela fonte pt-BR.json', () => {
  const dir = path.join(RAIZ, 'casca-real');
  /** @type {Map<string, string[]>} */
  const chaves = new Map();
  for (const arquivo of fs.readdirSync(dir).filter((nome) => nome.endsWith('.mjs')).sort()) {
    const fonte = fs.readFileSync(path.join(dir, arquivo), 'utf8');
    for (const chamada of fonte.matchAll(/\b(?:marcaCatalogo|mensagemTutor)\(\s*'([^']+)'/g)) {
      const chave = chamada[1];
      if (!chaves.has(chave)) chaves.set(chave, []);
      chaves.get(chave)?.push(arquivo);
    }
  }
  assert.ok(chaves.size > 30, `esperava as chaves literais do shim; achou ${chaves.size}`);
  for (const exemplo of ['err.model.busy', 'err.opencode.unconfirmed', 'opencode.event.providerAuth', 'opencode.event.providerFailed']) {
    assert.ok(chaves.has(exemplo), `chave ${exemplo} deveria aparecer no shim`);
  }
  for (const [chave, arquivos] of chaves) {
    assert.equal(typeof catalogo[chave], 'string', `${chave} (${arquivos.join(', ')}) não existe em pt-BR.json`);
    const traduzida = textoLogTutorPtBr(mensagemTutor(chave));
    assert.equal(traduzida, catalogo[chave], `${chave} (${arquivos.join(', ')}) saiu crua: ${JSON.stringify(traduzida)}`);
    assert.notEqual(traduzida, chave, `${chave} não pode sair como código de chave`);
    assert.ok(!traduzida.includes('\uE000') && !traduzida.includes('\uE001') && !traduzida.includes('\uE002'), `${chave}: marcas privadas sobraram na saída`);
  }
});

test('catálogo do log: todas as chaves de pt-BR.json estão disponíveis na tradução (fonte única, sem lista à mão)', () => {
  for (const [chave, frase] of Object.entries(catalogo)) {
    const traduzida = textoLogTutorPtBr('\uE000' + chave);
    assert.equal(traduzida, frase, `${chave} deveria traduzir por pt-BR.json`);
  }
});

test('catálogo do log: chaves fora da lista antiga traduzem com argumentos e aninhamento como o logText fiel', () => {
  assert.equal(
    textoLogTutorPtBr(mensagemTutor('err.model.busy')),
    'Aguarde ou pare a resposta antes de mudar o modelo.',
  );
  assert.equal(
    textoLogTutorPtBr(mensagemTutor('opencode.event.providerFailed')),
    'O tutor não respondeu. Envie de novo ou escolha outro modelo.',
  );
  assert.equal(
    textoLogTutorPtBr(mensagemTutor('opencode.event.providerAuth', {provider: mensagemTutor('opencodeProviders.grok')})),
    'Reconecte o Grok em Configurações → Tutor e envie de novo.',
  );
  assert.equal(
    textoLogTutorPtBr(mensagemTutor('opencode.mcp.failed', {reason: mensagemTutor('opencode.mcp.reason.timeout')})),
    'As ferramentas da Summa não entraram nesta sessão (PDF, GeoGebra, atividades): o servidor não respondeu a tempo. Abra a sessão de novo para tentar.',
  );
  assert.equal(
    textoLogTutorPtBr(mensagemTutor('opencode.mcp.failed.http', {status: '503'})),
    'As ferramentas da Summa não entraram nesta sessão (PDF, GeoGebra, atividades): o servidor recusou o registro (HTTP 503). Abra a sessão de novo para tentar.',
  );
  const inconclusa = textoLogTutorPtBr(mensagemTutor('err.opencode.unconfirmed', {action: 'opencode.action.compact'}));
  assert.match(inconclusa, /^Não deu para confirmar /);
  assert.match(inconclusa, /a compactação\. Pode ter chegado ao tutor; nada será reenviado sozinho\.$/);
});
