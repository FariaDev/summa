// @ts-check
/* L1011 — recaptura de atividades/peças no harness offline:
   - opção `atividades` do estado travado (scripts/estado-travado/nucleo.mjs):
     loja `activities/<sha256(portableId)[:24]>/{index.json,state.json,
     docs/<id>-v1.json}` igual nos dois lados, documento do protocolo
     `activity-docs/<id>-v1.html` só no porte, hash/determinismo, validação de
     forma/limites nomeando recebido/esperado e leitura pela loja real do
     shim (sem app);
   - telas `atividade-chat` e `peca` (scripts/par-telas/): registro, ops sem
     moveabs/espera ≤ 2000 ms, arquivos abaixo de 500 linhas e validadores
     aceitando despejo sintético realista e recusando ausências com
     recebido/esperado;
   - contrato da peça (roteiro de 2 passos sem aviso bloqueante e documento
     do roteiro) — o `piece-inspect`/`pecainspect` em si é coberto por
     tests/casca-piece-inspect-captura.test.mjs e a pintura real fica para a
     captura isolada da orquestradora (não roda aqui). */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, mkdtempSync, readdirSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosCartaoAtividades, normalizarSpecAtividade} from '../casca-real/cartao-atividades-shim.mjs';
import {CSS_ROTEIRO} from '../casca-real/peca-lib-gerada.mjs';
import {montarCorpoPeca, normalizarPeca, verificarRoteiro} from '../casca-real/peca-shim.mjs';
import {
  ATIVIDADE_CHAT_PAR, ATIVIDADE_PECA_PAR, FRACAO_ABRIR_CARTAO, FRACAO_ABRIR_CARTAO_PECA,
  OPCOES_ATIVIDADE_CHAT, OPCOES_PECA, PECA_PAR, validarAtividadeChat, validarPeca,
} from '../scripts/par-telas/atividade-apoio.mjs';
import {NOMES_TELAS, TELAS} from '../scripts/par-telas/index.mjs';
import {projetarActivitiesFiel, projetarActivitiesPorte} from '../scripts/estado-travado-projecao.mjs';
import {
  INSTANTE_CONGELADO_MS, UUID_SESSAO_SINTETICA, conferirEstadoTravado, montarEstadoTravado,
} from '../scripts/semente-estado-travado.mjs';

