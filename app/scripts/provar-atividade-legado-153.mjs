// @ts-check
/* Prova de interoperabilidade com a 1.5.3 real (`desk/activity-store.cjs`):
   - a 1.5.3 cria a loja na pasta original;
   - o porte (métodos reais de `criarMetodosCartaoAtividades`, invoke ligado a
     disco temporário) salva estado e revisa pela conversa `legado:<rel>`;
   - a 1.5.3 reaberta lê o estado NOVO, a versão nova e a mesma lista, sem
     pasta nova em `activities/`;
   - o inverso (1.5.3 grava, porte lê);
   - comparação byte a byte de `index.json`, `state.json` e `docs/*.json`
     entre o porte e a 1.5.3 para a mesma operação, com os mesmos ids, horas
     e entradas injetados;
   - mapa de bytes de `activities/` antes/depois de abrir/listar/ler: igual.
   Uso: node scripts/provar-atividade-legado-153.mjs <pasta-extraida-da-1.5.3>
   Só dados sintéticos em pasta temporária; apaga a pasta no fim. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosCartaoAtividades, normalizarSpecAtividade} from '../casca-real/cartao-atividades-shim.mjs';

const dir153 = process.argv[2];
if (!dir153) {
  console.error('uso: node scripts/provar-atividade-legado-153.mjs <pasta-extraida-da-1.5.3>');
  process.exit(2);
}
const caminhoStore153 = path.resolve(dir153, 'desk', 'activity-store.cjs');
if (!fs.existsSync(caminhoStore153)) {
  console.error(`1.5.3 não encontrada em ${caminhoStore153} (extraia com: git -C ~/Developer/summa archive v1.5.3 desk | tar -x -C <tmp>)`);
  process.exit(2);
}
const require153 = createRequire(import.meta.url);
const store153mod = require153(caminhoStore153);
const {createActivityStore} = store153mod;

const REL = 'conversations/opencode-22222222-2222-4222-8222-222222222222.json';
const TOKEN = `legado:${REL}`;
const SPEC_A = {
  title: 'Contador legado', objective: 'Revisar o contador', alternativeMarkdown: 'some',
  html: '<p>legado A</p>', css: '', js: '',
};
const SPEC_B = {
  title: 'Contador revisado', objective: 'Publicar a versão nova', alternativeMarkdown: 'nova',
  html: '<p>versão nova</p>', css: '', js: '',
};
const ESTADO_NOVO = {values: {passo: 4, entradas: {alvo: '40'}}, attempt: {tentativa: 1}};
const AGORA = 5000;
const CRIADO_EM = 1111;

const raizTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-prova-atividade-legado-153-'));
const runtime = path.join(raizTmp, 'casca');
const ABS = `${runtime.replace(/\\/g, '/')}/${REL}`;
const pastasAtividade = () => {
  const base = path.join(runtime, 'activities');
  if (!fs.existsSync(base)) return [];
  return fs.readdirSync(base, {withFileTypes: true})
    .filter((e) => e.isDirectory() && /^[0-9a-f]{24}$/.test(e.name))
    .map((e) => e.name)
    .sort();
};

/** Snapshot recursivo byte a byte de `<runtime>/activities` (relativo → Buffer). */
function retratoAtividades() {
  /** @type {Map<string, Buffer>} */
  const mapa = new Map();
  const base = path.join(runtime, 'activities');
  const andar = (dir, prefixo) => {
    if (!fs.existsSync(dir)) return;
    for (const entrada of fs.readdirSync(dir, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
      const rel = prefixo ? `${prefixo}/${entrada.name}` : entrada.name;
      const cheio = path.join(dir, entrada.name);
      if (entrada.isDirectory()) andar(cheio, rel);
      else mapa.set(`activities/${rel}`, fs.readFileSync(cheio));
    }
  };
  andar(base, '');
  return mapa;
}

function hashRetrato(mapa) {
  const hash = crypto.createHash('sha256');
  for (const [chave, bytes] of [...mapa.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    hash.update(chave);
    hash.update('\0');
    hash.update(bytes);
    hash.update('\0');
  }
  return hash.digest('hex');
}

function restaurarRetrato(antes) {
  const base = path.join(runtime, 'activities');
  fs.rmSync(base, {recursive: true, force: true});
  for (const [rel, bytes] of antes) {
    const cheio = path.join(runtime, rel);
    fs.mkdirSync(path.dirname(cheio), {recursive: true});
    fs.writeFileSync(cheio, bytes);
  }
}

function escreverAtomico(caminho, texto) {
  fs.mkdirSync(path.dirname(caminho), {recursive: true});
  const tmp = path.join(path.dirname(caminho), `.${path.basename(caminho)}.${crypto.randomBytes(4).toString('hex')}.tmp`);
  fs.writeFileSync(tmp, texto);
  fs.renameSync(tmp, caminho);
}

function pastaValida(pasta) {
  if (typeof pasta !== 'string' || !/^[0-9a-f]{24}$/.test(pasta)) {
    throw new Error(`casca_atividade_loja: recebido pasta ${JSON.stringify(pasta)}; esperado 24 caracteres hex minúsculos.`);
  }
  return pasta;
}

/** Invoke do porte ligado a disco temporário (comandos `casca_atividade_loja_*`). */
function criarInvokeDisco() {
  /** @type {string[]} */
  const gravacoes = [];
  const invoke = async (/** @type {string} */ comando, /** @type {Record<string, any>} */ args = {}) => {
    if (comando === 'casca_atividade_doc_gravar') {
      const caminho = path.join(runtime, 'activity-docs', `${args.id}-v${args.versao}.html`);
      fs.mkdirSync(path.dirname(caminho), {recursive: true});
      fs.writeFileSync(caminho, String(args.html ?? ''));
      gravacoes.push(`activity-docs/${args.id}-v${args.versao}.html`);
      return null;
    }
    if (typeof comando === 'string' && comando.startsWith('casca_atividade_loja_')) {
      const base = path.join(runtime, 'activities');
      if (comando === 'casca_atividade_loja_listar_pastas') return pastasAtividade();
      const pasta = pastaValida(args.pasta);
      const dir = path.join(base, pasta);
      if (comando === 'casca_atividade_loja_ler_index') {
        try { return fs.readFileSync(path.join(dir, 'index.json'), 'utf8'); } catch (e) {
          if (e?.code === 'ENOENT') return null;
          throw e;
        }
      }
      if (comando === 'casca_atividade_loja_gravar_index') {
        escreverAtomico(path.join(dir, 'index.json'), String(args.texto));
        gravacoes.push(`activities/${pasta}/index.json`);
        return null;
      }
      if (comando === 'casca_atividade_loja_ler_state') {
        try { return fs.readFileSync(path.join(dir, 'state.json'), 'utf8'); } catch (e) {
          if (e?.code === 'ENOENT') return null;
          throw e;
        }
      }
      if (comando === 'casca_atividade_loja_gravar_state') {
        escreverAtomico(path.join(dir, 'state.json'), String(args.texto));
        gravacoes.push(`activities/${pasta}/state.json`);
        return null;
      }
      if (comando === 'casca_atividade_loja_ler_doc') {
        try { return fs.readFileSync(path.join(dir, 'docs', `${args.id}-v${args.versao}.json`), 'utf8'); } catch (e) {
          if (e?.code === 'ENOENT') return null;
          throw e;
        }
      }
      if (comando === 'casca_atividade_loja_gravar_doc') {
        escreverAtomico(path.join(dir, 'docs', `${args.id}-v${args.versao}.json`), String(args.texto));
        gravacoes.push(`activities/${pasta}/docs/${args.id}-v${args.versao}.json`);
        return null;
      }
    }
    return null;
  };
  return {invoke, gravacoes};
}

function criarPorte() {
  const {invoke, gravacoes} = criarInvokeDisco();
  const cartao = criarMetodosCartaoAtividades({
    invoke, nucleos, ajudantes,
    sessaoAtual: () => ({sessionId: TOKEN, conversationId: TOKEN}),
    cursoAtual: () => ({id: 'curso-b1'}),
    temaAtual: () => 'light',
    idiomaAtividade: () => 'pt-BR',
    diretorioCasca: () => runtime,
    montarCorpoPeca: (/** @type {any} */ definicao) => `<div id="mesa-activity-root">${definicao.titulo}</div>`,
    cssRoteiroPeca: () => '',
    agora: () => AGORA,
  });
  return {cartao, gravacoes};
}

function mostrarArquivos(mapa) {
  return [...mapa.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([rel, bytes]) => `${rel} (${bytes.length} bytes, sha256=${crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 16)})`);
}

let resultado = 0;
try {
  fs.mkdirSync(runtime, {recursive: true});
  /* 1. A 1.5.3 cria a loja na pasta original. */
  const storeInicial = createActivityStore({runtime});
  const criado = await storeInicial.publish({
    conversationId: ABS, generation: 1, toolCallId: 'call-inicial', callRef: 'ref-inicial',
    spec: SPEC_A, createdAt: CRIADO_EM, heights: [[320, 400], [720, 380]],
  });
  const inicial = retratoAtividades();
  const pastasIniciais = pastasAtividade();
  console.log('=== 1.5.3 cria a loja ===');
  console.log(`conversa=${ABS}`);
  console.log(`pasta=${pastasIniciais.join(',')}`);
  console.log(`item=${criado.id} v${criado.version} hash=${criado.hash}`);
  console.log(`arquivos: ${mostrarArquivos(inicial).join(' | ')}`);
  assert.equal(pastasIniciais.length, 1);

  /* 2. Porte salva estado e revisa pela conversa legada; 1.5.3 reaberta lê. */
  restaurarRetrato(inicial);
  const porta = criarPorte();
  const escopoPorte = await porta.cartao.capturarEscopoAtividade();
  const salvoPorte = await porta.cartao.metodos.activityStateSave({
    id: criado.id, version: 1, hash: criado.hash, scopeRef: escopoPorte.scopeRef, state: ESTADO_NOVO,
  });
  const revisadaPorte = await porta.cartao.publicarAtividadeDaPonte({
    scopeRef: escopoPorte.scopeRef,
    spec: {...SPEC_B, activityId: criado.id},
    toolCallId: 'call-revisao',
  });
  const retratoPorte = retratoAtividades();
  const pastasPorte = pastasAtividade();
  console.log('\n=== porte (legado:<rel>) salva estado e revisa ===');
  console.log(`stateSave=${JSON.stringify(salvoPorte)} revisão=${revisadaPorte.id}@v${revisadaPorte.version} conversationId=${revisadaPorte.conversationId}`);
  console.log(`pastas=${pastasPorte.join(',')} (antes=${pastasIniciais.join(',')})`);
  console.log(`gravações do porte: ${porta.gravacoes.join(', ')}`);
  assert.deepEqual(salvoPorte, {saved: true, updatedAt: AGORA});
  assert.equal(revisadaPorte.id, criado.id);
  assert.equal(revisadaPorte.version, 2);
  assert.deepEqual(pastasPorte, pastasIniciais, 'nenhuma pasta nova em activities/');
  assert.equal(revisadaPorte.conversationId, ABS);

  const store153Reaberta = createActivityStore({runtime});
  const estado153 = store153Reaberta.stateGet({
    conversationId: ABS, id: criado.id, version: 1, hash: criado.hash,
  });
  const lista153 = store153Reaberta.list({conversationId: ABS});
  const lida153v2 = store153Reaberta.read({conversationId: ABS, id: criado.id, version: 2});
  const lida153v1 = store153Reaberta.read({conversationId: ABS, id: criado.id, version: 1});
  const retratoAposLeitura153 = retratoAtividades();
  console.log('\n=== 1.5.3 reaberta lê o que o porte gravou ===');
  console.log(`stateGet.state=${JSON.stringify(estado153.state)} updatedAt=${estado153.updatedAt}`);
  console.log(`list=${lista153.map((i) => `${i.id}@v${i.version}`).join(',')}`);
  console.log(`read v2.title=${lida153v2.spec.title} read v1.title=${lida153v1.spec.title}`);
  assert.deepEqual(estado153.state, ESTADO_NOVO);
  assert.equal(estado153.updatedAt, AGORA);
  assert.deepEqual(lista153.map((i) => `${i.id}@v${i.version}`), [`${criado.id}@v2`, `${criado.id}@v1`]);
  assert.equal(lida153v2.spec.title, SPEC_B.title);
  assert.equal(lida153v1.spec.title, SPEC_A.title);
  assert.equal(retratoAposLeitura153.size, retratoPorte.size);

  /* 3. Inverso: 1.5.3 grava a mesma operação; porte lê. */
  restaurarRetrato(inicial);
  const store153 = createActivityStore({runtime});
  await store153.stateSave({
    conversationId: ABS, id: criado.id, version: 1, hash: criado.hash, state: ESTADO_NOVO, updatedAt: AGORA,
  });
  const revisada153 = await store153.publish({
    conversationId: ABS, generation: 1, toolCallId: 'call-revisao', callRef: '',
    spec: SPEC_B, activityId: criado.id, createdAt: AGORA,
  });
  const retrato153 = retratoAtividades();
  console.log('\n=== 1.5.3 grava a mesma operação ===');
  console.log(`revisão=${revisada153.id}@v${revisada153.version} arquivos: ${mostrarArquivos(retrato153).join(' | ')}`);
  assert.equal(revisada153.version, 2);

  const portaLeitura = criarPorte();
  const escopoLeitura = await portaLeitura.cartao.capturarEscopoAtividade();
  const bytesAntesDeLer = hashRetrato(retratoAtividades());
  const listaPorte = await portaLeitura.cartao.metodos.activityList();
  const lidaPorte = await portaLeitura.cartao.metodos.activityRead({
    id: criado.id, version: 2, scopeRef: escopoLeitura.scopeRef,
  });
  const estadoPorte = await portaLeitura.cartao.metodos.activityStateGet({
    id: criado.id, version: 1, hash: criado.hash, scopeRef: escopoLeitura.scopeRef,
  });
  const bytesDepoisDeLer = hashRetrato(retratoAtividades());
  console.log('\n=== porte reaberto lê o que a 1.5.3 gravou ===');
  console.log(`list=${listaPorte.items.map((i) => `${i.id}@v${i.version}`).join(',')}`);
  console.log(`read v2.title=${lidaPorte.spec.title} stateGet.state=${JSON.stringify(estadoPorte.state)} updatedAt=${estadoPorte.updatedAt}`);
  console.log(`mapa de bytes de activities/ antes/depois de abrir/listar/ler/estado: ${bytesAntesDeLer} -> ${bytesDepoisDeLer}`);
  assert.deepEqual(listaPorte.items.map((i) => `${i.id}@v${i.version}`), [`${criado.id}@v2`, `${criado.id}@v1`]);
  assert.equal(lidaPorte.spec.title, SPEC_B.title);
  assert.deepEqual(estadoPorte.state, ESTADO_NOVO);
  assert.equal(estadoPorte.updatedAt, AGORA);
  assert.equal(bytesDepoisDeLer, bytesAntesDeLer, 'abrir/listar/ler/estado não grava em activities/');
  assert.deepEqual(portaLeitura.gravacoes, [], 'nenhuma gravação do porte na leitura');

  /* 4. Byte a byte: porte × 1.5.3 para a mesma operação. */
  console.log('\n=== comparação byte a byte (porte × 1.5.3) ===');
  const chavesPorte = [...retratoPorte.keys()].sort();
  const chaves153 = [...retrato153.keys()].sort();
  assert.deepEqual(chavesPorte, chaves153, 'mesmo conjunto de arquivos');
  for (const chave of chavesPorte) {
    const a = retratoPorte.get(chave);
    const b = retrato153.get(chave);
    assert.ok(a && b);
    const igual = a.equals(b);
    console.log(`${igual ? 'IGUAL' : 'DIFERE'} ${chave} (${a.length} bytes)`);
    assert.equal(igual, true, `bytes diferentes em ${chave}`);
  }

  /* 5. Mapa de bytes de activities/ antes/depois de abrir/listar/ler (inicial limpo). */
  restaurarRetrato(inicial);
  const antesAbrir = hashRetrato(retratoAtividades());
  const portaAbertura = criarPorte();
  const escopoAbertura = await portaAbertura.cartao.capturarEscopoAtividade();
  await portaAbertura.cartao.metodos.activityList();
  await portaAbertura.cartao.metodos.activityRead({id: criado.id, version: 1, scopeRef: escopoAbertura.scopeRef});
  await portaAbertura.cartao.metodos.activityStateGet({
    id: criado.id, version: 1, hash: criado.hash, scopeRef: escopoAbertura.scopeRef,
  });
  const depoisAbrir = hashRetrato(retratoAtividades());
  console.log('\n=== mapa de bytes de activities/ antes/depois de abrir/listar/ler (loja inicial) ===');
  console.log(`${antesAbrir} -> ${depoisAbrir}`);
  assert.equal(depoisAbrir, antesAbrir);
  assert.deepEqual(portaAbertura.gravacoes, []);

  console.log('\nOK: interoperabilidade e bytes conferem; pasta temporária apagada no fim.');
} catch (erro) {
  resultado = 1;
  console.error('\nFALHA NA PROVA:', erro);
} finally {
  fs.rmSync(raizTmp, {recursive: true, force: true});
  console.log(`pasta temporária removida: ${!fs.existsSync(raizTmp)} (${raizTmp})`);
}
process.exit(resultado);
