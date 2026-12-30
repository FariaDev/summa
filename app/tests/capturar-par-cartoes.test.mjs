// @ts-check
/* Roteiro do par de cartões (`scripts/capturar-par-cartoes.mjs`): os cartões
   crus do par (nota pendente + quiz enviado, e variantes), o estado travado
   `mesa-limpa` com os mesmos cartões nos dois lados (`cards/<hash>.json` na
   fiel × `estudo/cards.json` no porte) com o mesmo hash, o CLI `--seco` sem
   app, o validador do despejo escopado e a contagem `.note-heading` /
   `.quiz-sent` no relatório do comparador. Nada aqui abre app/captura. */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {
  DEFINICAO, ID_CARTAO_NOTA_PENDENTE, ID_CARTAO_NOTA_SALVA, ID_CARTAO_PERGUNTA,
  ID_CARTAO_QUIZ_DISPENSADO, ID_CARTAO_QUIZ_ENVIADO, ID_CARTAO_QUIZ_ENVIANDO,
  TEXTO_NOTA_HEADING, TEXTO_QUIZ_SENT, TEXTOS_DOS_CARTOES,
  analisarArgumentos, analisarRelatorioDosAlvos, cartoesDoPar, opcoesEstadoDosCartoes,
  validarCartoes,
} from '../scripts/capturar-par-cartoes.mjs';
import {
  INSTANTE_CONGELADO_MS, conferirEstadoTravado, montarEstadoTravado,
} from '../scripts/semente-estado-travado.mjs';

