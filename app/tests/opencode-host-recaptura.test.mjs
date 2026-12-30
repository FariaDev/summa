// @ts-check
/* Host OpenCode — estado travado sem semente B.7 (`opencode-host`) e as três
   telas da recaptura (`opencode-chip`, `opencode-provedores`,
   `opencode-popover`) no runner existente. Sem abrir app nem rede: o estado
   usa o serve fake dos dois lados (`testes-fakes/fake-opencode.mjs`).

   Comportamentos e citações 1.5.3:
   - estado de interface mora em `desk.json` (stateFile,
     desk/src/boot-host.mts:111); `modelRecents`/`modelLast` saneados em
     desk/desk-state-sanitize.cjs:114,120; plano vazio padrão em
     desk/src/study/study-plan.mjs:25,267-286;
   - seleção do modelo vem do descritor da conversa (`record.model`,
     desk/opencode-tutor-host.cjs:148; `controls.view()` em
     desk/src/agents/opencode-controls.cjs:144-150);
   - chip `#model-indicator` (desk/index.html:187);
   - popover `#model-pop` role=dialog, `#model-search` combobox e
     `#model-list` listbox (desk/index.html:204-207); opções role=option
     (desk/src/model-picker-rows.mjs:245), linha Automático id
     `model-opt-default` (:111-112), linhas `model-opt-<n>` (:130-132);
     grupo Recentes pelo motor (desk/src/model-picker-view.mjs:366;
     desk/src/model-picker.mjs:252);
   - lista de provedores em `#cfg-opencode-providers` (desk/index.html:604,634),
     role=list (desk/src/opencode-providers.mjs:403), curados openai/xai
     (desk/src/opencode-providers-state.mjs:19-21) e status off (:96), título
     "Entrar com uma conta" (desk/src/opencode-providers.mjs:393,397);
   - loja `study-stats.json` vazia/fresca (desk/src/study-data/statistics.cjs:97-110)
     e ciclo show do boot (:483-496). */
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import * as estadoTravado from '../scripts/semente-estado-travado.mjs';
import {ambienteDaTela} from '../scripts/capturar-par-tela.mjs';
import {NOMES_TELAS, TELAS} from '../scripts/par-telas/index.mjs';

