// @ts-check
/* Estado travado, telas e validadores do Tutor real no runner existente
   (`capturar-par-tela.mjs` / `par-telas`): desligado, turno/streaming
   (histórico sintético da mesa e do lateral), sessão/histórico (duas sessões
   + lista aberta) e o `tutor-state` sem semente B.7. Nao abre o app nem roda
   captura: monta a semente nos dois layouts, valida os descritores/modelos e
   exercita validadores e ambiente com despejos sinteticos. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {existsSync, mkdtempSync, readdirSync, readFileSync, rmSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {FAKE_OPENCODE_PADRAO} from '../scripts/par-estrutural.mjs';
import {TELAS} from '../scripts/par-telas/index.mjs';
import {validarErroOpenCodeAusente} from '../scripts/par-telas/tutor-validar.mjs';
import {
  INSTANTE_CONGELADO_MS, UUID_SESSAO_SINTETICA, conferirEstadoTravado, hashEstadoAtual, montarEstadoTravado,
} from '../scripts/semente-estado-travado.mjs';

const require = createRequire(import.meta.url);
const estatisticasFiel = require('../casca-real/src/study-data/statistics.cjs');

const RAIZ_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const RESPOSTA_MARKDOWN = readFileSync(path.join(RAIZ_TAURI, 'tests', 'fixtures', 'resposta-markdown.md'), 'utf8').trim();
const PERGUNTA = 'o que é limite?';
const ESTUDO_TITULO = 'Lista de teste — limites';
const BOUNDS = {x: 40, y: 50, width: 1190, height: 763};
const PATH_SEM_OPENCODE = '/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin';
const ID_SESSAO_ANTERIOR = '00000000-0000-4000-8000-000000000003';
const ID_LATERAL = 'sc-00000000-0000-4000-8000-000000000002';
const UUID_LATERAL = '00000000-0000-4000-8000-000000000002';
const TELAS_NOVAS = ['tutor-desligado', 'tutor-desligado-foco', 'tutor-desligado-ligar', 'tutor-lado', 'tutor-mesa', 'tutor-sessao'];
const TELAS_TUTOR = [...TELAS_NOVAS, 'tutor-state'];
const ESCOPOS_ESPERADOS = Object.freeze({
  'tutor-desligado': '#chat', 'tutor-desligado-foco': '#chat', 'tutor-desligado-ligar': '#chat',
  'tutor-lado': '#sidechat', 'tutor-mesa': '#chat',
  'tutor-sessao': '#chat', 'tutor-state': '#tutor-state',
});
const MARCADORES_B7 = [/·\s*agora/, /Caderno\s+1/, /Simulado sintético B\.7/, /Plano sintético/,
  /Fazer o exercício 1\.2|Revisar limites e continuidade/, /B\.7/];

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'tutor-real-recaptura-'));
  try {
    return usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

function lerJson(caminho) {
  return JSON.parse(readFileSync(caminho, 'utf8'));
}

function opcoesDaTela(nome, contexto = {tema: 'claro'}) {
  const def = TELAS[nome];
  assert.ok(def, `${nome}: tela ausente em scripts/par-telas/index.mjs; esperado definicao registrada`);
  const opcoes = typeof def.opcoesEstado === 'function' ? def.opcoesEstado(contexto) : def.opcoesEstado;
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

test('definicoes: tutor-desligado, tutor-desligado-foco, tutor-desligado-ligar, tutor-lado, tutor-mesa, tutor-sessao e tutor-state existem com estado sem B.7, escopo, fluxo e validadores', () => {
  for (const nome of TELAS_TUTOR) {
    const def = TELAS[nome];
    assert.ok(def, `${nome}: tela ausente em scripts/par-telas/index.mjs; esperado definicao registrada`);
    assert.equal(def.id, nome, `${nome}: id`);
    assert.equal(def.estado, 'mesa-limpa', `${nome}: estado sem semente B.7`);
    assert.equal(def.escopo?.descricao, ESCOPOS_ESPERADOS[nome], `${nome}: escopo`);
    assert.equal(typeof def.fiel, 'function', `${nome}: fluxo fiel`);
    assert.ok(Array.isArray(def.porte?.ops), `${nome}: porte.ops deve ser array`);
    assert.ok(!def.porte.ops.includes('moveabs'), `${nome}: o runner move o ponteiro no fim`);
    assert.equal(typeof def.validar, 'function', `${nome}: validar`);
    assert.throws(() => def.validar([], {lado: 'fiel'}), (erro) => {
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      return true;
    }, `${nome}: validar recusa despejo vazio nomeando recebido/esperado`);
  }
  for (const nome of ['tutor-lado', 'tutor-sessao', 'tutor-desligado-foco', 'tutor-desligado-ligar']) {
    assert.ok(TELAS[nome].porte.ops.includes('click'), `${nome}: o porte clica a tela como a fiel`);
  }
  for (const nome of ['tutor-desligado', 'tutor-desligado-foco', 'tutor-desligado-ligar']) {
    assert.equal(TELAS[nome].ambienteFiel?.LEARNING_DESK_OPENCODE, '',
      `${nome}: fiel sem LEARNING_DESK_OPENCODE`);
    assert.equal(TELAS[nome].ambienteFiel?.LEARNING_DESK_OPENCODE_SHELL, '',
      `${nome}: fiel sem shell de login do opencode`);
    assert.equal(TELAS[nome].ambienteFiel?.PATH, PATH_SEM_OPENCODE,
      `${nome}: fiel com PATH sem opencode`);
    assert.equal(TELAS[nome].ambientePorte?.SUMMA_NATIVO_TUTOR_FAKE, '0',
      `${nome}: porte desliga SUMMA_NATIVO_TUTOR_FAKE (Rust exige "1" para ligar)`);
    assert.equal(TELAS[nome].ambientePorte?.LEARNING_DESK_OPENCODE, '',
      `${nome}: porte sem LEARNING_DESK_OPENCODE`);
    assert.equal(TELAS[nome].opcoesEstado, TELAS['tutor-desligado'].opcoesEstado,
      `${nome}: mesma semente do tutor-desligado`);
  }
  for (const nome of ['tutor-desligado-foco', 'tutor-desligado-ligar']) {
    assert.equal(TELAS[nome].validar, validarErroOpenCodeAusente, `${nome}: validador de erro do OpenCode ausente`);
    assert.ok(TELAS[nome].porte.ops.includes('activate'), `${nome}: ativa a janela antes do clique`);
    assert.ok(TELAS[nome].porte.ops.some((op, i) => op === 'click' && typeof TELAS[nome].porte.ops[i + 1] === 'string'
      && /^0\.\d+$/.test(TELAS[nome].porte.ops[i + 1]) && typeof TELAS[nome].porte.ops[i + 2] === 'string'
      && /^0\.\d+$/.test(TELAS[nome].porte.ops[i + 2])), `${nome}: clique em frações da janela`);
  }
});

test('semente sem B.7: as telas do Tutor real dão o mesmo hash nos dois lados, tema/instante/janela coerentes e nenhum marcador B.7', () => {
  for (const nome of TELAS_TUTOR) {
    for (const tema of ['claro', 'escuro']) {
      comBase((base) => {
        const {fiel, porte} = montarPar(base, nome, tema);
        conferirPar(nome, fiel, porte);
        const tituloEstudo = nome.startsWith('tutor-desligado') ? '' : ESTUDO_TITULO;
        for (const [lado, montado, arquivoEstado] of [
          ['fiel', fiel, path.join(fiel.raiz, 'desk.json')],
          ['porte', porte, path.join(porte.raiz, 'estado.json')],
        ]) {
          const estado = montado.estado;
          assert.equal(estado.review, null, `${nome} (${lado}): review; esperado null (semRevisao)`);
          assert.equal(estado.reviewSchedule, null, `${nome} (${lado}): reviewSchedule; esperado null (semRevisao)`);
          assert.equal(estado.study?.title, tituloEstudo, `${nome} (${lado}): study.title`);
          const bruto = lerJson(arquivoEstado);
          assert.equal(bruto.theme, tema === 'escuro' ? 'dark' : 'light', `${nome} (${lado}): tema`);
          assert.equal(bruto.study?.title, tituloEstudo, `${nome} (${lado}): study salvo`);
          assert.equal(bruto.chatWidth, 390, `${nome} (${lado}): chatWidth`);
          assert.equal(bruto.pdfSplit, 0.5, `${nome} (${lado}): pdfSplit`);
          assert.equal(bruto.passivityNotice, true, `${nome} (${lado}): passivityNotice`);
          const limites = lado === 'fiel' ? bruto.bounds : lerJson(path.join(montado.raiz, 'janela-limites.json'));
          assert.deepEqual({x: limites.x, y: limites.y, width: limites.width, height: limites.height}, BOUNDS, `${nome} (${lado}): janela 1190×763`);
          for (const revisao of ['review.json', 'review-schedule.json',
            path.join('estudo', 'review.json'), path.join('estudo', 'review-schedule.json')]) {
            assert.equal(existsSync(path.join(montado.raiz, revisao)), false,
              `${nome} (${lado}): recebido ${revisao}; esperado semente sem revisão (semRevisao)`);
          }
          const caminhoNotas = lado === 'fiel' ? path.join(montado.raiz, 'pdf-notes.json') : path.join(montado.raiz, 'estudo', 'pdf-notes.json');
          assert.deepEqual(lerJson(caminhoNotas), {}, `${nome} (${lado}): pdf-notes.json vazio`);
        }
        const arquivos = [
          path.join(fiel.raiz, 'desk.json'), path.join(fiel.raiz, 'config.json'),
          path.join(porte.raiz, 'estado.json'), path.join(porte.raiz, 'config.json'),
        ].map((caminho) => readFileSync(caminho, 'utf8'));
        const texto = [JSON.stringify(fiel.estado), JSON.stringify(porte.estado), ...arquivos].join('\n');
        for (const marcador of MARCADORES_B7) {
          assert.equal(marcador.test(texto), false,
            `${nome} (${tema}): recebido ${JSON.stringify(marcador.exec(texto)?.[0])}; esperado estado sem semente B.7`);
        }
      });
    }
  }
});

test('semente do Tutor com study-stats congelado: show e batimento dos dois lados não mudam a projeção travada', () => {
  const timerEsperado = {running: true, idle: false, held: false, courseId: 'curso-b1',
    startedAt: INSTANTE_CONGELADO_MS, seconds: 0, lastSession: null};
  for (const nome of TELAS_TUTOR) {
    for (const tema of ['claro', 'escuro']) {
      comBase((base) => {
        const {fiel, porte} = montarPar(base, nome, tema);
        conferirPar(nome, fiel, porte);
        for (const [lado, montado, dirStats] of [
          ['fiel', fiel, fiel.raiz],
          ['porte', porte, path.join(porte.raiz, 'estudo')],
        ]) {
          const estado = montado.estado.studyStats;
          assert.ok(estado, `${nome} (${lado}): studyStats; esperado loja congelada semeada (o boot cria study-stats.json no show)`);
          assert.deepEqual(estado.activity, {}, `${nome} (${lado}): stats sem atividade`);
          assert.deepEqual(estado.prompts, [], `${nome} (${lado}): stats sem prompts`);
          assert.deepEqual(estado.usage, {}, `${nome} (${lado}): stats sem uso`);
          assert.deepEqual(estado.meta.timer, timerEsperado, `${nome} (${lado}): cronômetro ligado no instante congelado`);
          assert.equal(estado.meta.createdAt, 0, `${nome} (${lado}): createdAt do freshStore`);
          const bruto = lerJson(path.join(dirStats, 'study-stats.json'));
          assert.equal(bruto.meta.frozen, true, `${nome} (${lado}): seed com meta.frozen true`);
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
          assert.equal(hashEstadoAtual({nome: 'mesa-limpa', lado, raiz: montado.raiz}), fiel.hash, `${nome} (${lado}): projeção igual à declarada`);
          const depois = lerJson(path.join(dirStats, 'study-stats.json'));
          assert.equal(depois.meta.timer.running, true, `${nome} (${lado}): batimento manteve a sessão ligada`);
          assert.equal(depois.meta.timer.seconds, 0, `${nome} (${lado}): batimento no mesmo instante não conta segundo`);
        }
      });
    }
  }
});

test('turno/streaming: descritor da mesa tem o turno sintético com markdown/KaTeX e fake-seed nos dois lados', () => {
  comBase((base) => {
    const {fiel, porte} = montarPar(base, 'tutor-mesa');
    conferirPar('tutor-mesa', fiel, porte);
    const nomeConversa = `opencode-${UUID_SESSAO_SINTETICA}.json`;
    const descritores = [];
    for (const [lado, montado] of [['fiel', fiel], ['porte', porte]]) {
      const caminho = path.join(montado.raiz, 'conversations', nomeConversa);
      assert.equal(existsSync(caminho), true, `${lado}: recebido ausente em ${path.relative(montado.raiz, caminho)}; esperado descritor da sessão principal`);
      const descritor = lerJson(caminho);
      descritores.push(descritor);
      assert.equal(descritor.schemaVersion, 1, `${lado}: schemaVersion`);
      assert.equal(descritor.engine, 'opencode', `${lado}: engine`);
      assert.equal(descritor.id, UUID_SESSAO_SINTETICA, `${lado}: id`);
      assert.match(String(descritor.nativeSessionId ?? ''), /^ses[A-Za-z0-9_-]{1,80}$/, `${lado}: nativeSessionId ses_…`);
      assert.equal(descritor.nativeEstablished, true, `${lado}: nativeEstablished`);
      assert.equal(descritor.courseId, 'curso-b1', `${lado}: courseId`);
      assert.equal(descritor.started, INSTANTE_CONGELADO_MS, `${lado}: started congelado`);
      assert.equal(descritor.preview, '', `${lado}: preview`);
      assert.equal(Array.isArray(descritor.messages) && descritor.messages.length, 2, `${lado}: duas mensagens do turno`);
      const [usuario, resposta] = descritor.messages;
      assert.equal(usuario.role, 'user', `${lado}: papel da pergunta`);
      assert.deepEqual(usuario.content, [{type: 'text', text: PERGUNTA}], `${lado}: texto da pergunta`);
      assert.equal(resposta.role, 'assistant', `${lado}: papel da resposta`);
      assert.deepEqual(resposta.content, [{type: 'text', text: RESPOSTA_MARKDOWN}], `${lado}: resposta = resposta-markdown.md`);
      assert.equal(Number.isFinite(usuario.timestamp) && usuario.timestamp > 0, true, `${lado}: timestamp da pergunta`);
      assert.equal(Number.isFinite(resposta.timestamp) && resposta.timestamp > 0, true, `${lado}: timestamp da resposta`);
      for (const trecho of ['Limite de uma função', 'Para conferir:', '\\lim_{x \\to 2} x^2 = 4', 'const quadrado', '// 4']) {
        assert.ok(resposta.content[0].text.includes(trecho), `${lado}: resposta sem ${JSON.stringify(trecho)}; esperado a resposta do par tutor-real`);
      }
      const sementeFake = path.join(montado.raiz, 'fake-seed.json');
      assert.equal(existsSync(sementeFake), true, `${lado}: recebido ausente em fake-seed.json; esperado sessão conhecida do fake`);
      const fake = lerJson(sementeFake);
      assert.ok(fake.sessions && Object.hasOwn(fake.sessions, descritor.nativeSessionId),
        `${lado}: fake-seed sem a sessão ${descritor.nativeSessionId}`);
      assert.deepEqual(fake.sessions[descritor.nativeSessionId].messages, [], `${lado}: fake-seed com servidor vazio`);
    }
    assert.deepEqual(descritores[0], descritores[1], 'descritor da mesa idêntico nos dois lados');
    assert.deepEqual(fiel.estado.conversations, porte.estado.conversations, 'projeção de conversas igual nos dois lados');
    assert.equal(fiel.estado.conversations?.length, 1, 'projeção da mesa tem a conversa principal');
    assert.equal(JSON.stringify(fiel.estado.conversations).includes('Limite de uma função'), true, 'projeção guarda a resposta markdown nas mensagens (campo de boot)');
  });
});

test('sessão/histórico: segunda sessão sintética na lista do curso, descritores válidos e fake-seed com as duas sessões', () => {
  comBase((base) => {
    const {fiel, porte} = montarPar(base, 'tutor-sessao');
    conferirPar('tutor-sessao', fiel, porte);
    for (const [lado, montado] of [['fiel', fiel], ['porte', porte]]) {
      const dir = path.join(montado.raiz, 'conversations');
      const arquivos = readdirSync(dir).filter((nome) => /^opencode-[0-9a-f-]{36}\.json$/.test(nome)).sort();
      assert.deepEqual(arquivos, [`opencode-${UUID_SESSAO_SINTETICA}.json`, `opencode-${ID_SESSAO_ANTERIOR}.json`].sort(),
        `${lado}: recebido ${JSON.stringify(arquivos)}; esperado as duas sessões sintéticas`);
      const atual = lerJson(path.join(dir, `opencode-${UUID_SESSAO_SINTETICA}.json`));
      const anterior = lerJson(path.join(dir, `opencode-${ID_SESSAO_ANTERIOR}.json`));
      assert.equal(atual.nativeEstablished, true, `${lado}: sessão atual estabelecida`);
      assert.equal(anterior.nativeEstablished, true, `${lado}: sessão anterior estabelecida`);
      assert.equal(atual.messages.length, 2, `${lado}: sessão atual com o turno sintético`);
      assert.equal(anterior.messages.length, 2, `${lado}: sessão anterior com o turno sintético`);
      assert.equal(atual.messages[0].content[0].text, PERGUNTA, `${lado}: pergunta da sessão atual`);
      assert.ok(anterior.messages[0].content[0].text.length > 0, `${lado}: pergunta da sessão anterior`);
      assert.equal(anterior.started, INSTANTE_CONGELADO_MS - 24 * 60 * 60 * 1000, `${lado}: started da sessão anterior (−24 h)`);
      assert.equal(atual.started, INSTANTE_CONGELADO_MS, `${lado}: started da sessão atual`);
      const arquivoEstado = lado === 'fiel' ? path.join(montado.raiz, 'desk.json') : path.join(montado.raiz, 'estado.json');
      const bruto = lerJson(arquivoEstado);
      const sessoes = bruto.courseStates['curso-b1'].sessions;
      assert.equal(Array.isArray(sessoes) && sessoes.length, 2, `${lado}: courseStates[curso].sessions com duas sessões`);
      assert.deepEqual(sessoes.map((s) => ({started: s.started, preview: s.preview})), [
        {started: INSTANTE_CONGELADO_MS, preview: ''},
        {started: INSTANTE_CONGELADO_MS - 24 * 60 * 60 * 1000, preview: ''},
      ], `${lado}: sessões com started/preview coerentes`);
      assert.deepEqual(sessoes.map((s) => path.basename(s.path)).sort(), arquivos,
        `${lado}: state.sessions aponta os dois descritores`);
      const fake = lerJson(path.join(montado.raiz, 'fake-seed.json'));
      assert.deepEqual(Object.keys(fake.sessions).sort(), [atual.nativeSessionId, anterior.nativeSessionId].sort(),
        `${lado}: fake-seed com as duas sessões nativas`);
    }
    assert.deepEqual(fiel.estado.conversations, porte.estado.conversations, 'projeção das duas conversas igual nos dois lados');
  });
});

test('lado: descritor lateral, índice e conversa nativa com a resposta markdown nos dois lados', () => {
  comBase((base) => {
    const {fiel, porte} = montarPar(base, 'tutor-lado');
    conferirPar('tutor-lado', fiel, porte);
    for (const [lado, montado] of [['fiel', fiel], ['porte', porte]]) {
      const nativoCaminho = path.join(montado.raiz, 'conversations', `opencode-${UUID_LATERAL}.json`);
      const descritorCaminho = path.join(montado.raiz, 'sidechats', `${ID_LATERAL}.json`);
      const indiceCaminho = path.join(montado.raiz, 'sidechats', 'index.json');
      for (const caminho of [nativoCaminho, descritorCaminho, indiceCaminho]) {
        assert.equal(existsSync(caminho), true, `${lado}: recebido ausente em ${path.relative(montado.raiz, caminho)}; esperado arquivo da semente lateral`);
      }
      const nativo = lerJson(nativoCaminho);
      assert.deepEqual(nativo.messages, [
        {role: 'user', content: [{type: 'text', text: PERGUNTA}]},
        {role: 'assistant', content: [{type: 'text', text: RESPOSTA_MARKDOWN}]},
      ], `${lado}: conversa nativa do lateral com pergunta e resposta markdown`);
      const descritor = lerJson(descritorCaminho);
      assert.equal(descritor.id, ID_LATERAL, `${lado}: id do lateral`);
      assert.equal(descritor.claude, nativoCaminho, `${lado}: nativo do lateral`);
      assert.deepEqual(descritor.messages, [
        {role: 'user', content: [{type: 'text', text: PERGUNTA}]},
        {role: 'assistant', content: [{type: 'text', text: RESPOSTA_MARKDOWN}]},
      ], `${lado}: mensagens do descritor lateral (1.5.3 sidechat-manager.cjs:606,253-255)`);
      assert.deepEqual(lerJson(indiceCaminho), {version: 1, mapping: {[path.join(montado.raiz, 'conversations', `opencode-${UUID_SESSAO_SINTETICA}.json`)]: ID_LATERAL}}, `${lado}: índice do lateral`);
    }
    assert.deepEqual(fiel.estado.sidechats, porte.estado.sidechats, 'sidechats iguais nos dois lados');
  });
});

test('ambiente das telas: desligado tira o opencode e o tutor fake; as demais mantêm o fake e o relógio congelado', async () => {
  const runner = await import('../scripts/capturar-par-tela.mjs');
  assert.equal(typeof runner.opcoesAmbienteDaTela, 'function', 'capturar-par-tela.mjs exporta opcoesAmbienteDaTela');
  const apoio = await import('../scripts/par-telas/tutor-apoio.mjs');
  assert.equal(apoio.PATH_SEM_OPENCODE, PATH_SEM_OPENCODE, 'PATH_SEM_OPENCODE do apoio');
  comBase((base) => {
    const raizFiel = path.join(base, 'fiel');
    const raizPorte = path.join(base, 'porte');
    const desligado = TELAS['tutor-desligado'];
    assert.ok(desligado, 'tela tutor-desligado registrada');
    const fielOff = runner.opcoesAmbienteDaTela(desligado, 'fiel', {tema: 'claro', raiz: raizFiel});
    assert.equal(fielOff.LEARNING_DESK_RUNTIME, raizFiel, 'fiel: runtime isolado');
    assert.equal(fielOff.LEARNING_DESK_OPENCODE, '', 'fiel: sem binário opencode');
    assert.equal(fielOff.LEARNING_DESK_OPENCODE_SHELL, '', 'fiel: sem shell de login do opencode');
    assert.equal(fielOff.PATH, PATH_SEM_OPENCODE, 'fiel: PATH sem opencode');
    assert.equal(fielOff.FAKE_OPENCODE_SEED, undefined, 'fiel: desligado não aponta fake-seed');
    const porteOff = runner.opcoesAmbienteDaTela(desligado, 'porte', {tema: 'escuro', raiz: raizPorte});
    assert.equal(porteOff.SUMMA_NATIVO_CASCA, '1', 'porte: casca ativa');
    assert.equal(porteOff.SUMMA_NATIVO_CASCA_DIR, raizPorte, 'porte: runtime isolado');
    assert.equal(porteOff.SUMMA_NATIVO_TEMA, 'escuro', 'porte: tema');
    assert.equal(porteOff.SUMMA_NATIVO_TUTOR_FAKE, '0', 'porte: tutor fake desligado (Rust lê "1")');
    assert.equal(porteOff.LEARNING_DESK_OPENCODE, '', 'porte: sem binário opencode');
    assert.equal(porteOff.PATH, PATH_SEM_OPENCODE, 'porte: PATH sem opencode');
    assert.equal(porteOff.SUMMA_NATIVO_LADO_PROVA, 'estrutura', 'porte: sonda estrutura padrão');
    assert.equal(porteOff.SUMMA_NATIVO_RELOGIO_PROVA, String(INSTANTE_CONGELADO_MS), 'porte: relógio congelado');
    assert.equal(porteOff.FAKE_OPENCODE_SEED, undefined, 'porte: desligado não aponta fake-seed');

    const {opcoes, fiel, porte} = montarPar(base, 'tutor-mesa');
    assert.ok(opcoes.historico, 'tutor-mesa semeia historico');
    const fielMesa = runner.opcoesAmbienteDaTela(TELAS['tutor-mesa'], 'fiel', {tema: 'claro', raiz: fiel.raiz});
    assert.equal(fielMesa.LEARNING_DESK_OPENCODE, FAKE_OPENCODE_PADRAO, 'fiel: fake determinístico padrão');
    assert.equal(fielMesa.LEARNING_DESK_OPENCODE_BASE, 'http://127.0.0.1:9', 'fiel: base fake local');
    assert.equal(fielMesa.FAKE_OPENCODE_SEED, path.join(fiel.raiz, 'fake-seed.json'), 'fiel: fake-seed apontado pela semente');
    const porteMesa = runner.opcoesAmbienteDaTela(TELAS['tutor-mesa'], 'porte', {tema: 'claro', raiz: porte.raiz});
    assert.equal(porteMesa.SUMMA_NATIVO_TUTOR_FAKE, '1', 'porte: tutor fake ligado');
    assert.equal(porteMesa.SUMMA_NATIVO_LADO_PROVA, 'estrutura', 'porte: sonda estrutura padrão');
    assert.equal(porteMesa.SUMMA_NATIVO_RELOGIO_PROVA, String(INSTANTE_CONGELADO_MS), 'porte: relógio congelado');
    assert.equal(porteMesa.FAKE_OPENCODE_SEED, path.join(porte.raiz, 'fake-seed.json'), 'porte: fake-seed apontado pela semente');

    assert.throws(() => runner.opcoesAmbienteDaTela({id: 'ruim', ambienteFiel: {PATH: 3}}, 'fiel', {tema: 'claro', raiz: raizFiel}), (erro) => {
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      return true;
    }, 'ambienteFiel inválido recusa nomeando recebido/esperado');
    assert.throws(() => runner.opcoesAmbienteDaTela({id: 'ruim', ambientePorte: 'x'}, 'porte', {tema: 'claro', raiz: raizPorte}), (erro) => {
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      return true;
    }, 'ambientePorte inválido recusa nomeando recebido/esperado');
  });
});

test('congelarDataFiel: trava new Date() e Date.now() no instante congelado preservando argumentos', async () => {
  const apoio = await import('../scripts/par-telas/tutor-apoio.mjs');
  assert.equal(typeof apoio.congelarDataFiel, 'function', 'tutor-apoio exporta congelarDataFiel');
  const alvo = {Date};
  /** @type {any} */ const janela = {Date: alvo.Date};
  const cdp = {avaliar: async (/** @type {string} */ expressao) => new Function('window', `return (${expressao});`)(janela)};
  const valor = await apoio.congelarDataFiel(cdp);
  assert.equal(valor, INSTANTE_CONGELADO_MS, 'congelarDataFiel devolve o instante');
  assert.equal(janela.Date.now(), INSTANTE_CONGELADO_MS, 'Date.now congelado');
  assert.equal(new janela.Date().getTime(), INSTANTE_CONGELADO_MS, 'new Date() sem argumentos congelado');
  assert.equal(new janela.Date(1234).getTime(), 1234, 'new Date(ms) preserva o argumento');
});