const RAIZ_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const CLI = path.join(RAIZ_TAURI, 'scripts', 'capturar-par-cartoes.mjs');

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'cartoes-par-teste-'));
  try {
    return usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

function chave(sessao) {
  return createHash('sha256').update(sessao).digest('hex').slice(0, 40);
}

function semSessao(cartao) {
  const {session: _session, ...resto} = cartao;
  return resto;
}

test('cartões do par: nota pendente e quiz enviado no formato cru do host', () => {
  const cartoes = cartoesDoPar(INSTANTE_CONGELADO_MS);
  assert.equal(new Set(cartoes.map((c) => c.id)).size, cartoes.length, 'ids únicos');
  assert.deepEqual(cartoes.map((c) => c.createdAt), cartoes.map((c, i) => INSTANTE_CONGELADO_MS + (i + 1) * 1000));
  const nota = cartoes.find((c) => c.id === ID_CARTAO_NOTA_PENDENTE);
  assert.ok(nota, 'cartão de nota pendente presente');
  assert.equal(nota.kind, 'note');
  assert.deepEqual(nota.state, {$: 'NoteStatus.Pending'});
  assert.ok(nota.title.length > 0 && nota.content.length > 0, 'título e conteúdo da nota não vazios');
  assert.equal(typeof nota.session, 'undefined', 'sessão injetada pelo módulo travado');
  const quiz = cartoes.find((c) => c.id === ID_CARTAO_QUIZ_ENVIADO);
  assert.ok(quiz, 'cartão de quiz enviado presente');
  assert.equal(quiz.kind, 'quiz');
  assert.deepEqual(quiz.state, {
    $: 'Card', answered: true, correct: true, dismissed: false,
    send: {$: 'SendState.Sent'}, choice: '{"selected":[2]}',
  });
  assert.deepEqual(quiz.answer, {selected: [2], text: ''});
  assert.deepEqual(quiz.options, [{label: '3'}, {label: '4'}]);
  assert.deepEqual(quiz.correctValues, ['2']);
  assert.match(quiz.question, /2\+2/);
  assert.ok(cartoes.some((c) => c.id === ID_CARTAO_QUIZ_ENVIANDO && c.state.send.$ === 'SendState.Sending'));
  assert.ok(cartoes.some((c) => c.id === ID_CARTAO_QUIZ_DISPENSADO && c.state.dismissed === true));
  assert.ok(cartoes.some((c) => c.id === ID_CARTAO_NOTA_SALVA && c.state.$ === 'NoteStatus.Saved' && c.saved?.rel === 'Notas/Nota sintética guardada.md'));
  assert.ok(cartoes.some((c) => c.id === ID_CARTAO_PERGUNTA && c.kind === 'ask' && c.questions[0].header.length > 0));
  assert.equal(DEFINICAO.estado, 'mesa-limpa');
  assert.deepEqual(opcoesEstadoDosCartoes().cartoes, cartoes);
  assert.equal(opcoesEstadoDosCartoes().estudoStats, 'iniciado-congelado', 'timer congelado evita gravação do boot no hash');
});

test('estado travado: cartões simétricos fiel × porte nos dois temas e hash confere', () => {
  for (const tema of ['claro', 'escuro']) {
    comBase((base) => {
      const raizFiel = path.join(base, tema, 'fiel');
      const raizPorte = path.join(base, tema, 'porte');
      const fiel = montarEstadoTravado('mesa-limpa', {
        ...opcoesEstadoDosCartoes(), lado: 'fiel', raiz: raizFiel, tema, instanteMs: INSTANTE_CONGELADO_MS,
      });
      const porte = montarEstadoTravado('mesa-limpa', {
        ...opcoesEstadoDosCartoes(), lado: 'porte', raiz: raizPorte, tema, instanteMs: INSTANTE_CONGELADO_MS,
      });
      assert.match(fiel.hash, /^[0-9a-f]{64}$/, `${tema}: hash fiel`);
      assert.equal(fiel.hash, porte.hash, `${tema}: hash fiel × porte`);
      for (const [lado, montado] of [['fiel', fiel], ['porte', porte]]) {
        const conferido = conferirEstadoTravado({nome: 'mesa-limpa', lado, raiz: montado.raiz, hashDeclarado: montado.hash});
        assert.equal(conferido.ok, true, `${tema} ${lado}: confere (${conferido.divergencias.join('; ')})`);
        assert.equal(conferido.hash, fiel.hash, `${tema} ${lado}: hash lido`);
      }
      const desk = JSON.parse(readFileSync(path.join(raizFiel, 'desk.json'), 'utf8'));
      const estado = JSON.parse(readFileSync(path.join(raizPorte, 'estado.json'), 'utf8'));
      const arquivoFiel = path.join(raizFiel, 'cards', `${chave(desk.session)}.json`);
      assert.ok(existsSync(arquivoFiel), `${tema}: cards/<sha256(sessão)[:40]>.json na fiel`);
      const brutoFiel = JSON.parse(readFileSync(arquivoFiel, 'utf8'));
      assert.equal(brutoFiel.schemaVersion, 1);
      assert.equal(brutoFiel.session, desk.session);
      const brutoPorte = JSON.parse(readFileSync(path.join(raizPorte, 'estudo', 'cards.json'), 'utf8'));
      const balde = brutoPorte.sessions[chave(estado.session)];
      assert.ok(balde, `${tema}: sessão no estudo/cards.json do porte`);
      assert.equal(balde.session, estado.session);
      assert.ok(brutoFiel.cards.every((c) => c.session === desk.session), `${tema}: session fiel nos cartões`);
      assert.ok(balde.cards.every((c) => c.session === estado.session), `${tema}: session porte nos cartões`);
      assert.deepEqual(brutoFiel.cards.map(semSessao), balde.cards.map(semSessao), `${tema}: cartões iguais sem session`);
      const nota = brutoFiel.cards.find((c) => c.id === ID_CARTAO_NOTA_PENDENTE);
      assert.deepEqual(nota.state, {$: 'NoteStatus.Pending'});
      const quiz = brutoFiel.cards.find((c) => c.id === ID_CARTAO_QUIZ_ENVIADO);
      assert.deepEqual(quiz.state, {
        $: 'Card', answered: true, correct: true, dismissed: false,
        send: {$: 'SendState.Sent'}, choice: '{"selected":[2]}',
      });
      assert.deepEqual(quiz.answer, {selected: [2], text: ''});
      assert.deepEqual(quiz.options, [{label: '3'}, {label: '4'}]);
      assert.deepEqual(quiz.correctValues, ['2']);
      assert.ok(brutoFiel.cards.some((c) => c.id === ID_CARTAO_NOTA_SALVA), `${tema}: nota salva no par`);
      for (const [rotulo, caminho] of [['fiel', path.join(raizFiel, 'study-stats.json')], ['porte', path.join(raizPorte, 'estudo', 'study-stats.json')]]) {
        assert.ok(existsSync(caminho), `${tema}: ${rotulo} com study-stats.json congelado`);
        const stats = JSON.parse(readFileSync(caminho, 'utf8'));
        assert.equal(stats.meta?.timer?.running, true, `${tema}: ${rotulo} timer do curso ligado`);
        assert.equal(stats.meta?.timer?.courseId, 'curso-b1', `${tema}: ${rotulo} timer do curso ligado`);
      }
      const semCartoes = montarEstadoTravado('mesa-limpa', {
        lado: 'fiel', raiz: path.join(base, tema, 'sem'), tema, instanteMs: INSTANTE_CONGELADO_MS,
      });
      assert.notEqual(semCartoes.hash, fiel.hash, `${tema}: cartões entram no hashEstado`);
      assert.equal(existsSync(path.join(base, tema, 'sem', 'cards')), false, `${tema}: sem a opção não grava cards/`);
    });
  }
});

test('CLI --seco: monta os dois lados sem app, preserva sob --saida e limpa sem ela', () => {
  comBase((base) => {
    const saida = path.join(base, 'saida');
    const r = spawnSync(process.execPath, [CLI, 'claro', '--seco', '--saida', saida], {encoding: 'utf8'});
    assert.equal(r.status, 0, `stderr=${r.stderr}`);
    assert.match(r.stdout, /SECO cartoes tema=claro estado=mesa-limpa hash=[0-9a-f]{64}/);
    assert.match(r.stdout, /cartoes=\{"note":2,"quiz":3,"ask":1\}/);
    assert.match(r.stdout, /notaPendente=true quizEnviado=true/);
    const raizFiel = path.join(saida, 'seco-claro', 'fiel');
    const raizPorte = path.join(saida, 'seco-claro', 'porte');
    const desk = JSON.parse(readFileSync(path.join(raizFiel, 'desk.json'), 'utf8'));
    const estado = JSON.parse(readFileSync(path.join(raizPorte, 'estado.json'), 'utf8'));
    const brutoFiel = JSON.parse(readFileSync(path.join(raizFiel, 'cards', `${chave(desk.session)}.json`), 'utf8'));
    const brutoPorte = JSON.parse(readFileSync(path.join(raizPorte, 'estudo', 'cards.json'), 'utf8'));
    const balde = brutoPorte.sessions[chave(estado.session)];
    assert.ok(brutoFiel.cards.some((c) => c.id === ID_CARTAO_NOTA_PENDENTE));
    assert.ok(brutoFiel.cards.some((c) => c.id === ID_CARTAO_QUIZ_ENVIADO));
    assert.deepEqual(brutoFiel.cards.map(semSessao), balde.cards.map(semSessao));

    const escuro = spawnSync(process.execPath, [CLI, 'escuro', '--seco'], {encoding: 'utf8'});
    assert.equal(escuro.status, 0, `stderr=${escuro.stderr}`);
    assert.match(escuro.stdout, /SECO cartoes tema=escuro estado=mesa-limpa hash=[0-9a-f]{64}/);
    const achado = /fiel=(\S+) porte=(\S+)/.exec(escuro.stdout);
    assert.ok(achado, escuro.stdout);
    assert.equal(existsSync(achado[1]), false, 'base temporária do fiel removida ao fim do --seco');
    assert.equal(existsSync(achado[2]), false, 'base temporária do porte removida ao fim do --seco');
  });
});

test('CLI: argumentos inválidos nomeiam recebido e esperado sem abrir app', () => {
  const casos = [
    {args: [], recebido: /null/, esperado: /esperado "claro" ou "escuro"/},
    {args: ['medio'], recebido: /medio/, esperado: /esperado "claro" ou "escuro"/},
    {args: ['claro', '--saida'], recebido: /null/, esperado: /esperado pasta de saída/},
    {args: ['claro', '--saida', '--seco'], recebido: /--seco/, esperado: /esperado pasta de saída/},
    {args: ['claro', '--xyz'], recebido: /--xyz/, esperado: /esperado --seco ou --saida/},
    {args: ['claro', '--seco', '--seco'], recebido: /repetido/, esperado: /esperado uma vez/},
    {args: ['claro', 'escuro'], recebido: /escuro/, esperado: /esperado nenhum posicional extra/},
  ];
  for (const caso of casos) {
    const r = spawnSync(process.execPath, [CLI, ...caso.args], {encoding: 'utf8'});
    assert.equal(r.status, 1, `args=${JSON.stringify(caso.args)} deveria falhar`);
    assert.match(r.stderr, /recebido/);
    assert.match(r.stderr, /esperado/);
    assert.match(r.stderr, caso.recebido);
    assert.match(r.stderr, caso.esperado);
  }
  assert.deepEqual(analisarArgumentos(['claro']), {tema: 'claro', seco: false, saida: path.join(RAIZ_TAURI, 'capturas-par-cartoes')});
  assert.equal(analisarArgumentos(['--seco', '--saida', 'tmp-cartoes', 'escuro']).seco, true);
  assert.equal(analisarArgumentos(['--seco', '--saida', 'tmp-cartoes', 'escuro']).saida, path.resolve('tmp-cartoes'));
});

function linhasDoDespejo() {
  return [
    {caminho: 'body>article:nth-of-type(1)', tag: 'article', texto: '', attrs: {'aria-label': 'Nota sugerida pelo tutor'}, rect: [0, 0, 600, 80], estilo: {}},
    {caminho: 'body>article:nth-of-type(1)>div:nth-of-type(1)', tag: 'div', texto: TEXTO_NOTA_HEADING, attrs: {}, rect: [4, 4, 100, 18], estilo: {}},
    {caminho: 'body>article:nth-of-type(2)>span:nth-of-type(1)', tag: 'span', texto: TEXTO_QUIZ_SENT, attrs: {}, rect: [4, 90, 200, 18], estilo: {}},
    ...TEXTOS_DOS_CARTOES.map((texto, i) => ({
      caminho: `body>p:nth-of-type(${i + 1})`, tag: 'p', texto, attrs: {}, rect: [4, 120 + i, 300, 18], estilo: {},
    })),
  ];
}

test('validador do despejo: exige .note-heading e .quiz-sent por tag/texto e os textos dos cartões', () => {
  const linhas = linhasDoDespejo();
  assert.equal(validarCartoes(linhas, 'fiel'), linhas.length);
  assert.throws(() => validarCartoes([], 'porte'), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    return true;
  });
  const semSent = linhas.filter((l) => l.texto !== TEXTO_QUIZ_SENT);
  assert.throws(() => validarCartoes(semSent, 'porte'), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    assert.match(erro.message, /\.quiz-sent/);
    return true;
  });
  const semHeading = linhas.filter((l) => l.texto !== TEXTO_NOTA_HEADING);
  assert.throws(() => validarCartoes(semHeading, 'fiel'), /\.note-heading/);
  const semRotulo = linhas.map((l) => (l.attrs?.['aria-label'] ? {...l, attrs: {}} : l));
  assert.throws(() => validarCartoes(semRotulo, 'fiel'), /aria-label="Nota sugerida pelo tutor"/);
  const semVariante = linhas.filter((l) => l.texto !== 'Enviando ao tutor…');
  assert.throws(() => validarCartoes(semVariante, 'fiel'), /Enviando ao tutor…/);
});