const RAIZ_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const INSTANTE = estadoTravado.INSTANTE_CONGELADO_MS;
const UUID = estadoTravado.UUID_SESSAO_SINTETICA;
const MODELO = 'opencode/deepseek-v4.1-flash-free';
const NOME_MODELO = 'DeepSeek V4.1 Flash Free';
const TELAS_OPENCODE = ['opencode-chip', 'opencode-popover', 'opencode-provedores'];

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'opencode-host-recaptura-'));
  try {
    return usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

function linha(caminho, tag, texto, attrs = {}) {
  return {caminho, tag, texto, attrs, rect: [0, 0, 10, 10], estilo: {}};
}

function esperaErro(fn, padroes, rotulo) {
  assert.throws(fn, (erro) => {
    for (const padrao of padroes) assert.match(erro.message, padrao, `${rotulo}: ${erro.message}`);
    return true;
  }, rotulo);
}

test('estado opencode-host: hash igual nos dois lados, confere no disco e não carrega a semente B.7', () => {
  assert.ok(estadoTravado.NOMES_ESTADO_TRAVADO.includes('opencode-host'),
    `NOMES_ESTADO_TRAVADO sem opencode-host: ${JSON.stringify(estadoTravado.NOMES_ESTADO_TRAVADO)}`);
  for (const tema of ['claro', 'escuro']) {
    comBase((base) => {
      const fiel = estadoTravado.montarEstadoTravado('opencode-host', {lado: 'fiel', raiz: path.join(base, 'fiel'), tema, instanteMs: INSTANTE});
      const porte = estadoTravado.montarEstadoTravado('opencode-host', {lado: 'porte', raiz: path.join(base, 'porte'), tema, instanteMs: INSTANTE});
      assert.match(fiel.hash, /^[0-9a-f]{64}$/, 'hash sha256 hex');
      assert.equal(fiel.hash, porte.hash, 'mesmo hash lógico fiel x porte (sem campos voláteis)');
      assert.equal(estadoTravado.conferirEstadoTravado({nome: 'opencode-host', lado: 'fiel', raiz: fiel.raiz, hashDeclarado: fiel.hash}).ok, true, 'fiel confere no disco');
      assert.equal(estadoTravado.conferirEstadoTravado({nome: 'opencode-host', lado: 'porte', raiz: porte.raiz, hashDeclarado: porte.hash}).ok, true, 'porte confere no disco');
      for (const lado of [fiel, porte]) {
        const e = lado.estado;
        assert.deepEqual(e.studyPlan, {tasks: [], notes: '', exams: [], examDismissedOn: ''}, `${lado.lado}: plano vazio (sem B.7)`);
        assert.equal(e.review, null, `${lado.lado}: sem review.json (sem B.7)`);
        assert.equal(e.reviewSchedule, null, `${lado.lado}: sem review-schedule.json (sem B.7)`);
        assert.deepEqual(e.studyStats, {version: 1, activity: {}, prompts: [], usage: {},
          meta: {createdAt: Math.floor((INSTANTE - 6 * 24 * 60 * 60 * 1000) / 1000), resetAt: 0, frozen: true,
            timer: {running: true, idle: false, held: false, courseId: 'curso-b1',
              startedAt: INSTANTE - 120000, seconds: 120, lastSession: null}}},
        `${lado.lado}: study-stats.json vazio congelado, sem prompts/atividade B.7`);
        assert.deepEqual(e.pdfs, [], `${lado.lado}: sem PDF`);
        assert.deepEqual(e.study, {title: '', xopp: null}, `${lado.lado}: estudo vazio`);
        const conversa = e.conversations[0];
        assert.equal(e.conversations.length, 1, `${lado.lado}: uma conversa`);
        assert.equal(conversa.engine, 'opencode', `${lado.lado}: motor opencode`);
        assert.equal(conversa.model, MODELO, `${lado.lado}: seleção no descritor`);
      }
      const caminhoFiel = path.join(fiel.raiz, 'conversations', `opencode-${UUID}.json`);
      const caminhoPorte = path.join(porte.raiz, 'conversations', `opencode-${UUID}.json`);
      const descFiel = JSON.parse(readFileSync(caminhoFiel, 'utf8'));
      const descPorte = JSON.parse(readFileSync(caminhoPorte, 'utf8'));
      assert.equal(descFiel.model, MODELO, 'descritor fiel grava model');
      assert.equal(descPorte.model, MODELO, 'descritor porte grava model');
      const deskFiel = JSON.parse(readFileSync(path.join(fiel.raiz, 'desk.json'), 'utf8'));
      const estadoPorte = JSON.parse(readFileSync(path.join(porte.raiz, 'estado.json'), 'utf8'));
      for (const [rotulo, fonte] of [['fiel', deskFiel], ['porte', estadoPorte]]) {
        assert.deepEqual(fonte.modelRecents, {opencode: [['opencode', 'deepseek-v4.1-flash-free']]}, `${rotulo}: modelRecents pelo motor`);
        assert.deepEqual(fonte.modelLast, {provider: 'opencode', id: 'deepseek-v4.1-flash-free', effort: 'default'}, `${rotulo}: modelLast`);
      }
      assert.equal(existsSync(path.join(fiel.raiz, 'review.json')), false, 'fiel sem review.json');
      assert.equal(existsSync(path.join(porte.raiz, 'estudo', 'review.json')), false, 'porte sem review.json');
      assert.equal(existsSync(path.join(fiel.raiz, 'study-stats.json')), true, 'fiel semeia study-stats.json vazio congelado');
      assert.equal(existsSync(path.join(porte.raiz, 'estudo', 'study-stats.json')), true, 'porte semeia study-stats.json vazio congelado');
      assert.equal(deskFiel.studyPlan.tasks.length, 0, 'desk.json fiel sem tarefas B.7');
      assert.equal(estadoPorte.studyPlan.tasks.length, 0, 'estado.json porte sem tarefas B.7');
    });
  }
});

test('estado opencode-host: modelo alterado muda descritor, recentes e hash; modelo inválido nomeia recebido e esperado', () => {
  comBase((base) => {
    const padrao = estadoTravado.montarEstadoTravado('opencode-host', {lado: 'fiel', raiz: path.join(base, 'a'), instanteMs: INSTANTE});
    const fiel = estadoTravado.montarEstadoTravado('opencode-host', {lado: 'fiel', raiz: path.join(base, 'b'), instanteMs: INSTANTE, modelo: 'opencode/gpt-5.5'});
    const porte = estadoTravado.montarEstadoTravado('opencode-host', {lado: 'porte', raiz: path.join(base, 'c'), instanteMs: INSTANTE, modelo: 'opencode/gpt-5.5'});
    assert.equal(fiel.hash, porte.hash, 'modelo alternativo mantém hash fiel x porte');
    assert.notEqual(fiel.hash, padrao.hash, 'modelo alterado muda o hash (conversations[].model na projeção)');
    assert.equal(fiel.estado.conversations[0].model, 'opencode/gpt-5.5');
    const desk = JSON.parse(readFileSync(path.join(fiel.raiz, 'desk.json'), 'utf8'));
    assert.deepEqual(desk.modelRecents, {opencode: [['opencode', 'gpt-5.5']]}, 'recentes do modelo alternativo');
    assert.deepEqual(desk.modelLast, {provider: 'opencode', id: 'gpt-5.5', effort: 'default'}, 'modelLast do modelo alternativo');
  });
  comBase((base) => {
    esperaErro(() => estadoTravado.montarEstadoTravado('opencode-host', {lado: 'fiel', raiz: path.join(base, 'x'), instanteMs: INSTANTE, modelo: 'sem-provedor'}),
      [/modelo="sem-provedor"/, /recebido/, /esperado/], 'modelo sem provedor/id');
    esperaErro(() => estadoTravado.montarEstadoTravado('opencode-host', {lado: 'fiel', raiz: path.join(base, 'y'), instanteMs: INSTANTE, modelo: ''}),
      [/modelo=""/, /recebido/, /esperado/], 'modelo vazio');
  });
});

test('semente opencode-host: modelo e nome do estado batem com o catálogo default do serve fake', () => {
  const fake = readFileSync(path.join(RAIZ_TAURI, 'testes-fakes', 'fake-opencode.mjs'), 'utf8');
  const achado = /\{id:\s*'deepseek-v4\.1-flash-free',\s*providerID:\s*'opencode',\s*name:\s*'DeepSeek V4\.1 Flash Free'/.exec(fake);
  assert.ok(achado, 'modelo default do fake-opencode.mjs precisa ser o mesmo do estado travado');
  assert.equal(estadoTravado.MODELO_OPENCODE_HOST, MODELO);
  assert.equal(estadoTravado.NOME_MODELO_OPENCODE_HOST, NOME_MODELO);
});

test('definições: opencode-chip, opencode-provedores e opencode-popover usam opencode-host, escopo por id e recusam despejo vazio', () => {
  for (const nome of TELAS_OPENCODE) {
    assert.ok(NOMES_TELAS.includes(nome), `${nome} registrada em par-telas/index.mjs`);
    const definicao = TELAS[nome];
    assert.equal(definicao.id, nome, `${nome}: id`);
    assert.equal(definicao.estado, 'opencode-host', `${nome}: estado travado`);
    assert.deepEqual(typeof definicao.opcoesEstado === 'function' ? definicao.opcoesEstado({tema: 'claro'}) : definicao.opcoesEstado, {}, `${nome}: sem opções extras`);
    assert.equal(typeof definicao.escopo?.descricao, 'string', `${nome}: escopo`);
    assert.equal(typeof definicao.fiel, 'function', `${nome}: fluxo fiel`);
    assert.ok(Array.isArray(definicao.porte?.ops), `${nome}: porte.ops`);
    esperaErro(() => definicao.validar([], {lado: 'fiel'}), [/recebido/, /esperado/], `${nome}: vazio`);
    esperaErro(() => definicao.validar([], {lado: 'porte'}), [/recebido/, /esperado/], `${nome}: vazio porte`);
  }
  assert.equal(TELAS['opencode-chip'].escopo.descricao, '#model-indicator');
  assert.equal(TELAS['opencode-popover'].escopo.descricao, '#model-pop');
  assert.equal(TELAS['opencode-provedores'].escopo.descricao, '#cfg-opencode-providers');
  assert.deepEqual({fiel: ambienteDaTela(TELAS['opencode-popover'], 'fiel'), porte: ambienteDaTela(TELAS['opencode-popover'], 'porte')},
    {fiel: {FAKE_OPENCODE_MANY_MODELS: '80'}, porte: {FAKE_OPENCODE_MANY_MODELS: '80'}}, 'popover usa o catálogo grande do fake nos dois lados');
  assert.deepEqual(ambienteDaTela(TELAS['opencode-chip'], 'fiel'), {}, 'chip sem env extra');
  assert.deepEqual(ambienteDaTela(TELAS['opencode-provedores'], 'porte'), {}, 'provedores sem env extra');
  const copia = ambienteDaTela(TELAS['opencode-popover'], 'fiel');
  copia.FAKE_OPENCODE_MANY_MODELS = 'outro';
  assert.equal(TELAS['opencode-popover'].ambienteFiel.FAKE_OPENCODE_MANY_MODELS, '80', 'ambienteDaTela devolve cópia');
  const linhas = [
    linha('body', 'body', ''),
    linha('body>main:nth-of-type(1)>button:nth-of-type(4)', 'button', '', {id: 'model-indicator'}),
    linha('body>main:nth-of-type(1)>div:nth-of-type(8)', 'div', '', {id: 'model-pop'}),
    linha('body>dialog:nth-of-type(1)>form:nth-of-type(1)>section:nth-of-type(6)>div:nth-of-type(3)', 'div', '', {id: 'cfg-opencode-providers'}),
  ];
  assert.equal(TELAS['opencode-chip'].escopo.achar(linhas), 'body>main:nth-of-type(1)>button:nth-of-type(4)');
  assert.equal(TELAS['opencode-popover'].escopo.achar(linhas), 'body>main:nth-of-type(1)>div:nth-of-type(8)');
  assert.equal(TELAS['opencode-provedores'].escopo.achar(linhas), 'body>dialog:nth-of-type(1)>form:nth-of-type(1)>section:nth-of-type(6)>div:nth-of-type(3)');
});

test('validador opencode-chip: exige o modelo no texto e no aria-label e recusa estado de erro', () => {
  const validar = TELAS['opencode-chip'].validar;
  const bom = [
    linha('body>button:nth-of-type(4)', 'button', '', {id: 'model-indicator', 'aria-label': `Tutor ligado: ${NOME_MODELO} · Automático. Trocar modelo e esforço.`}),
    linha('body>button:nth-of-type(4)>span:nth-of-type(2)', 'span', NOME_MODELO),
    linha('body>button:nth-of-type(4)>span:nth-of-type(2)>span:nth-of-type(2)', 'span', 'Automático'),
  ];
  assert.doesNotThrow(() => validar(bom, {lado: 'fiel'}), 'despejo bom passa');
  esperaErro(() => validar([bom[1], bom[2]], {lado: 'fiel'}), [/recebido.*#model-indicator|recebido.*model-indicator/, /esperado/], 'sem o botão #model-indicator');
  const semModelo = [bom[0], linha('body>button:nth-of-type(4)>span:nth-of-type(2)', 'span', 'Tutor sem resposta')];
  esperaErro(() => validar(semModelo, {lado: 'fiel'}), [/recebido/, /esperado/, /DeepSeek V4\.1 Flash Free/], 'sem o nome do modelo');
  const rotuloRuim = linha('body>button:nth-of-type(4)', 'button', '', {id: 'model-indicator', 'aria-label': 'Tutor desligado. Modelo e esforço.'});
  esperaErro(() => validar([rotuloRuim, bom[1], bom[2]], {lado: 'porte'}), [/recebido/, /esperado/, /aria-label/], 'aria-label sem o modelo');
});

test('validador opencode-popover: exige dialog, busca vazia, listbox, opções role=option e o catálogo fake grande com Recentes', () => {
  const validar = TELAS['opencode-popover'].validar;
  const baseOpcao = 'body>div:nth-of-type(8)>div:nth-of-type(1)>div:nth-of-type(1)>div';
  const bom = [
    linha('body>div:nth-of-type(8)', 'div', '', {id: 'model-pop', role: 'dialog', 'aria-label': 'Modelo e esforço'}),
    linha('body>div:nth-of-type(8)>div:nth-of-type(1)', 'div', ''),
    linha('body>div:nth-of-type(8)>div:nth-of-type(1)>div:nth-of-type(1)>input', 'input', '', {id: 'model-search', role: 'combobox', 'aria-label': 'Modelo', value: ''}),
    linha(`${baseOpcao}>`, 'div', '', {id: 'model-list', role: 'listbox', 'aria-label': 'Modelo'}),
    linha(`${baseOpcao}>div:nth-of-type(1)`, 'div', 'Automático (o OpenCode escolhe)', {id: 'model-opt-default', role: 'option'}),
    linha(`${baseOpcao}>div:nth-of-type(2)`, 'div', '', {id: 'model-opt-0', role: 'option', title: `${NOME_MODELO}\n1 mi · raciocínio`}),
    linha(`${baseOpcao}>div:nth-of-type(2)>span`, 'span', NOME_MODELO),
    linha(`${baseOpcao}>div:nth-of-type(2)>span:nth-of-type(2)`, 'span', 'Recentes'),
    linha(`${baseOpcao}>div:nth-of-type(3)>span`, 'span', 'Big Pickle'),
    linha(`${baseOpcao}>div:nth-of-type(4)>span`, 'span', 'GPT 5.5'),
    linha(`${baseOpcao}>div:nth-of-type(5)>span`, 'span', 'Modelo caseiro'),
  ];
  for (let i = 1; i < 60; i++) {
    bom.push(linha(`${baseOpcao}>div:nth-of-type(${i + 2})`, 'div', '', {id: `model-opt-${i}`, role: 'option', title: `Modelo ${i}`}));
  }
  assert.ok(bom.filter((l) => l.attrs?.role === 'option').length >= 60, 'despejo bom tem ao menos 60 opções');
  assert.doesNotThrow(() => validar(bom, {lado: 'fiel'}), 'despejo bom passa');
  const semRaiz = bom.filter((l) => l.attrs?.id !== 'model-pop');
  esperaErro(() => validar(semRaiz, {lado: 'fiel'}), [/recebido/, /esperado/, /model-pop/], 'sem #model-pop');
  const buscaPreenchida = bom.map((l) => (l.attrs?.id === 'model-search' ? {...l, attrs: {...l.attrs, value: 'gpt'}} : l));
  esperaErro(() => validar(buscaPreenchida, {lado: 'fiel'}), [/recebido.*gpt|recebido/, /esperado.*vazi|esperado/], 'busca não vazia');
  const semOpcoes = bom.filter((l) => l.attrs?.role !== 'option');
  esperaErro(() => validar(semOpcoes, {lado: 'porte'}), [/recebido/, /esperado/, /role=option/], 'sem opções role=option');
  const semRecentes = bom.filter((l) => l.texto !== 'Recentes');
  esperaErro(() => validar(semRecentes, {lado: 'fiel'}), [/recebido/, /esperado/, /Recentes/], 'sem grupo Recentes');
  const semGpt = bom.filter((l) => l.texto !== 'GPT 5.5' && !String(l.attrs?.title || '').includes('GPT 5.5'));
  esperaErro(() => validar(semGpt, {lado: 'fiel'}), [/recebido/, /esperado/, /GPT 5\.5/], 'catálogo fake incompleto');
  const semGrande = bom.filter((l) => l.texto !== 'Modelo caseiro');
  esperaErro(() => validar(semGrande, {lado: 'fiel'}), [/recebido/, /esperado/, /Modelo caseiro/], 'sem o catálogo grande do fake (MANY_MODELS)');
  const soCinco = [...bom.slice(0, 11), bom[11], bom[12], bom[13]];
  assert.equal(soCinco.filter((l) => l.attrs?.role === 'option').length, 5, 'recorte com as 5 opções do fake default');
  esperaErro(() => validar(soCinco, {lado: 'fiel'}), [/recebido 5 opção|recebido 5/, /esperado ao menos 60/, /role=option/, /FAKE_OPENCODE_MANY_MODELS/], 'só o catálogo default sem o env do catálogo grande');
});

test('validador opencode-provedores: exige painel, role=list, curados openai/xai e status Não conectado do serve fake', () => {
  const validar = TELAS['opencode-provedores'].validar;
  const raiz = 'body>dialog:nth-of-type(1)>form>section>div:nth-of-type(3)>div';
  const bom = [
    linha('body>dialog:nth-of-type(1)>form>section>div:nth-of-type(3)', 'div', '', {id: 'cfg-opencode-providers'}),
    linha(`${raiz}>div:nth-of-type(1)`, 'div', ''),
    linha(`${raiz}>div:nth-of-type(1)>span`, 'span', 'Entrar com uma conta'),
    linha(`${raiz}>div:nth-of-type(1)>button`, 'button', 'Verificar de novo'),
    linha(`${raiz}>p`, 'p', 'As contas ficam no OpenCode, nunca na Summa.'),
    linha(`${raiz}>div:nth-of-type(2)`, 'div', '', {role: 'list'}),
    linha(`${raiz}>div:nth-of-type(2)>div:nth-of-type(1)`, 'div', ''),
    linha(`${raiz}>div:nth-of-type(2)>div:nth-of-type(1)>div>span:nth-of-type(1)`, 'span', 'ChatGPT'),
    linha(`${raiz}>div:nth-of-type(2)>div:nth-of-type(1)>div>span:nth-of-type(2)`, 'span', 'OpenAI'),
    linha(`${raiz}>div:nth-of-type(2)>div:nth-of-type(1)>div>span:nth-of-type(3)>span:nth-of-type(1)`, 'span', 'Não conectado'),
    linha(`${raiz}>div:nth-of-type(2)>div:nth-of-type(1)>button`, 'button', 'Entrar'),
    linha(`${raiz}>div:nth-of-type(2)>div:nth-of-type(2)`, 'div', ''),
    linha(`${raiz}>div:nth-of-type(2)>div:nth-of-type(2)>div>span:nth-of-type(1)`, 'span', 'Grok'),
    linha(`${raiz}>div:nth-of-type(2)>div:nth-of-type(2)>div>span:nth-of-type(2)`, 'span', 'xAI'),
    linha(`${raiz}>div:nth-of-type(2)>div:nth-of-type(2)>div>span:nth-of-type(3)>span:nth-of-type(1)`, 'span', 'Não conectado'),
    linha(`${raiz}>div:nth-of-type(2)>div:nth-of-type(2)>button`, 'button', 'Entrar'),
    linha(`${raiz}>details>summary`, 'summary', 'Outro serviço (navegador ou chave de API)'),
  ];
  assert.doesNotThrow(() => validar(bom, {lado: 'fiel'}), 'despejo bom passa');
  const semRaiz = bom.filter((l) => l.attrs?.id !== 'cfg-opencode-providers');
  esperaErro(() => validar(semRaiz, {lado: 'fiel'}), [/recebido/, /esperado/, /cfg-opencode-providers/], 'sem #cfg-opencode-providers');
  const semLista = bom.filter((l) => l.attrs?.role !== 'list');
  esperaErro(() => validar(semLista, {lado: 'porte'}), [/recebido/, /esperado/, /role=list/], 'sem role=list');
  const semXai = bom.filter((l) => l.texto !== 'Grok' && l.texto !== 'xAI');
  esperaErro(() => validar(semXai, {lado: 'fiel'}), [/recebido/, /esperado/, /Grok/, /xAI/], 'sem o curado xAI');
  const conectado = bom.filter((l) => l.texto !== 'Não conectado').concat([linha(`${raiz}>div:nth-of-type(2)>div:nth-of-type(1)>div>span:nth-of-type(3)>span:nth-of-type(2)`, 'span', 'Conectado')]);
  esperaErro(() => validar(conectado, {lado: 'fiel'}), [/recebido/, /esperado/, /Não conectado/], 'estado conectado não é o do serve fake default');
});