test('apoio do erro do OpenCode ausente: constantes reais, frações e esperarErroOpenCodeFiel', async () => {
  const apoio = await import('../scripts/par-telas/tutor-apoio.mjs');
  assert.equal(apoio.TEXTO_ERRO_TUTOR, 'O tutor não atendeu.');
  assert.equal(apoio.TEXTO_OPENCODE_NAO_INSTALADO, 'O OpenCode não está instalado.');
  assert.deepEqual(apoio.BOTOES_ERRO_OPENCODE.map((b) => [b.id, b.texto, b.title]), [
    ['state-opencode-install', 'Instalar o OpenCode', 'A Summa baixa e confere o programa para você'],
    ['state-log', 'Ver o log', 'Abre o registro de erros da Summa'],
    ['state-tutor-settings', 'Configurações do tutor', 'Abre as Configurações para escolher o programa do tutor e o executável'],
  ]);
  for (const fracao of [apoio.FRACAO_COMPOSER, apoio.FRACAO_CONECTAR]) {
    for (const valor of [fracao.x, fracao.y]) {
      const n = Number(valor);
      assert.ok(Number.isFinite(n) && n > 0 && n < 1, `fração ${JSON.stringify(valor)} entre 0 e 1`);
    }
  }
  assert.equal(typeof apoio.esperarErroOpenCodeFiel, 'function', 'tutor-apoio exporta esperarErroOpenCodeFiel');
  const chamadas = [];
  const cdp = {esperar: async (rotulo, expressao, tempo) => { chamadas.push({rotulo, expressao, tempo}); }};
  await apoio.esperarErroOpenCodeFiel(cdp);
  assert.equal(chamadas.length, 1, 'espera uma condição só');
  assert.equal(chamadas[0].tempo, 30000, 'timeout 30000');
  for (const termo of ['#tutor-state', "dataset.state !== 'error'", apoio.TEXTO_ERRO_TUTOR,
    apoio.TEXTO_OPENCODE_NAO_INSTALADO, 'data-tip',
    ...apoio.BOTOES_ERRO_OPENCODE.flatMap((b) => [b.id, b.texto, b.title])]) {
    assert.ok(chamadas[0].expressao.includes(termo), `expressão cita ${JSON.stringify(termo)}`);
  }
});