test('relatório do comparador: .note-heading e .quiz-sent em 0 CAIXA / 0 TEXTO e contagem de divergências', () => {
  comBase((base) => {
    const linhas = linhasDoDespejo();
    const caminhoFiel = path.join(base, 'fiel.json');
    writeFileSync(caminhoFiel, JSON.stringify({locale: 'pt-BR', linhas}));
    const caminhoRelatorio = path.join(base, 'estrutural.txt');
    writeFileSync(caminhoRelatorio, [
      'estado: mesa-limpa', 'hashEstado: aaaa', 'hashFiel: aaaa', 'hashPorte: aaaa',
      'fiel: fiel.json (locale pt-BR)', 'porte: porte.json (locale pt-BR)',
      'falhas: 0', 'avisos de métrica: 0', '',
    ].join('\n'));
    const limpo = analisarRelatorioDosAlvos({caminhoFiel, caminhoRelatorio});
    assert.equal(limpo.ok, true);
    assert.equal(limpo.linhas.length, 2);
    assert.match(limpo.linhas[0], /^\.note-heading \("Nota sugerida"\): 0 CAIXA \/ 0 TEXTO \(1 nó\(s\) na fiel\)$/);
    assert.match(limpo.linhas[1], /^\.quiz-sent \("Resultado do quiz enviado ao tutor\."\): 0 CAIXA \/ 0 TEXTO \(1 nó\(s\) na fiel\)$/);
    assert.deepEqual(limpo.alvos.map((a) => a.caminhos), [
      ['body>article:nth-of-type(1)>div:nth-of-type(1)'],
      ['body>article:nth-of-type(2)>span:nth-of-type(1)'],
    ]);

    const caminhoFalhas = path.join(base, 'estrutural-falhas.txt');
    writeFileSync(caminhoFalhas, [
      'estado: mesa-limpa', 'falhas: 3',
      'CAIXA body>article:nth-of-type(1)>div:nth-of-type(1): fiel=[4,4,100,18] porte=[4,4,100,20]',
      'TEXTO body>article:nth-of-type(2)>span:nth-of-type(1): fiel="Resultado do quiz enviado ao tutor." porte="Resultado"',
      'FALTA-NO-PORTE body>article:nth-of-type(1)>div:nth-of-type(1) <div> "Nota sugerida"',
      'avisos de métrica: 0', '',
    ].join('\n'));
    const comFalhas = analisarRelatorioDosAlvos({caminhoFiel, caminhoRelatorio: caminhoFalhas});
    assert.equal(comFalhas.ok, false);
    assert.equal(comFalhas.alvos[0].caixa, 1);
    assert.equal(comFalhas.alvos[0].falta, 1);
    assert.equal(comFalhas.alvos[0].textoDivergente, 0);
    assert.equal(comFalhas.alvos[1].textoDivergente, 1);
    assert.match(comFalhas.linhas[0], /1 CAIXA \/ 0 TEXTO \/ 1 FALTA-NO-PORTE/);
    assert.match(comFalhas.linhas[1], /0 CAIXA \/ 1 TEXTO/);
  });
});