const RAIZ_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const REL_SESSAO = `conversations/opencode-${UUID_SESSAO_SINTETICA}.json`;
const PORTABLE_ID = `rel:${REL_SESSAO}`;
const PASTA_ATIVIDADE = createHash('sha256').update(PORTABLE_ID).digest('hex').slice(0, 24);
const CASOS = [
  {estado: 'mesa-limpa', opcoes: OPCOES_ATIVIDADE_CHAT, entrada: ATIVIDADE_CHAT_PAR, tela: 'atividade-chat'},
  {estado: 'caderno-vazio', opcoes: OPCOES_PECA, entrada: ATIVIDADE_PECA_PAR, tela: 'peca'},
];

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'l1011-atividade-peca-'));
  try {
    return usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

async function comBaseAsync(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'l1011-atividade-peca-'));
  try {
    return await usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

function sha256Hex(texto) {
  return createHash('sha256').update(texto).digest('hex');
}

function json(caminho) {
  return JSON.parse(readFileSync(caminho, 'utf8'));
}

function sessaoDoLado(raiz, lado) {
  return json(path.join(raiz, lado === 'fiel' ? 'desk.json' : 'estado.json')).session;
}

function esperarRecusa(fn, padrao = null) {
  assert.throws(fn, (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    if (padrao) assert.match(erro.message, padrao);
    return true;
  });
}

test('seed atividades: loja real igual nos dois lados, mesmo hash e documento só no porte', () => {
  for (const {estado, opcoes, entrada} of CASOS) {
    for (const tema of ['claro', 'escuro']) {
      comBase((base) => {
        const raizFiel = path.join(base, 'fiel');
        const raizPorte = path.join(base, 'porte');
        const fiel = montarEstadoTravado(estado, {
          ...opcoes, lado: 'fiel', raiz: raizFiel, tema, instanteMs: INSTANTE_CONGELADO_MS,
        });
        const porte = montarEstadoTravado(estado, {
          ...opcoes, lado: 'porte', raiz: raizPorte, tema, instanteMs: INSTANTE_CONGELADO_MS,
        });
        assert.match(fiel.hash, /^[0-9a-f]{64}$/, `${estado}/${tema}: hash fiel`);
        assert.equal(fiel.hash, porte.hash, `${estado}/${tema}: hash fiel × porte`);
        for (const [lado, montado] of [['fiel', fiel], ['porte', porte]]) {
          const conferido = conferirEstadoTravado({nome: estado, lado, raiz: montado.raiz, hashDeclarado: montado.hash});
          assert.equal(conferido.ok, true, `${estado}/${tema}/${lado}: confere (${conferido.divergencias.join('; ')})`);
          assert.equal(conferido.hash, fiel.hash);
        }
        assert.match(entrada.id, /^act-[a-z0-9][a-z0-9-]{2,63}$/, 'id de atividade no formato real');
        assert.match(entrada.toolCallId, /^previa:prv-[a-z0-9]{8,24}$/, 'toolCallId recuperável previa:prv-… válido');
        const clean = normalizarSpecAtividade(entrada.spec, 'pt-BR');
        const hashEspec = `sha256:${sha256Hex(JSON.stringify(clean))}`;
        assert.equal(hashEspec.length, 7 + 64);
        for (const [lado, raiz] of [['fiel', raizFiel], ['porte', raizPorte]]) {
          const dirAtiv = path.join(raiz, 'activities');
          assert.ok(existsSync(dirAtiv), `${estado}/${tema}/${lado}: activities/ criado`);
          assert.deepEqual(readdirSync(dirAtiv), [PASTA_ATIVIDADE], `${estado}/${tema}/${lado}: pasta sha256(portableId)[:24]`);
          const pasta = path.join(dirAtiv, PASTA_ATIVIDADE);
          assert.deepEqual(readdirSync(pasta).sort(), ['docs', 'index.json', 'state.json']);
          assert.deepEqual(readdirSync(path.join(pasta, 'docs')), [`${entrada.id}-v1.json`]);
          const sessao = sessaoDoLado(raiz, lado);
          assert.equal(sessao, path.join(raiz, ...REL_SESSAO.split('/')), `${estado}/${tema}/${lado}: session no estado`);
          const indice = json(path.join(pasta, 'index.json'));
          assert.equal(indice.schema, 1);
          assert.equal(indice.conversationId, sessao);
          assert.equal(indice.portableId, PORTABLE_ID);
          assert.equal(indice.items.length, 1);
          const item = indice.items[0];
          assert.equal(item.id, entrada.id);
          assert.equal(item.version, 1);
          assert.equal(item.hash, hashEspec);
          assert.equal(item.conversationId, sessao);
          assert.equal(item.generation, 0);
          assert.equal(item.toolCallId, entrada.toolCallId);
          assert.equal(item.callRef, '');
          assert.equal(item.kind, 'activity');
          assert.equal(item.title, clean.title);
          assert.equal(item.objective, clean.objective);
          assert.equal(item.createdAt, INSTANTE_CONGELADO_MS + 1000, `${estado}/${tema}/${lado}: createdAt congelado`);
          assert.equal(item.bytes, Buffer.byteLength(JSON.stringify(clean), 'utf8'));
          assert.equal(item.katex, false);
          assert.equal('view' in item, false, 'atividade comum sem view');
          assert.equal('spec' in item, false, 'spec mora em docs/, não no índice');
          if (entrada.pieceCallId) assert.equal(item.pieceCallId, entrada.pieceCallId, 'peça preserva pieceCallId');
          else assert.equal('pieceCallId' in item, false, 'atividade comum não ganha pieceCallId');
          const doc = json(path.join(pasta, 'docs', `${entrada.id}-v1.json`));
          assert.deepEqual(doc, {schema: 1, hash: hashEspec, spec: clean});
          assert.deepEqual(json(path.join(pasta, 'state.json')), {schema: 1, items: {}});
          for (const texto of [JSON.stringify(indice), JSON.stringify(doc)]) {
            assert.equal(/\/Users\/|\/Volumes\/|FariaDev/i.exec(texto), null, 'sem dados reais');
          }
        }
        assert.deepEqual(fiel.estado.activities, porte.estado.activities, 'projeção de atividades igual nos dois lados');
        const projecaoFiel = projetarActivitiesFiel(raizFiel);
        const projecaoPorte = projetarActivitiesPorte(raizPorte);
        assert.deepEqual(projecaoFiel, projecaoPorte);
        assert.equal(projecaoFiel.items.length, 1);
        assert.equal(projecaoFiel.items[0].hash, hashEspec);
        assert.deepEqual(projecaoFiel.items[0].spec, clean);
        assert.equal(projecaoFiel.items[0].pieceCallId, entrada.pieceCallId);
        assert.equal('conversationId' in projecaoFiel.items[0], false, 'projeção não guarda caminho absoluto');
        const docFiel = path.join(raizFiel, 'activity-docs');
        const docPorte = path.join(raizPorte, 'activity-docs');
        assert.equal(existsSync(docFiel), false, 'fiel não escreve activity-docs (monta em memória)');
        const arquivoHtml = path.join(docPorte, `${entrada.id}-v1.html`);
        assert.ok(existsSync(arquivoHtml), 'porte recebe activity-docs/<id>-v1.html');
        const html = readFileSync(arquivoHtml, 'utf8');
        const temaDoc = tema === 'escuro' ? 'dark' : 'light';
        assert.ok(html.startsWith('<!doctype html>'));
        assert.ok(html.includes(`<title>${clean.title}</title>`), 'título do documento');
        assert.ok(html.includes('__MESA_ACTIVITY__'), 'documento traz o metadado __MESA_ACTIVITY__');
        assert.ok(html.includes(`"id":"${entrada.id}"`), 'documento traz o id da atividade');
        assert.ok(html.includes(hashEspec), 'documento traz o hash do spec');
        assert.ok(html.includes(`data-theme="${temaDoc}"`), `tema ${temaDoc} no documento`);
        assert.ok(html.includes(clean.html || 'qr-sheet-grid'), 'conteúdo do spec (html ou roteiro) no documento');
        assert.ok(html.includes('mesa-activity-root'));
        if (entrada.pieceCallId) assert.ok(html.includes('Busca linear') && html.includes('.qr-code'), 'documento da peça tem título/CSS do roteiro');
        else assert.ok(html.includes('Atividade sintética do par'));
        assert.equal(/\/Users\/|\/Volumes\/|FariaDev/i.exec(html), null, 'documento sem dado real');
        /* Determinismo entre duas bases: mesmo hash, mesmos bytes do HTML. */
        const outraRaiz = path.join(base, 'outra');
        const outra = montarEstadoTravado(estado, {
          ...opcoes, lado: 'porte', raiz: outraRaiz, tema, instanteMs: INSTANTE_CONGELADO_MS,
        });
        assert.equal(outra.hash, porte.hash, `${estado}/${tema}: hash determinístico`);
        assert.equal(readFileSync(path.join(outraRaiz, 'activity-docs', `${entrada.id}-v1.html`), 'utf8'), html,
          `${estado}/${tema}: documento determinístico`);
      });
    }
  }
});

test('seed sem a opção atividades não cria activities/ e não muda o hash dos presets', () => {
  for (const {estado, opcoes} of CASOS) {
    comBase((base) => {
      const semOpcao = {...opcoes};
      delete semOpcao.atividades;
      for (const lado of ['fiel', 'porte']) {
        const raizA = path.join(base, `${estado}-${lado}-a`);
        const raizB = path.join(base, `${estado}-${lado}-b`);
        const a = montarEstadoTravado(estado, {...semOpcao, lado, raiz: raizA, tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS});
        const b = montarEstadoTravado(estado, {...semOpcao, atividades: undefined, lado, raiz: raizB, tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS});
        assert.equal(a.hash, b.hash, `${estado}/${lado}: hash sem atividades estável`);
        assert.equal(existsSync(path.join(raizA, 'activities')), false, `${estado}/${lado}: sem activities/`);
        assert.equal(a.estado.activities, null, `${estado}/${lado}: projeção sem atividades`);
        const com = montarEstadoTravado(estado, {...opcoes, lado, raiz: path.join(base, `${estado}-${lado}-c`), tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS});
        assert.notEqual(com.hash, a.hash, `${estado}/${lado}: opção atividades entra na projeção/hash`);
      }
    });
  }
});

test('validação da opção atividades: forma e limites nomeiam recebido e esperado', () => {
  const baseOpcoes = {...OPCOES_PECA};
  const specOk = ATIVIDADE_PECA_PAR.spec;
  const entradaOk = {id: 'act-teste01', toolCallId: 'previa:prv-teste01', spec: specOk};
  function montarCom(atividades, extra = {}) {
    comBase((base) => {
      montarEstadoTravado('caderno-vazio', {
        ...baseOpcoes, atividades, lado: 'porte', raiz: path.join(base, 'porte'), tema: 'claro',
        instanteMs: INSTANTE_CONGELADO_MS, ...extra,
      });
    });
  }
  for (const [atividades, padrao] of [
    [[], /array não vazio/],
    [null, /array não vazio/],
    [{}, /array não vazio/],
    [Array.from({length: 201}, (_, i) => ({
      id: `act-teste${String(i).padStart(3, '0')}`,
      toolCallId: `previa:prv-teste${String(i).padStart(3, '0')}`,
      spec: specOk,
    })), /teto.*200|até 200/],
  ]) {
    esperarRecusa(() => montarCom(atividades), padrao);
  }
  const casosEntrada = [
    [null, /objeto de atividade/],
    [[], /objeto de atividade/],
    [{...entradaOk, id: 'ruim'}, /act-\[a-z0-9-\]/],
    [{...entradaOk, id: 'act-A'}, /act-\[a-z0-9-\]/],
    [{...entradaOk, id: 'act-'}, /act-\[a-z0-9-\]/],
    [{...entradaOk, toolCallId: ''}, /toolCallId/],
    [{...entradaOk, toolCallId: '   '}, /toolCallId/],
    [{...entradaOk, toolCallId: 'x'.repeat(161)}, /toolCallId/],
    [{...entradaOk, pieceCallId: ''}, /pieceCallId/],
    [{...entradaOk, pieceCallId: 'x'.repeat(161)}, /pieceCallId/],
    [{...entradaOk, createdAt: Number.NaN}, /createdAt/],
    [{...entradaOk, createdAt: 0}, /createdAt/],
    [{...entradaOk, createdAt: 'hoje'}, /createdAt/],
    [{...entradaOk, spec: null}, /spec/],
    [{...entradaOk, spec: {}}, /spec/],
    [{...entradaOk, spec: {title: 'X', objective: 'Y', alternativeMarkdown: 'Z', html: '', css: '', js: ''}}, /spec/],
    [{...entradaOk, spec: {title: 'X', objective: 'Y', alternativeMarkdown: 'Z', html: 'x'.repeat(51201), css: '', js: ''}}, /spec/],
    [{...entradaOk, spec: {title: 'X', objective: 'Y', alternativeMarkdown: 'Z', html: 'a'.repeat(40000), css: '', js: 'b'.repeat(30000)}}, /spec/],
  ];
  for (const [entrada, padrao] of casosEntrada) {
    esperarRecusa(() => montarCom([entrada]), padrao);
  }
  esperarRecusa(() => montarCom([entradaOk, {...entradaOk, toolCallId: 'previa:prv-outro01'}]), /id.*duplicado|id único/);
  esperarRecusa(() => montarCom([entradaOk, {...entradaOk, id: 'act-teste02'}]), /toolCallId.*duplicado|toolCallId único/);
  esperarRecusa(() => {
    comBase((base) => {
      montarEstadoTravado('caderno-vazio', {
        ...baseOpcoes, tutorSessoes: false, atividades: [entradaOk], lado: 'porte',
        raiz: path.join(base, 'porte'), tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS,
      });
    });
  }, /sem sessão/);
});

test('loja real do shim lê a semente: activityScope/List/Read/StateGet com hash canônico', async () => {
  function invokeDeLeitura(raiz) {
    return async (comando, args = {}) => {
      if (comando === 'casca_atividade_loja_listar_pastas') {
        const dir = path.join(raiz, 'activities');
        return existsSync(dir) ? readdirSync(dir, {withFileTypes: true}).filter((e) => e.isDirectory()).map((e) => e.name) : [];
      }
      if (comando === 'casca_atividade_loja_ler_index') {
        const arquivo = path.join(raiz, 'activities', args.pasta, 'index.json');
        return existsSync(arquivo) ? readFileSync(arquivo, 'utf8') : null;
      }
      if (comando === 'casca_atividade_loja_ler_state') {
        const arquivo = path.join(raiz, 'activities', args.pasta, 'state.json');
        return existsSync(arquivo) ? readFileSync(arquivo, 'utf8') : null;
      }
      if (comando === 'casca_atividade_loja_ler_doc') {
        const arquivo = path.join(raiz, 'activities', args.pasta, 'docs', `${args.id}-v${args.versao}.json`);
        return existsSync(arquivo) ? readFileSync(arquivo, 'utf8') : null;
      }
      if (comando === 'casca_atividade_doc_gravar') return null;
      return null;
    };
  }
  for (const {estado, opcoes, entrada} of CASOS) {
    await comBaseAsync(async (base) => {
      const raiz = path.join(base, 'porte');
      const montado = montarEstadoTravado(estado, {
        ...opcoes, lado: 'porte', raiz, tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS,
      });
      const sessao = sessaoDoLado(raiz, 'porte');
      assert.equal(montado.raiz, raiz);
      const cartao = criarMetodosCartaoAtividades({
        invoke: invokeDeLeitura(raiz),
        nucleos,
        ajudantes,
        sessaoAtual: () => ({sessionId: sessao, conversationId: sessao}),
        cursoAtual: () => ({id: 'curso-b1'}),
        temaAtual: () => 'light',
        idiomaAtividade: () => 'pt-BR',
        diretorioCasca: () => raiz,
        montarCorpoPeca: (peca) => montarCorpoPeca(peca, 'pt-BR'),
        cssRoteiroPeca: () => CSS_ROTEIRO,
        agora: () => INSTANTE_CONGELADO_MS,
      });
      const escopo = await cartao.metodos.activityScope();
      assert.equal(escopo.conversationId, sessao);
      const lista = await cartao.metodos.activityList();
      assert.equal(lista.items.length, 1);
      assert.equal(lista.items[0].id, entrada.id);
      assert.equal(lista.items[0].title, normalizarSpecAtividade(entrada.spec, 'pt-BR').title);
      assert.equal(lista.items[0].pieceCallId, entrada.pieceCallId);
      const lido = await cartao.metodos.activityRead({id: entrada.id, version: 1, scopeRef: escopo.scopeRef});
      assert.deepEqual(lido.spec, normalizarSpecAtividade(entrada.spec, 'pt-BR'));
      assert.equal(lido.item.hash, lista.items[0].hash);
      const estadoItem = await cartao.metodos.activityStateGet({
        id: entrada.id, version: 1, hash: lido.item.hash, scopeRef: escopo.scopeRef,
      });
      assert.equal(estadoItem.state, null);
      assert.equal(estadoItem.updatedAt, 0);
    });
  }
});

/* ---- validadores das telas ---- */
const RAIZ_MSGS = 'body>main:nth-of-type(1)>aside:nth-of-type(1)>section:nth-of-type(1)>div:nth-of-type(3)';

function linhaMsgs(mostrar = true) {
  return mostrar ? [{caminho: RAIZ_MSGS, tag: 'div', texto: '', attrs: {id: 'messages'}, rect: [710, 84, 390, 403], estilo: {}}] : [];
}
function linhaDetalhe(caminho, tag, texto, attrs = {}, rect = [722, 104, 366, 24]) {
  return {caminho: `${RAIZ_MSGS}>${caminho}`, tag, texto, attrs, rect, estilo: {}};
}
function dumpAtividade({titulo = true, alternativa = true, iframe = true, botao = true, erro = false, raiz = true} = {}) {
  const linhas = linhaMsgs(raiz);
  const card = 'div:nth-of-type(1)>div:nth-of-type(1)';
  if (titulo) {
    linhas.push(linhaDetalhe(`${card}>h3:nth-of-type(1)`, 'h3', 'Atividade: Atividade sintética do par', {}, [722, 94, 1, 1]));
  }
  if (alternativa) {
    linhas.push(linhaDetalhe(`${card}>div:nth-of-type(1)>p:nth-of-type(1)`, 'p', 'Descrição sintética da atividade.'));
  }
  if (iframe) {
    linhas.push(linhaDetalhe(`${card}>div:nth-of-type(2)>div:nth-of-type(1)>iframe:nth-of-type(1)`, 'iframe', '',
      {title: titulo ? 'Atividade: Atividade sintética do par' : ''}, [722, 104, 366, 120]));
  }
  if (botao) {
    const caminhoBotao = `${card}>div:nth-of-type(3)>button:nth-of-type(1)`;
    linhas.push(linhaDetalhe(caminhoBotao, 'button', '', {title: 'Levar ao tutor'}, [722, 228, 120, 28]));
    linhas.push(linhaDetalhe(`${caminhoBotao}>span:nth-of-type(1)`, 'span', 'Levar ao tutor', {}, [738, 234, 78, 16]));
  }
  if (erro) {
    linhas.push(linhaDetalhe(`${card}>div:nth-of-type(4)`, 'div', 'A atividade encontrou um erro.'));
  }
  return linhas;
}
function dumpPeca({titulo = true, alternativa = true, iframe = true, botao = 'abrir', erro = false, raiz = true} = {}) {
  const linhas = linhaMsgs(raiz);
  const card = 'div:nth-of-type(1)>div:nth-of-type(1)';
  if (titulo) {
    linhas.push(linhaDetalhe(`${card}>h3:nth-of-type(1)`, 'h3', 'Atividade: Busca linear', {}, [722, 94, 1, 1]));
  }
  if (alternativa) {
    linhas.push(linhaDetalhe(`${card}>div:nth-of-type(1)>p:nth-of-type(1)`, 'p', 'Busca linear passo a passo'));
  }
  if (iframe) {
    linhas.push(linhaDetalhe(`${card}>div:nth-of-type(2)>div:nth-of-type(1)>iframe:nth-of-type(1)`, 'iframe', '',
      {title: titulo ? 'Atividade: Busca linear' : ''}, [24, 56, 1052, 616]));
  }
  if (botao === 'abrir') {
    const caminho = `${card}>div:nth-of-type(3)>button:nth-of-type(1)`;
    linhas.push(linhaDetalhe(caminho, 'button', '', {title: 'Abrir no quadro'}, [722, 228, 140, 28]));
    linhas.push(linhaDetalhe(`${caminho}>span:nth-of-type(1)`, 'span', 'Abrir no quadro', {}, [738, 234, 104, 16]));
  } else if (botao === 'levar') {
    const caminho = `${card}>div:nth-of-type(3)>button:nth-of-type(1)`;
    linhas.push(linhaDetalhe(caminho, 'button', '', {title: 'Levar ao tutor'}, [722, 228, 120, 28]));
    linhas.push(linhaDetalhe(`${caminho}>span:nth-of-type(1)`, 'span', 'Levar ao tutor', {}, [738, 234, 78, 16]));
  }
  if (erro) {
    linhas.push(linhaDetalhe(`${card}>div:nth-of-type(4)`, 'div', 'A atividade encontrou um erro.'));
  }
  return linhas;
}

test('validadores aceitam despejo sintético realista e recusam ausências com recebido/esperado', () => {
  assert.doesNotThrow(() => validarAtividadeChat(dumpAtividade(), {lado: 'fiel', todas: dumpAtividade()}));
  assert.doesNotThrow(() => validarAtividadeChat(dumpAtividade(), {lado: 'porte', todas: dumpAtividade()}));
  assert.doesNotThrow(() => validarPeca(dumpPeca(), {lado: 'fiel', todas: dumpPeca()}));
  assert.doesNotThrow(() => validarPeca(dumpPeca(), {lado: 'porte', todas: dumpPeca()}));

  for (const dump of [
    [],
    dumpAtividade({titulo: false}),
    dumpAtividade({alternativa: false}),
    dumpAtividade({iframe: false}),
    dumpAtividade({botao: false}),
    dumpAtividade({erro: true}),
    dumpAtividade({raiz: false}),
  ]) {
    esperarRecusa(() => validarAtividadeChat(dump, {lado: 'fiel'}));
  }
  for (const dump of [
    [],
    dumpPeca({titulo: false}),
    dumpPeca({alternativa: false}),
    dumpPeca({iframe: false}),
    dumpPeca({botao: false}),
    dumpPeca({botao: 'levar'}),
    dumpPeca({erro: true}),
    dumpPeca({raiz: false}),
  ]) {
    esperarRecusa(() => validarPeca(dump, {lado: 'fiel'}));
  }
});

test('telas atividade-chat e peca: registro, opções, teto de linhas e ops sem moveabs/espera ≤ 2000 ms', () => {
  assert.ok(NOMES_TELAS.includes('atividade-chat'));
  assert.ok(NOMES_TELAS.includes('peca'));
  assert.deepEqual([...NOMES_TELAS].sort(), [...NOMES_TELAS], 'NOMES_TELAS em ordem alfabética');
  const esperado = {atividadeChat: TELAS['atividade-chat'], peca: TELAS.peca};
  assert.equal(esperado.atividadeChat.id, 'atividade-chat');
  assert.equal(esperado.atividadeChat.estado, 'mesa-limpa');
  assert.equal(esperado.peca.id, 'peca');
  assert.equal(esperado.peca.estado, 'caderno-vazio');
  assert.equal(esperado.atividadeChat.escopo.descricao, '#messages');
  assert.equal(esperado.peca.escopo.descricao, '#messages');
  assert.deepEqual(OPCOES_ATIVIDADE_CHAT.atividades, [ATIVIDADE_CHAT_PAR]);
  assert.deepEqual(OPCOES_PECA.atividades, [ATIVIDADE_PECA_PAR]);
  for (const tela of Object.values(esperado)) {
    const ops = tela.porte.ops;
    assert.ok(Array.isArray(ops));
    for (let i = 0; i < ops.length; i += 1) {
      assert.notEqual(ops[i], 'moveabs', `${tela.id}: runner move o ponteiro no fim`);
      if (ops[i] !== 'wait') continue;
      const ms = Number(ops[i + 1]);
      assert.ok(Number.isFinite(ms) && ms > 0 && ms <= 2000, `${tela.id}: espera ${ops[i + 1]} ms deve ser ≤ 2000 ms`);
    }
    assert.throws(() => tela.validar([], {lado: 'fiel'}), (erro) => {
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      return true;
    });
  }
  assert.ok(Number(FRACAO_ABRIR_CARTAO.x) > 0 && Number(FRACAO_ABRIR_CARTAO.x) < 1);
  assert.ok(Number(FRACAO_ABRIR_CARTAO.y) > 0 && Number(FRACAO_ABRIR_CARTAO.y) < 1);
  assert.ok(Number(FRACAO_ABRIR_CARTAO_PECA.x) > 0 && Number(FRACAO_ABRIR_CARTAO_PECA.x) < 1);
  assert.ok(Number(FRACAO_ABRIR_CARTAO_PECA.y) > 0 && Number(FRACAO_ABRIR_CARTAO_PECA.y) < 1);
  assert.deepEqual(esperado.atividadeChat.porte.ops,
    ['activate', 'click', FRACAO_ABRIR_CARTAO.x, FRACAO_ABRIR_CARTAO.y, 'wait', '2000']);
  assert.deepEqual(esperado.peca.porte.ops,
    ['activate', 'click', FRACAO_ABRIR_CARTAO_PECA.x, FRACAO_ABRIR_CARTAO_PECA.y, 'wait', '2000']);
  const dirParTelas = path.join(RAIZ_TAURI, 'scripts', 'par-telas');
  for (const nome of ['atividade-apoio.mjs', 'atividade-chat.mjs', 'peca.mjs']) {
    const linhas = readFileSync(path.join(dirParTelas, nome), 'utf8').split('\n');
    if (linhas.at(-1) === '') linhas.pop();
    assert.ok(linhas.length < 500, `${nome} tem ${linhas.length} linhas; esperado menos de 500`);
  }
  /* Contrato da peça (o `piece-inspect`/sondas ficam nos testes existentes e
     na captura isolada): roteiro válido de 2 passos sem aviso bloqueante e
     documento do roteiro montado pelo mesmo caminho do shim. */
  const pecaNormalizada = normalizarPeca(PECA_PAR, 'pt-BR');
  assert.equal(verificarRoteiro(pecaNormalizada, {}, 'pt-BR'), 2, 'peça sintética com 2 passos e sem bloqueio');
  const clean = normalizarSpecAtividade(ATIVIDADE_PECA_PAR.spec, 'pt-BR');
  assert.equal(clean.title, 'Busca linear');
  assert.ok(clean.peca && clean.peca.kit === 'roteiro');
  assert.equal(ATIVIDADE_PECA_PAR.pieceCallId, ATIVIDADE_PECA_PAR.toolCallId, 'pieceCallId da peça igual ao toolCallId');
});
