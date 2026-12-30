// @ts-check
/* Telas e semente da recaptura Sidechat/passividade sem semente B.7
   (sidechat-lateral = B.11 f5, sidechat-chip = B.11 f8, rodada-travada =
   B.11 f10): os dois layouts montam o mesmo hash com tema e instante
   congelados; o estado não tem Plano · agora, Caderno 1 nem Simulado ... B.7;
   os validadores aceitam o despejo esperado e recusam ausências/marcadores
   nomeando recebido/esperado. Não abre o app nem roda captura. */
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {existsSync, mkdtempSync, readFileSync, rmSync, statSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  INSTANTE_CONGELADO_MS, UUID_SESSAO_SINTETICA, conferirEstadoTravado, hashEstadoAtual, montarEstadoTravado,
} from '../scripts/semente-estado-travado.mjs';
import {TELAS} from '../scripts/par-telas/index.mjs';

const require = createRequire(import.meta.url);
const estatisticasFiel = require('../casca-real/src/study-data/statistics.cjs');

const TELAS_SIDECHAT = ['rodada-travada', 'sidechat-chip', 'sidechat-lateral'];
const ID_LATERAL = 'sc-00000000-0000-4000-8000-000000000002';
const UUID_LATERAL = '00000000-0000-4000-8000-000000000002';
const PERGUNTA = 'o que é limite?';
const RESPOSTA = 'Resposta sintética do chat lateral.';
const MARCADORES_B7 = [/·\s*agora/, /Caderno\s+1/, /Simulado sintético B\.7/, /B\.7/];

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'sidechat-recaptura-'));
  try {
    return usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

function lerJson(caminho) {
  return JSON.parse(readFileSync(caminho, 'utf8'));
}

function opcoesDaTela(nome) {
  const def = TELAS[nome];
  assert.ok(def, `${nome}: tela ausente em scripts/par-telas/index.mjs; esperado definicao registrada`);
  const opcoes = typeof def.opcoesEstado === 'function' ? def.opcoesEstado({tema: 'claro'}) : def.opcoesEstado;
  assert.ok(opcoes && typeof opcoes === 'object', `${nome}: opcoesEstado=${JSON.stringify(opcoes)}; esperado objeto/funcao de opcoes`);
  return {def, opcoes};
}

function montarPar(base, nome, tema = 'claro') {
  const {def, opcoes} = opcoesDaTela(nome);
  const fiel = montarEstadoTravado(def.estado, {
    ...opcoes, lado: 'fiel', raiz: path.join(base, 'fiel'), tema, instanteMs: INSTANTE_CONGELADO_MS,
  });
  const porte = montarEstadoTravado(def.estado, {
    ...opcoes, lado: 'porte', raiz: path.join(base, 'porte'), tema, instanteMs: INSTANTE_CONGELADO_MS,
  });
  return {def, opcoes, fiel, porte};
}

function conferirPar(nome, fiel, porte) {
  assert.match(fiel.hash, /^[0-9a-f]{64}$/, `${nome}: hash fiel`);
  assert.equal(fiel.hash, porte.hash, `${nome}: hash fiel x porte`);
  for (const [lado, montado] of [['fiel', fiel], ['porte', porte]]) {
    const conferencia = conferirEstadoTravado({nome: 'mesa-limpa', lado, raiz: montado.raiz, hashDeclarado: fiel.hash});
    assert.equal(conferencia.ok, true, `${nome} (${lado}): confere (${conferencia.divergencias.join('; ')})`);
  }
}

test('definicoes: sidechat-lateral, sidechat-chip e rodada-travada existem com estado, escopo, fluxo, porte e validadores', () => {
  for (const nome of TELAS_SIDECHAT) {
    const def = TELAS[nome];
    assert.ok(def, `${nome}: tela ausente em scripts/par-telas/index.mjs; esperado definicao registrada`);
    assert.equal(def.id, nome, `${nome}: id`);
    assert.equal(def.estado, 'mesa-limpa', `${nome}: estado sem semente B.7`);
    const escopoEsperado = nome === 'rodada-travada' ? '#exam-round' : '#sidechat';
    assert.equal(def.escopo?.descricao, escopoEsperado, `${nome}: escopo`);
    assert.equal(typeof def.fiel, 'function', `${nome}: fluxo fiel`);
    assert.ok(Array.isArray(def.porte?.ops), `${nome}: porte.ops`);
    assert.ok(!def.porte.ops.includes('moveabs'), `${nome}: o runner move o ponteiro no fim`);
    assert.equal(typeof def.validar, 'function', `${nome}: validar`);
    assert.throws(() => def.validar([], {lado: 'fiel'}), (erro) => {
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      return true;
    }, `${nome}: validar recusa despejo vazio nomeando recebido/esperado`);
  }
});

test('semente sem B.7: as tres telas dao o mesmo hash nos dois lados e tema, sem Plano · agora, Caderno 1 nem Simulado B.7', () => {
  for (const nome of TELAS_SIDECHAT) {
    for (const tema of ['claro', 'escuro']) {
      comBase((base) => {
        const {fiel, porte} = montarPar(base, nome, tema);
        conferirPar(nome, fiel, porte);
        for (const [lado, montado, arquivoEstado] of [
          ['fiel', fiel, path.join(fiel.raiz, 'desk.json')],
          ['porte', porte, path.join(porte.raiz, 'estado.json')],
        ]) {
          const estado = montado.estado;
          assert.ok(Array.isArray(estado.studyPlan?.tasks), `${nome} (${lado}): studyPlan.tasks`);
          assert.deepEqual(estado.studyPlan.exams, [], `${nome} (${lado}): plano sem prova`);
          assert.equal(estado.studyPlan.tasks.some((tarefa) => !tarefa.done), false,
            `${nome} (${lado}): tarefa pendente daria Plano · agora; esperado plano sem pendencia`);
          assert.equal(estado.review, null, `${nome} (${lado}): review; esperado sem loja de revisao`);
          assert.equal(estado.reviewSchedule, null, `${nome} (${lado}): reviewSchedule; esperado sem agenda`);
          assert.equal(estado.study?.title, 'Lista de teste — limites', `${nome} (${lado}): study.title`);
          const bruto = lerJson(arquivoEstado);
          assert.equal(bruto.theme, tema === 'escuro' ? 'dark' : 'light', `${nome} (${lado}): tema`);
          assert.equal(bruto.study?.title, 'Lista de teste — limites', `${nome} (${lado}): study salvo`);
          assert.equal(bruto.chatWidth, 390, `${nome} (${lado}): chatWidth`);
          assert.equal(bruto.pdfSplit, 0.5, `${nome} (${lado}): pdfSplit`);
          assert.equal(bruto.passivityNotice, true, `${nome} (${lado}): passivityNotice`);
          assert.equal(bruto.sidechatAlwaysOnTop, nome === 'sidechat-chip', `${nome} (${lado}): sidechatAlwaysOnTop`);
          assert.equal(bruto.sidechatDetached, false, `${nome} (${lado}): sidechatDetached`);
          const limites = lado === 'fiel' ? bruto.bounds : lerJson(path.join(montado.raiz, 'janela-limites.json'));
          assert.deepEqual({largura: limites.width, altura: limites.height}, {largura: 1190, altura: 763}, `${nome} (${lado}): janela`);
          for (const revisao of ['review.json', 'review-schedule.json',
            path.join('estudo', 'review.json'), path.join('estudo', 'review-schedule.json')]) {
            assert.equal(existsSync(path.join(montado.raiz, revisao)), false,
              `${nome} (${lado}): recebido ${revisao}; esperado semente sem revisao (sem Caderno 1)`);
          }
        }
        const arquivos = [
          path.join(fiel.raiz, 'desk.json'), path.join(fiel.raiz, 'config.json'), path.join(fiel.raiz, 'estado.json'),
          path.join(porte.raiz, 'estado.json'), path.join(porte.raiz, 'config.json'),
          path.join(porte.raiz, 'janela-limites.json'),
        ].filter((caminho) => existsSync(caminho)).map((caminho) => readFileSync(caminho, 'utf8'));
        const texto = [JSON.stringify(fiel.estado), JSON.stringify(porte.estado), ...arquivos].join('\n');
        for (const marcador of MARCADORES_B7) {
          assert.equal(marcador.test(texto), false,
            `${nome}: recebido ${JSON.stringify(marcador.exec(texto)?.[0])}; esperado estado sem semente B.7`);
        }
      });
    }
  }
});

test('semente lateral: descritor, indice e conversa nativa do chat lateral nos dois layouts', () => {
  comBase((base) => {
    const {fiel, porte} = montarPar(base, 'sidechat-lateral');
    conferirPar('sidechat-lateral', fiel, porte);
    const nomeSessao = `opencode-${UUID_SESSAO_SINTETICA}.json`;
    for (const [lado, montado] of [['fiel', fiel], ['porte', porte]]) {
      const raiz = montado.raiz;
      const sessao = path.join(raiz, 'conversations', nomeSessao);
      const nativoCaminho = path.join(raiz, 'conversations', `opencode-${UUID_LATERAL}.json`);
      const descritorCaminho = path.join(raiz, 'sidechats', `${ID_LATERAL}.json`);
      const indiceCaminho = path.join(raiz, 'sidechats', 'index.json');
      for (const caminho of [descritorCaminho, indiceCaminho, nativoCaminho, sessao]) {
        assert.equal(existsSync(caminho), true, `${lado}: recebido ausente em ${path.relative(raiz, caminho)}; esperado arquivo da semente lateral`);
        assert.equal(statSync(caminho).isFile(), true, `${lado}: ${path.relative(raiz, caminho)} deve ser arquivo regular`);
      }
      const descritor = lerJson(descritorCaminho);
      assert.equal(descritor.schemaVersion, 1, `${lado}: schemaVersion`);
      assert.equal(descritor.id, ID_LATERAL, `${lado}: id`);
      assert.equal(descritor.engine, 'opencode', `${lado}: engine`);
      assert.equal(descritor.courseId, 'curso-b1', `${lado}: courseId`);
      assert.equal(descritor.mainSession, sessao, `${lado}: mainSession`);
      assert.equal(descritor.claude, nativoCaminho, `${lado}: claude (nativePath no disco)`);
      assert.equal(descritor.draft, '', `${lado}: draft`);
      assert.deepEqual(descritor.messages, [
        {role: 'user', content: [{type: 'text', text: PERGUNTA}]},
        {role: 'assistant', content: [{type: 'text', text: RESPOSTA}]},
      ], `${lado}: messages do descritor (= nativo; 1.5.3 sidechat-manager.cjs:606,253-255)`);
      assert.equal(descritor.delivery, null, `${lado}: delivery`);
      assert.equal(descritor.session, null, `${lado}: session`);
      assert.equal(descritor.context.mainSession, sessao, `${lado}: context.mainSession`);
      assert.deepEqual(descritor.context.refs, [], `${lado}: context.refs`);
      assert.equal(descritor.context.study.title, 'Lista de teste — limites', `${lado}: context.study`);
      assert.equal(descritor.context.key, descritor.contextDeliveredKey, `${lado}: contexto ja entregue`);
      assert.equal(descritor.createdAt, INSTANTE_CONGELADO_MS, `${lado}: createdAt congelado`);
      assert.equal(descritor.updatedAt, INSTANTE_CONGELADO_MS, `${lado}: updatedAt congelado`);
      assert.deepEqual(lerJson(indiceCaminho), {version: 1, mapping: {[sessao]: ID_LATERAL}}, `${lado}: indice`);
      const nativo = lerJson(nativoCaminho);
      assert.equal(nativo.schemaVersion, 1, `${lado}: nativo schemaVersion`);
      assert.equal(nativo.engine, 'opencode', `${lado}: nativo engine`);
      assert.equal(nativo.id, UUID_LATERAL, `${lado}: nativo id`);
      assert.equal(nativo.nativeSessionId, null, `${lado}: nativo nativeSessionId`);
      assert.equal(nativo.nativeEstablished, false, `${lado}: nativo nativeEstablished`);
      assert.equal(nativo.courseId, 'curso-b1', `${lado}: nativo courseId`);
      assert.equal(nativo.started, INSTANTE_CONGELADO_MS, `${lado}: nativo started`);
      assert.deepEqual(nativo.messages, [
        {role: 'user', content: [{type: 'text', text: PERGUNTA}]},
        {role: 'assistant', content: [{type: 'text', text: RESPOSTA}]},
      ], `${lado}: nativo messages`);
    }
    assert.equal(fiel.estado.sidechats?.descritores?.length, 1, 'fiel: projecao sidechats');
    assert.equal(fiel.estado.sidechats.descritores[0].id, ID_LATERAL, 'fiel: descriptor projetado');
    assert.deepEqual(fiel.estado.sidechats.indice, [ID_LATERAL], 'fiel: indice projetado');
    assert.deepEqual(fiel.estado.sidechats, porte.estado.sidechats, 'sidechats iguais nos dois lados');
    assert.equal(fiel.estado.conversations?.length, 2, 'conversas: principal + lateral nativa');
    assert.deepEqual(fiel.estado.conversations, porte.estado.conversations, 'conversas iguais nos dois lados');
  });
});

test('semente rodada: registro Tentando nos dois layouts, projecao examRounds igual e data coerente com o instante', () => {
  comBase((base) => {
    const {fiel, porte} = montarPar(base, 'rodada-travada');
    conferirPar('rodada-travada', fiel, porte);
    const nomeSessao = `opencode-${UUID_SESSAO_SINTETICA}.json`;
    const nomeArquivo = `${createHash('sha256').update(JSON.stringify(['curso-b1', nomeSessao])).digest('hex')}.json`;
    const caminhoFiel = path.join(fiel.raiz, 'exam-rounds', nomeArquivo);
    assert.equal(existsSync(caminhoFiel), true,
      `rodada (fiel): recebido ausente em exam-rounds/${nomeArquivo}; esperado arquivo por [curso, sessao]`);
    const registro = lerJson(caminhoFiel);
    assert.deepEqual(Object.keys(registro).sort(), ['exam', 'phase'], 'rodada (fiel): forma do registro');
    assert.equal(registro.phase, 'Tentando', 'rodada (fiel): fase travada');
    assert.equal(registro.exam.id, 'simulado-b11', 'rodada (fiel): exam.id');
    assert.equal(registro.exam.name, 'Simulado B.11', 'rodada (fiel): exam.name');
    const futuro = new Date(INSTANTE_CONGELADO_MS + 3 * 24 * 60 * 60 * 1000);
    const dataEsperada = `${futuro.getFullYear()}-${String(futuro.getMonth() + 1).padStart(2, '0')}-${String(futuro.getDate()).padStart(2, '0')}`;
    assert.equal(registro.exam.date, dataEsperada, 'rodada (fiel): exam.date coerente com o instante congelado');
    const mapaPorte = lerJson(path.join(porte.raiz, 'estudo', 'exam-rounds.json'));
    assert.deepEqual(mapaPorte, {'': registro}, 'rodada (porte): mapa legado conferindo o mesmo registro');
    assert.deepEqual(fiel.estado.examRounds, [registro], 'rodada: projecao examRounds fiel');
    assert.deepEqual(porte.estado.examRounds, [registro], 'rodada: projecao examRounds porte');
  });
});

test('semente estudo/sidechat: xopp sintetico igual nos dois lados, study nos tres lugares do fiel e flags nos dois layouts', () => {
  comBase((base) => {
    const opcoes = {
      semRevisao: true, cursoId: 'curso-b1', pastaCurso: 'curso-b1', kindCurso: 'course',
      estudo: {title: 'Lista de teste — limites', xopp: 'caderno-sintetico.xopp'},
      sidechat: {chatWidth: 390, pdfSplit: 0.5, passivityNotice: true, sidechatAlwaysOnTop: true, sidechatDetached: false},
    };
    const fiel = montarEstadoTravado('mesa-limpa', {...opcoes, lado: 'fiel', raiz: path.join(base, 'fiel'), tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS});
    const porte = montarEstadoTravado('mesa-limpa', {...opcoes, lado: 'porte', raiz: path.join(base, 'porte'), tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS});
    conferirPar('estudo/sidechat', fiel, porte);
    const xFiel = path.join(fiel.raiz, 'curso-b1', 'caderno-sintetico.xopp');
    const xPorte = path.join(porte.raiz, 'curso-b1', 'caderno-sintetico.xopp');
    for (const [lado, caminho] of [['fiel', xFiel], ['porte', xPorte]]) {
      assert.equal(existsSync(caminho), true, `${lado}: recebido ausente em ${caminho}; esperado xopp sintetico`);
      assert.equal(statSync(caminho).size > 0, true, `${lado}: xopp sintetico vazio`);
    }
    assert.equal(readFileSync(xFiel, 'utf8'), readFileSync(xPorte, 'utf8'), 'xopp sintetico identico nos dois lados');
    const desk = lerJson(path.join(fiel.raiz, 'desk.json'));
    assert.equal(desk.study.title, 'Lista de teste — limites', 'fiel: desk.study (topo)');
    assert.equal(desk.study.xopp, xFiel, 'fiel: desk.study.xopp (topo)');
    assert.equal(desk.courseStates['curso-b1'].study.title, 'Lista de teste — limites', 'fiel: courseStates study');
    assert.equal(desk.courseStates['curso-b1'].study.xopp, xFiel, 'fiel: courseStates study.xopp');
    const estado = lerJson(path.join(porte.raiz, 'estado.json'));
    assert.equal(estado.study.title, 'Lista de teste — limites', 'porte: estado.study');
    assert.equal(estado.study.xopp, xPorte, 'porte: estado.study.xopp');
    for (const [rotulo, bruto] of [['fiel', desk], ['porte', estado]]) {
      assert.equal(bruto.chatWidth, 390, `${rotulo}: chatWidth`);
      assert.equal(bruto.pdfSplit, 0.5, `${rotulo}: pdfSplit`);
      assert.equal(bruto.passivityNotice, true, `${rotulo}: passivityNotice`);
      assert.equal(bruto.sidechatAlwaysOnTop, true, `${rotulo}: sidechatAlwaysOnTop`);
      assert.equal(bruto.sidechatDetached, false, `${rotulo}: sidechatDetached`);
    }
    assert.equal(fiel.estado.study.xopp.nome, 'caderno-sintetico.xopp', 'estudo: nome projetado');
    assert.equal(fiel.estado.study.xopp.sha256, porte.estado.study.xopp.sha256, 'estudo: sha256 igual nos dois lados');
    assert.deepEqual(fiel.estado.arquivosXopp, porte.estado.arquivosXopp, 'estudo: arquivosXopp iguais');
    for (const revisao of [path.join(fiel.raiz, 'review.json'), path.join(porte.raiz, 'estudo', 'review.json')]) {
      assert.equal(existsSync(revisao), false, `estudo: recebido ${revisao}; esperado sem revisao (semRevisao)`);
    }
  });
});

test('semente sidechat/rodada: study-stats iniciado-congelado estabiliza a projecao depois do show e do batimento', () => {
  const timerEsperado = {running: true, idle: false, held: false, courseId: 'curso-b1',
    startedAt: INSTANTE_CONGELADO_MS, seconds: 0, lastSession: null};
  for (const nome of TELAS_SIDECHAT) {
    for (const tema of ['claro', 'escuro']) {
      comBase((base) => {
        const {opcoes, fiel, porte} = montarPar(base, nome, tema);
        assert.equal(opcoes.estudoStats, 'iniciado-congelado',
          `${nome}: opcoesEstado.estudoStats; esperado study-stats semeado com a sessao iniciada`);
        conferirPar(nome, fiel, porte);
        for (const [lado, montado, dirStats] of [
          ['fiel', fiel, fiel.raiz],
          ['porte', porte, path.join(porte.raiz, 'estudo')],
        ]) {
          const estado = montado.estado.studyStats;
          assert.ok(estado, `${nome} (${lado}): studyStats; esperado loja congelada semeada (o boot cria study-stats.json no show)`);
          assert.deepEqual(estado.meta.timer, timerEsperado, `${nome} (${lado}): cronometro ligado no instante congelado`);
          assert.equal(estado.meta.frozen, true, `${nome} (${lado}): seed com meta.frozen true`);
          /* Boot real: fiel statistics.cjs:483-499 (recordLifecycle show) e
             :345-395 (recordActivity, main.cjs:195,301); porte
             estudo-shim.mjs:1513-1523 (seguirCurso/registrarAtividadeStats). */
          estatisticasFiel.recordLifecycle(dirStats, {id: randomUUID(), at: INSTANTE_CONGELADO_MS, kind: 'show'});
          for (let i = 0; i < 2; i++) {
            estatisticasFiel.recordActivity(dirStats, {id: randomUUID(), at: INSTANTE_CONGELADO_MS, now: INSTANTE_CONGELADO_MS,
              courseId: 'curso-b1', running: true, visible: true});
          }
          const conferencia = conferirEstadoTravado({nome: 'mesa-limpa', lado, raiz: montado.raiz, hashDeclarado: fiel.hash});
          assert.equal(conferencia.ok, true, `${nome} (${lado}): confere depois do show+batimento (${conferencia.divergencias.join('; ')})`);
          assert.equal(conferencia.valoresDeBoot['studyStats.meta.frozen'], false, `${nome} (${lado}): show gravou meta.frozen false`);
          assert.equal(hashEstadoAtual({nome: 'mesa-limpa', lado, raiz: montado.raiz}), fiel.hash, `${nome} (${lado}): projecao igual a declarada`);
          const depois = lerJson(path.join(dirStats, 'study-stats.json'));
          assert.equal(depois.meta.timer.running, true, `${nome} (${lado}): batimento manteve a sessao ligada`);
          assert.equal(depois.meta.timer.seconds, 0, `${nome} (${lado}): batimento no mesmo instante nao conta segundo`);
        }
      });
    }
  }
});

function linhasSidechat() {
  return [
    {caminho: 'body', tag: 'body', texto: '', attrs: {}},
    {caminho: 'body>section:nth-of-type(2)', tag: 'section', texto: '', attrs: {id: 'sidechat', 'aria-label': 'Chat lateral'}},
    {caminho: 'body>section:nth-of-type(2)>div:nth-of-type(1)', tag: 'div', texto: '', attrs: {}},
    {caminho: 'body>section:nth-of-type(2)>div:nth-of-type(1)>h3:nth-of-type(1)>span:nth-of-type(1)', tag: 'span', texto: 'Chat lateral', attrs: {id: 'sidechat-title'}},
    {caminho: 'body>section:nth-of-type(2)>div:nth-of-type(1)>h3:nth-of-type(1)>span:nth-of-type(2)', tag: 'span', texto: 'OpenCode', attrs: {id: 'sidechat-engine'}},
    {caminho: 'body>section:nth-of-type(2)>div:nth-of-type(3)', tag: 'div', texto: '', attrs: {id: 'sidechat-messages'}},
    {caminho: 'body>section:nth-of-type(2)>div:nth-of-type(3)>article:nth-of-type(1)', tag: 'article', texto: '', attrs: {role: 'group'}},
    {caminho: 'body>section:nth-of-type(2)>div:nth-of-type(3)>article:nth-of-type(1)>div>p:nth-of-type(1)', tag: 'p', texto: PERGUNTA, attrs: {}},
    {caminho: 'body>section:nth-of-type(2)>div:nth-of-type(3)>article:nth-of-type(2)', tag: 'article', texto: '', attrs: {role: 'group'}},
    {caminho: 'body>section:nth-of-type(2)>div:nth-of-type(3)>article:nth-of-type(2)>div>p:nth-of-type(1)', tag: 'p', texto: RESPOSTA, attrs: {}},
    {caminho: 'body>section:nth-of-type(2)>div:nth-of-type(5)>textarea:nth-of-type(1)', tag: 'textarea', texto: '', attrs: {id: 'sidechat-prompt', placeholder: 'Pergunte no lateral…', 'aria-label': 'Mensagem no chat lateral'}},
    {caminho: 'body>section:nth-of-type(2)>div:nth-of-type(5)>div:nth-of-type(2)>button:nth-of-type(1)', tag: 'button', texto: 'Enviar', attrs: {id: 'sidechat-send', 'aria-label': 'Enviar mensagem'}},
    {caminho: 'body>section:nth-of-type(2)>div:nth-of-type(5)>div:nth-of-type(1)>div>span:nth-of-type(2)', tag: 'span', texto: 'Só aqui', attrs: {id: 'sidechat-scope-note'}},
    {caminho: 'body>section:nth-of-type(2)>div:nth-of-type(5)>div:nth-of-type(1)>div>button:nth-of-type(1)', tag: 'button', texto: 'Atualizar contexto', attrs: {id: 'sidechat-refresh', 'aria-label': 'Atualizar contexto'}},
  ];
}

function linhaTab() {
  return {caminho: 'body>header>div>nav>button:nth-of-type(3)', tag: 'button', texto: 'Caderno', attrs: {id: 'review-tab', 'aria-label': 'Abrir o Caderno de revisão'}};
}

test('validadores sidechat-lateral/sidechat-chip: aceitam o painel esperado e recusam ausencia, pino anexado ou marcador B.7', () => {
  const lateral = TELAS['sidechat-lateral'];
  const chip = TELAS['sidechat-chip'];
  assert.ok(lateral && chip, 'telas sidechat-lateral/sidechat-chip ausentes');
  const base = [...linhasSidechat(), linhaTab()];
  for (const [nome, def] of [['sidechat-lateral', lateral], ['sidechat-chip', chip]]) {
    def.validar(linhasSidechat(), {lado: 'fiel', todas: base});
    def.validar(linhasSidechat(), {lado: 'porte'});
    const semChip = linhasSidechat().filter((linha) => linha.attrs?.id !== 'sidechat-engine');
    assert.throws(() => def.validar(semChip, {lado: 'fiel'}), (erro) => {
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      assert.match(erro.message, /OpenCode/);
      return true;
    }, `${nome}: recusa ausencia do chip OpenCode`);
    const semResposta = linhasSidechat().filter((linha) => linha.texto !== RESPOSTA);
    assert.throws(() => def.validar(semResposta, {lado: 'porte'}), (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && erro.message.includes(RESPOSTA),
      `${nome}: recusa ausencia da resposta sintetica`);
    const semPergunta = linhasSidechat().filter((linha) => linha.texto !== PERGUNTA);
    assert.throws(() => def.validar(semPergunta, {lado: 'fiel'}), (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message),
      `${nome}: recusa ausencia da pergunta`);
    const comPino = [...linhasSidechat(), {caminho: 'body>section:nth-of-type(2)>div:nth-of-type(1)>h3>span:nth-of-type(3)', tag: 'span', texto: '', attrs: {id: 'sidechat-pin', role: 'img', 'aria-label': 'Sempre por cima ligado'}}];
    assert.throws(() => def.validar(comPino, {lado: 'fiel', todas: comPino}), (erro) => {
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      assert.match(erro.message, /pino|Sempre por cima/i);
      return true;
    }, `${nome}: recusa pino visivel no lateral anexado`);
    const comGatilho = [...base, {caminho: 'body>header>div>button', tag: 'button', texto: '· agora: Fazer o exercício 1.2 (f(3))', attrs: {}}];
    assert.throws(() => def.validar(linhasSidechat(), {lado: 'fiel', todas: comGatilho}), (erro) => {
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      assert.match(erro.message, /B\.7|agora/i);
      return true;
    }, `${nome}: recusa Plano · agora no despejo completo`);
    assert.throws(() => def.validar(linhasSidechat(), {lado: 'porte', todas: [...base, linhaTab(), {caminho: 'body>header>div>span', tag: 'span', texto: 'Simulado sintético B.7', attrs: {}}]}),
      (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /B\.7/.test(erro.message),
      `${nome}: recusa Simulado sintético B.7 no despejo completo`);
    assert.throws(() => def.validar(linhasSidechat(), {lado: 'fiel', todas: [...base.filter((linha) => linha.attrs?.id !== 'review-tab'), {caminho: 'body>header>div>span', tag: 'span', texto: '1', attrs: {id: 'review-count'}}]}),
      (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /Caderno/.test(erro.message),
      `${nome}: recusa selo Caderno 1 no despejo completo`);
  }
});

test('validador rodada-travada: aceita #exam-round travado e recusa ausencia, estado livre ou marcador B.7', () => {
  const def = TELAS['rodada-travada'];
  assert.ok(def, 'tela rodada-travada ausente');
  const escopo = [
    {caminho: 'body>div>section:nth-of-type(1)', tag: 'section', texto: '', attrs: {id: 'exam-round'}},
    {caminho: 'body>div>section:nth-of-type(1)>p:nth-of-type(1)', tag: 'p', texto: 'Sem dicas até você entregar', attrs: {}},
    {caminho: 'body>div>section:nth-of-type(1)>button:nth-of-type(1)', tag: 'button', texto: 'Gerar simulado', attrs: {}},
    {caminho: 'body>div>section:nth-of-type(1)>button:nth-of-type(2)', tag: 'button', texto: 'Sair da rodada', attrs: {}},
  ];
  const todas = [...escopo, {caminho: 'body>div>div:nth-of-type(2)>button:nth-of-type(1)>span:nth-of-type(2)', tag: 'span', texto: 'Sem dicas até você entregar', attrs: {id: 'context-summary'}}];
  def.validar(escopo, {lado: 'fiel', todas});
  def.validar(escopo, {lado: 'porte'});
  const semStatus = escopo.filter((linha) => linha.texto !== 'Sem dicas até você entregar');
  assert.throws(() => def.validar(semStatus, {lado: 'fiel', todas: semStatus}), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    assert.match(erro.message, /Sem dicas até você entregar/);
    return true;
  }, 'rodada-travada: recusa ausencia do status travado');
  const livre = escopo.map((linha) => (linha.texto === 'Sem dicas até você entregar' ? {...linha, texto: 'Rodada entregue'} : linha));
  assert.throws(() => def.validar(livre, {lado: 'porte', todas: livre}), (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message),
    'rodada-travada: recusa estado livre');
  const semSaida = escopo.filter((linha) => linha.texto !== 'Sair da rodada');
  assert.throws(() => def.validar(semSaida, {lado: 'fiel', todas: semSaida}), (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /Sair da rodada/.test(erro.message),
    'rodada-travada: recusa ausencia do botao Sair da rodada');
  const semContexto = escopo.slice();
  assert.throws(() => def.validar(semContexto, {lado: 'fiel', todas: semContexto}), (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /context-summary/.test(erro.message),
    'rodada-travada: recusa recusa ausente na linha do dock (context-summary)');
  const comExam = [...escopo, {caminho: 'body>div>div:nth-of-type(2)>button:nth-of-type(1)>span:nth-of-type(2)', tag: 'span', texto: 'Sem dicas até você entregar', attrs: {id: 'context-summary'}}, {caminho: 'body>header', tag: 'span', texto: 'Simulado sintético B.7', attrs: {}}];
  assert.throws(() => def.validar(escopo, {lado: 'porte', todas: comExam}), (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /B\.7/.test(erro.message),
    'rodada-travada: recusa Simulado sintético B.7 no despejo completo');
});