test('esperarErroOpenCodeFiel: fallback title ?? data-tip aceita dica efetiva e mantém recusas de id/texto/title', async () => {
  const apoio = await import('../scripts/par-telas/tutor-apoio.mjs');
  let expressao = '';
  const cdp = {esperar: async (rotulo, expr, tempo) => { expressao = expr; assert.equal(tempo, 30000); }};
  await apoio.esperarErroOpenCodeFiel(cdp);
  assert.equal(typeof expressao, 'string', 'esperarErroOpenCodeFiel passa uma expressão ao CDP');
  assert.match(expressao, /getAttribute\(['"]title['"]\)\s*\?\?[^;\n]*getAttribute\(['"]data-tip['"]\)/,
    'expressão usa fallback title ?? data-tip');

  const avaliar = (documento) => new Function('document', `return (${expressao});`)(documento);
  const documentoCom = (config = {}) => {
    const bloco = {
      hidden: config.hidden ?? false,
      dataset: {state: config.state ?? 'error'},
      textContent: config.texto ?? `${apoio.TEXTO_ERRO_TUTOR} ${apoio.TEXTO_OPENCODE_NAO_INSTALADO}`,
      botoes: apoio.BOTOES_ERRO_OPENCODE.map((b) => ({
        id: config.idDe?.[b.id] ?? b.id,
        textContent: config.textoDe?.[b.id] ?? b.texto,
        attrs: {...(config.attrsDe?.[b.id] ?? {title: b.title})},
        getAttribute(nome) {
          return Object.prototype.hasOwnProperty.call(this.attrs, nome) ? this.attrs[nome] : null;
        },
      })),
      querySelector(sel) {
        const m = /^button#(.+)$/.exec(sel);
        if (!m) return null;
        return this.botoes.find((b) => b.id === m[1]) ?? null;
      },
    };
    return {querySelector: (sel) => (sel === '#tutor-state' && !config.semBloco ? bloco : null)};
  };

  const idLog = 'state-log';
  const tituloLog = apoio.BOTOES_ERRO_OPENCODE.find((b) => b.id === idLog).title;
  assert.equal(avaliar(documentoCom()), true, 'title correto nos 3 botões é aceito');
  assert.equal(avaliar(documentoCom({
    attrsDe: Object.fromEntries(apoio.BOTOES_ERRO_OPENCODE.map((b) => [b.id, {'data-tip': b.title}])),
  })), true, 'title ausente com data-tip correto é aceito (dica efetiva)');
  assert.equal(avaliar(documentoCom({
    attrsDe: {[idLog]: {'data-tip': tituloLog}},
  })), true, 'fallback vale por botão: um com data-tip e os demais com title');
  assert.equal(avaliar(documentoCom({
    attrsDe: {[idLog]: {title: 'Outro título'}},
  })), false, 'title errado continua recusado');
  assert.equal(avaliar(documentoCom({
    attrsDe: {[idLog]: {title: 'Outro título', 'data-tip': tituloLog}},
  })), false, 'title errado não é mascarado pelo data-tip correto (?? não é ||)');
  assert.equal(avaliar(documentoCom({
    attrsDe: {[idLog]: {'data-tip': 'Outro título'}},
  })), false, 'data-tip errado com title ausente é recusado');
  assert.equal(avaliar(documentoCom({
    attrsDe: {[idLog]: {}},
  })), false, 'sem title e sem data-tip é recusado');
  assert.equal(avaliar(documentoCom({
    attrsDe: {[idLog]: {title: '', 'data-tip': tituloLog}},
  })), false, 'title vazio não cai no data-tip (?? só cai em null/undefined)');
  assert.equal(avaliar(documentoCom({
    textoDe: {[idLog]: 'Outro texto'},
  })), false, 'texto errado continua recusado');
  assert.equal(avaliar(documentoCom({
    idDe: {[idLog]: 'state-log-outro'},
  })), false, 'id errado/ausente continua recusado');
  assert.equal(avaliar(documentoCom({
    texto: apoio.TEXTO_ERRO_TUTOR,
  })), false, 'ausência do texto do motivo é recusada');
  assert.equal(avaliar(documentoCom({
    texto: apoio.TEXTO_OPENCODE_NAO_INSTALADO,
  })), false, 'ausência do texto lead é recusada');
  assert.equal(avaliar(documentoCom({state: 'off'})), false, 'dataset.state diferente de error é recusado');
  assert.equal(avaliar(documentoCom({hidden: true})), false, 'bloco oculto é recusado');
  assert.equal(avaliar(documentoCom({semBloco: true})), false, 'bloco #tutor-state ausente é recusado');
});

test('tutor-desligado-ligar: fiel desfoca activeElement dentro de #tutor-state, restaura title e aguarda 100 ms antes do despejo; porte intacto', async () => {
  const apoio = await import('../scripts/par-telas/tutor-apoio.mjs');
  const def = TELAS['tutor-desligado-ligar'];
  assert.ok(def, 'tela tutor-desligado-ligar ausente');
  assert.deepEqual(def.porte, {
    ops: ['activate', 'click', apoio.FRACAO_CONECTAR.x, apoio.FRACAO_CONECTAR.y, 'wait', '1500'],
  }, 'porte inalterado: activate + click em #connect + wait 1500');

  const eventos = [];
  const janela = {Date};
  let fase = 'desligado';
  let botaoFoco = null;

  class BotaoSimulado {
    constructor(id, texto, attrs, blocoDono) {
      this.id = id;
      this.textContent = texto;
      this.attrs = {...attrs};
      this.bloco = blocoDono;
      this.offsetWidth = 40;
      this.offsetHeight = 20;
      this.visibility = 'visible';
    }
    getAttribute(nome) { return Object.prototype.hasOwnProperty.call(this.attrs, nome) ? this.attrs[nome] : null; }
    setAttribute(nome, valor) { this.attrs[nome] = String(valor); }
    removeAttribute(nome) { delete this.attrs[nome]; }
    hasAttribute(nome) { return Object.prototype.hasOwnProperty.call(this.attrs, nome); }
    getBoundingClientRect() { return {left: 10, top: 20, width: 40, height: 20}; }
    closest(sel) { return sel === '#tutor-state' && this.bloco ? this.bloco : null; }
    blur() {
      eventos.push(`blur:${this.id}`);
      /* tooltip.mjs: focusout → onLeave → reset → restoreTitle (síncrono). */
      if (this.hasAttribute('data-tip') && !this.hasAttribute('title')) {
        this.setAttribute('title', this.getAttribute('data-tip'));
      }
      this.removeAttribute('data-tip');
      if (documento.activeElement === this) documento.activeElement = null;
    }
  }

  class BlocoSimulado {
    constructor() {
      this.hidden = false;
      this.dataset = {state: 'off'};
      this.texto = '';
      this.botoes = [];
    }
    get textContent() { return this.texto; }
    querySelector(sel) {
      const m = /^button#(.+)$/.exec(sel);
      if (m) return this.botoes.find((b) => b.id === m[1]) ?? null;
      if (sel === 'button') return this.botoes[0] ?? null;
      return null;
    }
    querySelectorAll(sel) { return sel === 'button' ? this.botoes : []; }
  }

  const bloco = new BlocoSimulado();
  const connect = new BotaoSimulado('connect', 'Chamar o tutor', {title: 'Liga o tutor desta sessão'}, bloco);
  bloco.texto = `${apoio.TEXTO_DESLIGADO} Chame-o quando precisar.`;
  bloco.botoes = [connect];
  const documento = {
    activeElement: null,
    querySelector(sel) { return sel === '#tutor-state' ? bloco : null; },
    querySelectorAll(sel) { return sel === '#connect' && fase === 'desligado' ? [connect] : []; },
  };

  const executar = (expr) => new Function('document', 'window', 'getComputedStyle', `return (${expr});`)(
    documento, janela, (el) => ({visibility: el.visibility || 'visible'}));
  const expressoes = [];
  const chamadasEspera = [];
  let snapshotErro = null;
  const cdp = {
    async avaliar(expr) {
      expressoes.push(expr);
      return executar(expr);
    },
    async esperar(rotulo, expr, tempo) {
      eventos.push(`esperar:${rotulo}`);
      if (rotulo.includes('erro do OpenCode')) {
        snapshotErro = bloco.botoes.map((b) => ({
          id: b.id, title: b.getAttribute('title'), tip: b.getAttribute('data-tip'),
        }));
      }
      const ok = executar(expr);
      chamadasEspera.push({rotulo, tempo, ok});
      if (!ok) throw new Error(`espera simulada falhou (recebido: false; esperado: true): ${rotulo}`);
      return true;
    },
    async enviar(metodo, params) {
      eventos.push(`enviar:${params.type || metodo}`);
      if (metodo === 'Input.dispatchMouseEvent' && params.type === 'mouseReleased') {
        fase = 'erro';
        bloco.dataset.state = 'error';
        bloco.texto = `${apoio.TEXTO_ERRO_TUTOR} ${apoio.TEXTO_OPENCODE_NAO_INSTALADO}`;
        bloco.botoes = apoio.BOTOES_ERRO_OPENCODE.map((b) =>
          new BotaoSimulado(b.id, b.texto, {title: b.title}, bloco));
        botaoFoco = bloco.botoes[0];
        /* paintTutorState foca um botão; tooltip.arm move title → data-tip. */
        const title = botaoFoco.getAttribute('title');
        botaoFoco.removeAttribute('title');
        botaoFoco.setAttribute('data-tip', title);
        documento.activeElement = botaoFoco;
        eventos.push(`foco:${botaoFoco.id}`);
      }
      return true;
    },
  };

  const espera = [];
  let aguardouDepoisDoTimer = false;
  const aguardar = async (ms) => {
    eventos.push(`aguardar:inicio:${ms}`);
    espera.push({
      ms,
      snapshot: bloco.botoes.map((b) => ({
        id: b.id, title: b.getAttribute('title'), tip: b.getAttribute('data-tip'),
      })),
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    aguardouDepoisDoTimer = true;
    eventos.push(`aguardar:fim:${ms}`);
  };
  await def.fiel({cdp, aguardar});

  assert.equal(chamadasEspera.length, 2, 'fiel espera estado desligado e depois erro do OpenCode');
  assert.deepEqual(chamadasEspera.map((c) => [c.tempo, c.ok]), [[30000, true], [30000, true]],
    'as duas esperas usam timeout 30000 e passam no DOM simulado');
  assert.ok(snapshotErro, 'espera do erro consultou o DOM');
  assert.equal(snapshotErro.find((b) => b.id === botaoFoco.id).title, null,
    'botão focado estava sem title (arm do tooltip)');
  assert.equal(snapshotErro.find((b) => b.id === botaoFoco.id).tip,
    apoio.BOTOES_ERRO_OPENCODE.find((b) => b.id === botaoFoco.id).title,
    'botão focado estava com o title em data-tip (arm do tooltip)');
  for (const esperado of apoio.BOTOES_ERRO_OPENCODE) {
    assert.ok(snapshotErro.some((b) => b.id === esperado.id), `snapshot do erro contém #${esperado.id}`);
  }

  const exprBlur = expressoes.find((e) => e.includes('document.activeElement'));
  assert.ok(exprBlur, 'fiel avalia expressão de blur do activeElement');
  assert.match(exprBlur, /closest\(['"]#tutor-state['"]\)/, 'blur restrito a #tutor-state');
  assert.match(exprBlur, /\.blur\(\)/, 'blur() chamado no activeElement');
  assert.ok(eventos.indexOf(`blur:${botaoFoco.id}`) > eventos.findIndex((e) => e.startsWith('esperar:estado de erro')),
    'blur acontece depois da espera do erro');
  assert.ok(eventos.indexOf('aguardar:inicio:100') > eventos.indexOf(`blur:${botaoFoco.id}`),
    'aguarda depois do blur, antes do despejo');
  assert.equal(aguardouDepoisDoTimer, true, 'fiel aguarda a conclusão do aguardar(100) antes de retornar');
  assert.equal(eventos.at(-1), 'aguardar:fim:100', 'aguardar(100) é a última etapa do fiel');
  assert.equal(espera.length, 1, 'um único aguardar no fiel');
  assert.equal(espera[0].ms, 100, 'espera 100 ms antes do despejo');
  for (const esperado of apoio.BOTOES_ERRO_OPENCODE) {
    const antesDoDespejo = espera[0].snapshot.find((b) => b.id === esperado.id);
    assert.equal(antesDoDespejo.title, esperado.title, `#${esperado.id}: title restaurado antes do despejo`);
    assert.equal(antesDoDespejo.tip, null, `#${esperado.id}: sem data-tip antes do despejo`);
  }

  let blursFora = 0;
  const fora = {closest: () => null, blur: () => { blursFora += 1; }};
  const executarBlur = (ativo) => new Function('document', `return (${exprBlur});`)({activeElement: ativo});
  assert.equal(executarBlur(fora), true, 'expressão de blur devolve true com ativo fora');
  assert.equal(blursFora, 0, 'activeElement fora de #tutor-state não é desfocado');
  assert.equal(executarBlur(null), true, 'sem activeElement não lança');
  assert.equal(executarBlur({}), true, 'activeElement sem closest não lança');
  assert.equal(blursFora, 0, 'nenhum blur fora de #tutor-state');
});

function linha(caminho, tag, texto = '', attrs = {}) {
  return {caminho, tag, texto, attrs};
}

const BASE_CHAT = 'body>main:nth-of-type(1)>aside:nth-of-type(1)>section:nth-of-type(1)';
const BASE_LADO = 'body>main:nth-of-type(1)>section:nth-of-type(2)>div:nth-of-type(9)>div:nth-of-type(2)>div:nth-of-type(1)>section:nth-of-type(2)';

function rotuloSessaoDe(ms) {
  const formatador = new Intl.DateTimeFormat('pt-BR', {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'});
  return `Sessão de ${formatador.format(new Date(ms))}`;
}

function linhasDesligado() {
  const tutor = `${BASE_CHAT}>div:nth-of-type(4)`;
  return [
    linha(BASE_CHAT, 'section', '', {id: 'chat'}),
    linha(`${BASE_CHAT}>div:nth-of-type(1)>div:nth-of-type(1)>button:nth-of-type(1)`, 'button', '', {
      id: 'session-title', 'aria-label': 'Sessão: Sessão de 14/12, 12:00. Abrir a lista de sessões da matéria', title: 'Sessões da matéria',
    }),
    linha(tutor, 'div', '', {id: 'tutor-state'}),
    linha(`${tutor}>div:nth-of-type(1)>p:nth-of-type(1)`, 'p', 'O tutor está desligado.', {}),
    linha(`${tutor}>div:nth-of-type(1)>p:nth-of-type(2)`, 'p', 'Chame-o quando precisar.', {}),
    linha(`${tutor}>div:nth-of-type(2)>button:nth-of-type(1)`, 'button', 'Chamar o tutor', {id: 'connect', title: 'Liga o tutor desta sessão'}),
    linha(`${BASE_CHAT}>div:nth-of-type(7)>div:nth-of-type(4)>summa-composer:nth-of-type(1)`, 'summa-composer', '', {
      id: 'composer-field', 'aria-label': 'Mensagem para o tutor', placeholder: 'Ou escreva: o tutor liga para responder…',
    }),
    linha(`${BASE_CHAT}>div:nth-of-type(7)>div:nth-of-type(4)>summa-composer:nth-of-type(1)>span:nth-of-type(1)`, 'span', 'Ou escreva: o tutor liga para responder…', {}),
    linha(`${BASE_CHAT}>div:nth-of-type(7)>div:nth-of-type(5)>button:nth-of-type(2)`, 'button', '', {
      id: 'model-indicator', 'aria-label': 'Tutor desligado. Modelo e esforço.',
    }),
    linha(`${BASE_CHAT}>div:nth-of-type(7)>div:nth-of-type(5)>button:nth-of-type(2)>span:nth-of-type(4)>span:nth-of-type(1)`, 'span', 'Tutor desligado', {}),
    linha(`${BASE_CHAT}>div:nth-of-type(7)>div:nth-of-type(5)>button:nth-of-type(3)`, 'button', '', {id: 'send', 'aria-label': 'Enviar mensagem'}),
  ];
}

function linhasErroOpenCode() {
  const tutor = `${BASE_CHAT}>div:nth-of-type(4)`;
  return [
    linha(BASE_CHAT, 'section', '', {id: 'chat'}),
    linha(`${BASE_CHAT}>div:nth-of-type(1)>div:nth-of-type(1)>button:nth-of-type(1)`, 'button', '', {
      id: 'session-title', 'aria-label': 'Sessão: Sessão de 14/12, 12:00. Abrir a lista de sessões da matéria', title: 'Sessões da matéria',
    }),
    linha(tutor, 'div', '', {id: 'tutor-state'}),
    linha(`${tutor}>div:nth-of-type(1)>p:nth-of-type(1)`, 'p', 'O tutor não atendeu.', {}),
    linha(`${tutor}>div:nth-of-type(1)>p:nth-of-type(2)`, 'p', 'O OpenCode não está instalado.', {}),
    linha(`${tutor}>div:nth-of-type(2)>button:nth-of-type(1)`, 'button', 'Instalar o OpenCode', {
      id: 'state-opencode-install', title: 'A Summa baixa e confere o programa para você',
    }),
    linha(`${tutor}>div:nth-of-type(2)>button:nth-of-type(2)`, 'button', 'Ver o log', {
      id: 'state-log', title: 'Abre o registro de erros da Summa',
    }),
    linha(`${tutor}>div:nth-of-type(2)>button:nth-of-type(3)`, 'button', 'Configurações do tutor', {
      id: 'state-tutor-settings', title: 'Abre as Configurações para escolher o programa do tutor e o executável',
    }),
    linha(`${BASE_CHAT}>div:nth-of-type(7)>div:nth-of-type(4)>summa-composer:nth-of-type(1)`, 'summa-composer', '', {
      id: 'composer-field', 'aria-label': 'Mensagem para o tutor',
      placeholder: 'Pode ir escrevendo: vai assim que ele atender…',
    }),
    linha(`${BASE_CHAT}>div:nth-of-type(7)>div:nth-of-type(5)>button:nth-of-type(2)`, 'button', '', {
      id: 'model-indicator', 'aria-label': 'Tutor sem resposta. Modelo e esforço.',
    }),
    linha(`${BASE_CHAT}>div:nth-of-type(7)>div:nth-of-type(5)>button:nth-of-type(3)`, 'button', '', {id: 'send', 'aria-label': 'Enviar mensagem'}),
  ];
}

function linhasMesa() {
  const msgs = `${BASE_CHAT}>div:nth-of-type(6)`;
  const bolhaUser = `${msgs}>div:nth-of-type(1)`;
  const bolhaTutor = `${msgs}>div:nth-of-type(2)`;
  return [
    linha(BASE_CHAT, 'section', '', {id: 'chat'}),
    linha(`${BASE_CHAT}>div:nth-of-type(1)>div:nth-of-type(1)>button:nth-of-type(1)`, 'button', '', {
      id: 'session-title', 'aria-label': 'Sessão: Sessão de 14/12, 12:00. Abrir a lista de sessões da matéria', title: 'Sessões da matéria',
    }),
    linha(msgs, 'div', '', {id: 'messages', 'aria-live': 'polite'}),
    linha(`${bolhaUser}>div:nth-of-type(1)`, 'div', 'Você', {}),
    linha(`${bolhaUser}>div:nth-of-type(2)>p:nth-of-type(1)`, 'p', PERGUNTA, {}),
    linha(`${bolhaTutor}>div:nth-of-type(1)`, 'div', 'Tutor', {}),
    linha(`${bolhaTutor}>div:nth-of-type(2)>h2:nth-of-type(1)`, 'h2', 'Limite de uma função', {}),
    linha(`${bolhaTutor}>div:nth-of-type(2)>p:nth-of-type(1)`, 'p', 'Para conferir:', {}),
    linha(`${bolhaTutor}>div:nth-of-type(2)>p:nth-of-type(2)>math:nth-of-type(1)`, 'math', 'f(x) = x^2', {}),
    linha(`${bolhaTutor}>div:nth-of-type(2)>p:nth-of-type(2)>strong:nth-of-type(1)`, 'strong', '4', {}),
    linha(`${bolhaTutor}>div:nth-of-type(2)>p:nth-of-type(3)>code:nth-of-type(1)`, 'code', 'quadrado(2)', {}),
    linha(`${bolhaTutor}>div:nth-of-type(2)>p:nth-of-type(3)>code:nth-of-type(2)`, 'code', '4', {}),
    linha(`${bolhaTutor}>div:nth-of-type(2)>pre:nth-of-type(1)>span:nth-of-type(1)`, 'span', 'JS', {}),
    linha(`${bolhaTutor}>div:nth-of-type(2)>pre:nth-of-type(1)>button:nth-of-type(1)`, 'button', '', {id: 'msg-copy', 'aria-label': 'Copiar código'}),
    linha(`${bolhaTutor}>div:nth-of-type(2)>pre:nth-of-type(1)>code:nth-of-type(1)`, 'code', '= () => * ; ();', {}),
    linha(`${bolhaTutor}>div:nth-of-type(2)>pre:nth-of-type(1)>code:nth-of-type(1)>span:nth-of-type(1)`, 'span', 'const', {}),
    linha(`${bolhaTutor}>div:nth-of-type(2)>pre:nth-of-type(1)>code:nth-of-type(1)>span:nth-of-type(2)`, 'span', 'quadrado', {}),
    linha(`${bolhaTutor}>div:nth-of-type(2)>pre:nth-of-type(1)>code:nth-of-type(1)>span:nth-of-type(8)`, 'span', '// 4', {}),
    linha(`${bolhaTutor}>div:nth-of-type(3)>button:nth-of-type(1)`, 'button', '', {'aria-label': 'Copiar'}),
    linha(`${bolhaTutor}>div:nth-of-type(3)>button:nth-of-type(2)`, 'button', '', {'aria-label': 'Guardar para revisar'}),
    linha(`${BASE_CHAT}>div:nth-of-type(7)>div:nth-of-type(4)>summa-composer:nth-of-type(1)`, 'summa-composer', '', {
      id: 'composer-field', 'aria-label': 'Mensagem para o tutor', placeholder: 'Pergunte…',
    }),
    linha(`${BASE_CHAT}>div:nth-of-type(7)>div:nth-of-type(5)>button:nth-of-type(2)`, 'button', '', {
      id: 'model-indicator', 'aria-label': 'Tutor ligado: automático. Trocar modelo e esforço.',
    }),
    linha(`${BASE_CHAT}>div:nth-of-type(7)>div:nth-of-type(5)>button:nth-of-type(3)`, 'button', '', {id: 'send', 'aria-label': 'Enviar mensagem'}),
  ];
}

function linhasLado() {
  const msgs = `${BASE_LADO}>div:nth-of-type(3)`;
  const art1 = `${msgs}>article:nth-of-type(1)`;
  const art2 = `${msgs}>article:nth-of-type(2)`;
  return [
    linha(BASE_LADO, 'section', '', {id: 'sidechat', 'aria-label': 'Chat lateral'}),
    linha(`${BASE_LADO}>div:nth-of-type(1)>h3:nth-of-type(1)>span:nth-of-type(1)`, 'span', 'Chat lateral', {id: 'sidechat-title'}),
    linha(`${BASE_LADO}>div:nth-of-type(1)>h3:nth-of-type(1)>span:nth-of-type(2)`, 'span', 'OpenCode', {id: 'sidechat-engine'}),
    linha(`${BASE_LADO}>div:nth-of-type(1)>button:nth-of-type(1)`, 'button', '', {'aria-label': 'Chat lateral novo'}),
    linha(`${BASE_LADO}>div:nth-of-type(1)>button:nth-of-type(2)`, 'button', '', {'aria-label': 'Mais opções do chat lateral'}),
    linha(`${BASE_LADO}>div:nth-of-type(1)>button:nth-of-type(3)`, 'button', '', {'aria-label': 'Fechar o chat lateral'}),
    linha(msgs, 'div', '', {id: 'sidechat-messages', 'aria-live': 'polite'}),
    linha(art1, 'article', '', {role: 'group'}),
    linha(`${art1}>div:nth-of-type(1)`, 'div', 'Você', {}),
    linha(`${art1}>div:nth-of-type(2)>p:nth-of-type(1)`, 'p', PERGUNTA, {}),
    linha(art2, 'article', '', {role: 'group'}),
    linha(`${art2}>div:nth-of-type(1)`, 'div', 'OpenCode', {}),
    linha(`${art2}>div:nth-of-type(2)>h2:nth-of-type(1)`, 'h2', 'Limite de uma função', {}),
    linha(`${art2}>div:nth-of-type(2)>p:nth-of-type(1)`, 'p', 'Para conferir:', {}),
    linha(`${art2}>div:nth-of-type(2)>p:nth-of-type(2)>math:nth-of-type(1)`, 'math', 'f(x) = x^2', {}),
    linha(`${art2}>div:nth-of-type(2)>p:nth-of-type(2)>strong:nth-of-type(1)`, 'strong', '4', {}),
    linha(`${art2}>div:nth-of-type(2)>p:nth-of-type(3)>code:nth-of-type(1)`, 'code', 'quadrado(2)', {}),
    linha(`${art2}>div:nth-of-type(2)>pre:nth-of-type(1)>code:nth-of-type(1)`, 'code', '= () => * ; ();', {}),
    linha(`${art2}>div:nth-of-type(2)>pre:nth-of-type(1)>code:nth-of-type(1)>span:nth-of-type(1)`, 'span', 'const', {}),
    linha(`${art2}>div:nth-of-type(2)>pre:nth-of-type(1)>code:nth-of-type(1)>span:nth-of-type(8)`, 'span', '// 4', {}),
    linha(`${BASE_LADO}>div:nth-of-type(5)>div:nth-of-type(1)>div>span:nth-of-type(2)`, 'span', 'Só aqui', {id: 'sidechat-scope-note'}),
    linha(`${BASE_LADO}>div:nth-of-type(5)>div:nth-of-type(1)>div>button:nth-of-type(1)`, 'button', 'Atualizar contexto', {'aria-label': 'Atualizar contexto'}),
    linha(`${BASE_LADO}>div:nth-of-type(5)>textarea:nth-of-type(1)`, 'textarea', '', {
      id: 'sidechat-prompt', placeholder: 'Pergunte no lateral…', 'aria-label': 'Mensagem no chat lateral',
    }),
    linha(`${BASE_LADO}>div:nth-of-type(5)>div:nth-of-type(2)>button:nth-of-type(1)`, 'button', '', {id: 'sidechat-send', 'aria-label': 'Enviar mensagem'}),
  ];
}

function linhasSessao() {
  const pop = `${BASE_CHAT}>div:nth-of-type(1)>div:nth-of-type(4)`;
  const lista = `${pop}>div:nth-of-type(3)`;
  const atual = rotuloSessaoDe(INSTANTE_CONGELADO_MS);
  const anterior = rotuloSessaoDe(INSTANTE_CONGELADO_MS - 24 * 60 * 60 * 1000);
  return [
    ...linhasMesa(),
    linha(pop, 'div', '', {id: 'conversations-pop', role: 'dialog', 'aria-label': 'Sessões da matéria'}),
    linha(`${pop}>div:nth-of-type(1)>strong:nth-of-type(1)`, 'strong', 'Sessões da matéria', {}),
    linha(`${pop}>div:nth-of-type(1)>button:nth-of-type(1)`, 'button', '×', {id: 'conv-close', 'aria-label': 'Fechar'}),
    linha(`${pop}>input:nth-of-type(1)`, 'input', '', {
      id: 'conv-search', role: 'combobox', placeholder: 'Buscar sessões', 'aria-label': 'Buscar sessões',
    }),
    linha(lista, 'div', '', {id: 'conv-list', role: 'listbox', 'aria-label': 'Sessões da matéria'}),
    linha(`${lista}>button:nth-of-type(1)`, 'button', '', {}),
    linha(`${lista}>button:nth-of-type(1)>span:nth-of-type(1)>span:nth-of-type(1)`, 'span', atual, {}),
    linha(`${lista}>button:nth-of-type(1)>span:nth-of-type(1)>span:nth-of-type(2)`, 'span', 'atual', {}),
    linha(`${lista}>button:nth-of-type(2)`, 'button', '', {}),
    linha(`${lista}>button:nth-of-type(2)>span:nth-of-type(1)>span:nth-of-type(1)`, 'span', anterior, {}),
    linha(`${lista}>button:nth-of-type(2)>span:nth-of-type(2)`, 'span', 'Nenhuma mensagem ainda', {}),
    linha(`${pop}>div:nth-of-type(4)>button:nth-of-type(1)`, 'button', 'Organizar sessões…', {id: 'conv-library'}),
    linha(`${pop}>div:nth-of-type(4)>p:nth-of-type(1)`, 'p', 'Trocar mantém rascunho, fila e anexos.', {}),
  ];
}

function recusaComRecebidoEEsperado(fn, /** @type {RegExp} */ token, rotulo) {
  assert.throws(fn, (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    if (token) assert.match(erro.message, token);
    return true;
  }, rotulo);
}

test('validador tutor-desligado: aceita convite, composer-hint e chip desligado; recusa ausências e B.7', () => {
  const def = TELAS['tutor-desligado'];
  assert.ok(def, 'tela tutor-desligado ausente');
  const base = linhasDesligado();
  def.validar(base, {lado: 'fiel'});
  def.validar(base, {lado: 'porte'});
  recusaComRecebidoEEsperado(
    () => def.validar(base.filter((l) => l.texto !== 'O tutor está desligado.'), {lado: 'fiel'}),
    /desligado/i, 'tutor-desligado: recusa ausência do convite');
  recusaComRecebidoEEsperado(
    () => def.validar(base.filter((l) => l.attrs?.id !== 'connect'), {lado: 'fiel'}),
    /Chamar o tutor|connect/, 'tutor-desligado: recusa ausência do botão Chamar o tutor');
  recusaComRecebidoEEsperado(
    () => def.validar(base.filter((l) => l.attrs?.id !== 'model-indicator'), {lado: 'porte'}),
    /Tutor desligado|model-indicator/, 'tutor-desligado: recusa ausência do chip desligado');
  recusaComRecebidoEEsperado(
    () => def.validar(base.map((l) => (l.attrs?.id === 'composer-field' ? {...l, attrs: {...l.attrs, placeholder: 'Pergunte…'}} : l)), {lado: 'fiel'}),
    /Ou escreva|placeholder/i, 'tutor-desligado: recusa composer-hint online');
  recusaComRecebidoEEsperado(
    () => def.validar(base, {lado: 'fiel', todas: [...base, linha('body>header', 'span', 'Simulado sintético B.7', {})]}),
    /B\.7/, 'tutor-desligado: recusa B.7 no despejo completo');
});

test('validador tutor-desligado-foco/ligar: aceita erro do OpenCode ausente com 3 botões sem connect; recusa ausências, troca, convite desligado e B.7', () => {
  for (const nome of ['tutor-desligado-foco', 'tutor-desligado-ligar']) {
    const def = TELAS[nome];
    assert.ok(def, `tela ${nome} ausente`);
    assert.equal(def.validar, validarErroOpenCodeAusente, `${nome}: usa validarErroOpenCodeAusente`);
    const base = linhasErroOpenCode();
    def.validar(base, {lado: 'fiel'});
    def.validar(base, {lado: 'porte'});
    validarErroOpenCodeAusente(base, {lado: 'fiel', tela: nome});
    for (const id of ['state-opencode-install', 'state-log', 'state-tutor-settings']) {
      recusaComRecebidoEEsperado(
        () => def.validar(base.filter((l) => l.attrs?.id !== id), {lado: 'fiel'}),
        new RegExp(id), `${nome}: recusa ausência de #${id}`);
    }
    recusaComRecebidoEEsperado(
      () => def.validar(base.map((l) => (l.attrs?.id === 'state-log' ? {...l, attrs: {...l.attrs, title: 'Outro título'}} : l)), {lado: 'fiel'}),
      /state-log|Abre o registro de erros da Summa/, `${nome}: recusa troca do title de #state-log`);
    recusaComRecebidoEEsperado(
      () => def.validar(base.map((l) => (l.attrs?.id === 'state-tutor-settings' ? {...l, texto: 'Configurações'} : l)), {lado: 'porte'}),
      /state-tutor-settings|Configurações do tutor/, `${nome}: recusa troca do texto de #state-tutor-settings`);
    recusaComRecebidoEEsperado(
      () => def.validar([...base, linha(`${BASE_CHAT}>div:nth-of-type(4)>div:nth-of-type(2)>button:nth-of-type(4)`, 'button', 'Chamar o tutor', {id: 'connect', title: 'Liga o tutor desta sessão'})], {lado: 'fiel'}),
      /connect|Chamar o tutor/, `${nome}: recusa #connect visível no estado de erro`);
    recusaComRecebidoEEsperado(
      () => def.validar([...base, linha(`${BASE_CHAT}>div:nth-of-type(4)>div:nth-of-type(1)>p:nth-of-type(3)`, 'p', 'O tutor está desligado.', {})], {lado: 'fiel'}),
      /O tutor está desligado|desligado/, `${nome}: recusa convite do estado desligado`);
    recusaComRecebidoEEsperado(
      () => def.validar(base.map((l) => (l.attrs?.id === 'composer-field' ? {...l, attrs: {...l.attrs, placeholder: 'Ou escreva: o tutor liga para responder…'}} : l)), {lado: 'fiel'}),
      /Pode ir escrevendo|placeholder/i, `${nome}: recusa placeholder do estado desligado`);
    recusaComRecebidoEEsperado(
      () => def.validar(base.map((l) => (l.attrs?.id === 'model-indicator' ? {...l, attrs: {...l.attrs, 'aria-label': 'Tutor desligado. Modelo e esforço.'}} : l)), {lado: 'porte'}),
      /Tutor sem resposta|model-indicator/, `${nome}: recusa chip desligado`);
    recusaComRecebidoEEsperado(
      () => def.validar(base.filter((l) => l.attrs?.id !== 'send'), {lado: 'fiel'}),
      /send|Enviar mensagem/, `${nome}: recusa ausência de #send`);
    recusaComRecebidoEEsperado(
      () => def.validar(base, {lado: 'fiel', todas: [...base, linha('body>header', 'span', 'Simulado sintético B.7', {})]}),
      /B\.7/, `${nome}: recusa B.7 no despejo completo`);
  }
});

test('validador tutor-mesa: aceita turno com markdown/KaTeX e chip ligado; recusa ausências, desligado e B.7', () => {
  const def = TELAS['tutor-mesa'];
  assert.ok(def, 'tela tutor-mesa ausente');
  const base = linhasMesa();
  def.validar(base, {lado: 'fiel'});
  def.validar(base, {lado: 'porte'});
  recusaComRecebidoEEsperado(
    () => def.validar(base.filter((l) => l.texto !== 'Limite de uma função'), {lado: 'fiel'}),
    /Limite de uma função/, 'tutor-mesa: recusa ausência do título da resposta');
  recusaComRecebidoEEsperado(
    () => def.validar(base.filter((l) => l.tipo !== 'x' && l.tag !== 'math'), {lado: 'fiel'}),
    /math|KaTeX|fórmula/i, 'tutor-mesa: recusa ausência de KaTeX (<math>)');
  recusaComRecebidoEEsperado(
    () => def.validar(base.filter((l) => l.tag !== 'code'), {lado: 'porte'}),
    /code|código/i, 'tutor-mesa: recusa ausência de bloco inline/cercado');
  recusaComRecebidoEEsperado(
    () => def.validar(base.map((l) => (l.texto === PERGUNTA ? {...l, texto: 'outra pergunta'} : l)), {lado: 'fiel'}),
    /o que é limite/, 'tutor-mesa: recusa ausência da pergunta do turno');
  recusaComRecebidoEEsperado(
    () => def.validar([...base, linha(`${BASE_CHAT}>div:nth-of-type(4)>p:nth-of-type(1)`, 'p', 'O tutor está desligado.', {})], {lado: 'fiel'}),
    /desligado/i, 'tutor-mesa: recusa convite do estado desligado');
  recusaComRecebidoEEsperado(
    () => def.validar(base, {lado: 'fiel', todas: [...base, linha('body>header', 'span', '· agora: Fazer o exercício 1.2 (f(3))', {})]}),
    /agora|B\.7/i, 'tutor-mesa: recusa Plano · agora no despejo completo');
});

test('validador tutor-lado: aceita lateral com turno markdown e chip OpenCode; recusa ausências e B.7', () => {
  const def = TELAS['tutor-lado'];
  assert.ok(def, 'tela tutor-lado ausente');
  const base = linhasLado();
  def.validar(base, {lado: 'fiel'});
  def.validar(base, {lado: 'porte'});
  recusaComRecebidoEEsperado(
    () => def.validar(base.filter((l) => l.attrs?.id !== 'sidechat-engine'), {lado: 'fiel'}),
    /OpenCode|sidechat-engine/, 'tutor-lado: recusa ausência do chip OpenCode');
  recusaComRecebidoEEsperado(
    () => def.validar(base.filter((l) => l.texto !== 'Limite de uma função'), {lado: 'porte'}),
    /Limite de uma função/, 'tutor-lado: recusa ausência da resposta markdown');
  recusaComRecebidoEEsperado(
    () => def.validar(base.filter((l) => l.attrs?.role !== 'group'), {lado: 'fiel'}),
    /article|cartão|mensagem/i, 'tutor-lado: recusa ausência das duas mensagens');
  recusaComRecebidoEEsperado(
    () => def.validar(base.filter((l) => l.tag !== 'math'), {lado: 'fiel'}),
    /math|KaTeX|fórmula/i, 'tutor-lado: recusa ausência de KaTeX (<math>)');
  recusaComRecebidoEEsperado(
    () => def.validar(base.filter((l) => l.attrs?.id !== 'sidechat-prompt'), {lado: 'porte'}),
    /sidechat-prompt|Pergunte no lateral/, 'tutor-lado: recusa ausência do composer do lateral');
  recusaComRecebidoEEsperado(
    () => def.validar(base, {lado: 'fiel', todas: [...base, linha('body>header', 'span', 'B.7', {})]}),
    /B\.7/, 'tutor-lado: recusa B.7 no despejo completo');
});

test('validador tutor-sessao: aceita histórico + lista de sessões aberta; recusa ausências, uma sessão e B.7', () => {
  const def = TELAS['tutor-sessao'];
  assert.ok(def, 'tela tutor-sessao ausente');
  const base = linhasSessao();
  def.validar(base, {lado: 'fiel'});
  def.validar(base, {lado: 'porte'});
  recusaComRecebidoEEsperado(
    () => def.validar(base.filter((l) => l.attrs?.id !== 'conversations-pop'), {lado: 'fiel'}),
    /conversations-pop/, 'tutor-sessao: recusa ausência da lista de sessões');
  recusaComRecebidoEEsperado(
    () => def.validar(base.filter((l) => l.caminho !== `${BASE_CHAT}>div:nth-of-type(1)>div:nth-of-type(4)>div:nth-of-type(3)>button:nth-of-type(2)` && !l.caminho.startsWith(`${BASE_CHAT}>div:nth-of-type(1)>div:nth-of-type(4)>div:nth-of-type(3)>button:nth-of-type(2)>`)), {lado: 'porte'}),
    /duas|2|sessoes|sessões/i, 'tutor-sessao: recusa lista com uma sessão');
  recusaComRecebidoEEsperado(
    () => def.validar(base.filter((l) => l.texto !== 'atual'), {lado: 'fiel'}),
    /atual/, 'tutor-sessao: recusa ausência da marca atual');
  recusaComRecebidoEEsperado(
    () => def.validar(base.filter((l) => l.texto !== 'Limite de uma função'), {lado: 'fiel'}),
    /Limite de uma função/, 'tutor-sessao: recusa ausência do histórico markdown');
  recusaComRecebidoEEsperado(
    () => def.validar(base, {lado: 'fiel', todas: [...base, linha('body>header', 'span', 'Simulado sintético B.7', {})]}),
    /B\.7/, 'tutor-sessao: recusa Simulado sintético B.7 no despejo completo');
});

test('validador tutor-state: aceita a conversa vazia com p.chat-empty e recusa ausência e marcador B.7', () => {
  const def = TELAS['tutor-state'];
  const linhas = [
    linha('body>main:nth-of-type(1)>aside:nth-of-type(1)>section:nth-of-type(1)>div:nth-of-type(4)', 'div', '', {id: 'tutor-state'}),
    linha('body>main:nth-of-type(1)>aside:nth-of-type(1)>section:nth-of-type(1)>div:nth-of-type(4)>p:nth-of-type(1)', 'p', 'Pergunte aqui.', {}),
  ];
  def.validar(linhas, {lado: 'fiel'});
  recusaComRecebidoEEsperado(
    () => def.validar(linhas.filter((l) => l.texto !== 'Pergunte aqui.'), {lado: 'fiel'}),
    /Pergunte aqui/, 'tutor-state: recusa ausência do p.chat-empty');
  recusaComRecebidoEEsperado(
    () => def.validar(linhas, {lado: 'fiel', todas: [...linhas, linha('body>header', 'span', 'Plano sintético da prova B.7.', {})]}),
    /B\.7/, 'tutor-state: recusa marcador B.7 no despejo completo');
});
