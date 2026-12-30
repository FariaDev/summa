// @ts-check
/* Recaptura sem semente B.7 das telas restantes do par-tela (busca,
   leitores, notas e phone-stopped): os quatro roteiros deixam de usar a
   semente B.7 (`Plano · agora`/`Caderno 1`/`Simulado ... B.7`) e passam a
   usar sementes existentes sem B.7 — busca usa plano-congelado + recaptura
   (revisão com a pergunta do "teorema" que o diálogo procura), leitores/notas/
   phone-stopped usam caderno-vazio (notas com pdfNotes e phone com o viewport
   medido). Os dois layouts montam o mesmo hash em cada tema, o estado não tem
   marcadores B.7 e os validadores aceitam o despejo esperado e recusam
   marcadores B.7 nomeando recebido/esperado. Não abre o app nem roda captura. */
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  INSTANTE_CONGELADO_MS, PERGUNTAS_REVISAO_RECAPTURA, TAREFAS_PLANO_RECAPTURA,
  conferirEstadoTravado, montarEstadoTravado,
} from '../scripts/semente-estado-travado.mjs';
import {TELAS} from '../scripts/par-telas/index.mjs';
import {TEXTO_ESTADO_PHONE, TEXTO_LIGAR_DE_NOVO} from '../scripts/par-telas/phone-apoio.mjs';

const TELAS_RESTANTES = ['busca', 'leitores', 'notas', 'phone-stopped'];
const BOUNDS_PHONE = {x: 20, y: 40, width: 1191, height: 763};
const QUOTE_1 = 'Trecho sintetico citado no cartao.';
const NOTE_1 = 'Observacao sintetica sobre o teorema.';
const QUOTE_2 = 'Segundo trecho sintetico da pagina dois.';
const NOTE_2 = 'Duvida sintetica sobre a derivada.';
const MARCADORES_B7 = [/·\s*agora/, /B\.7/, /Simulado sintético/, /Plano sintético/, /semente-b7/i];
const ESTADO_ESPERADO = {
  busca: 'plano-congelado',
  leitores: 'caderno-vazio',
  notas: 'caderno-vazio',
  'phone-stopped': 'caderno-vazio',
};
const ESCOPO_ESPERADO = {
  busca: '#study-search-dialog',
  leitores: '#cfg-layout',
  notas: '#study-notes-dialog',
  'phone-stopped': '#phone-pop',
};

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'recaptura-restantes-'));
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
  assert.ok(opcoes && typeof opcoes === 'object', `${nome}: opcoesEstado=${JSON.stringify(opcoes)}; esperado objeto de opcoes`);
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
  return {def, fiel, porte};
}

function conferirPar(nome, fiel, porte) {
  assert.match(fiel.hash, /^[0-9a-f]{64}$/, `${nome}: hash fiel`);
  assert.equal(fiel.hash, porte.hash, `${nome}: hash fiel x porte`);
  for (const [lado, montado] of [['fiel', fiel], ['porte', porte]]) {
    const conf = conferirEstadoTravado({nome: montado.nome, lado, raiz: montado.raiz, hashDeclarado: fiel.hash});
    assert.equal(conf.ok, true, `${nome} (${lado}): confere (${conf.divergencias.join('; ')})`);
  }
}

test('definicoes: busca, leitores, notas e phone-stopped usam semente sem B.7 e preservam escopo, fluxo, porte e validador', () => {
  for (const nome of TELAS_RESTANTES) {
    const def = TELAS[nome];
    assert.ok(def, `${nome}: tela ausente em scripts/par-telas/index.mjs; esperado definicao registrada`);
    assert.equal(def.id, nome, `${nome}: id`);
    assert.equal(def.estado, ESTADO_ESPERADO[nome], `${nome}: estado sem semente B.7`);
    assert.equal(def.escopo?.descricao, ESCOPO_ESPERADO[nome], `${nome}: escopo`);
    assert.equal(typeof def.fiel, 'function', `${nome}: fluxo fiel`);
    assert.ok(Array.isArray(def.porte?.ops), `${nome}: porte.ops`);
    assert.ok(!def.porte.ops.includes('moveabs'), `${nome}: o runner move o ponteiro no fim`);
    for (let i = 0; i < def.porte.ops.length; i++) {
      if (def.porte.ops[i] !== 'wait') continue;
      const ms = Number(def.porte.ops[i + 1]);
      assert.ok(Number.isFinite(ms) && ms > 0 && ms <= 2000, `${nome}: pausa ${def.porte.ops[i + 1]} ms; esperado até 2000 ms`);
    }
    assert.equal(typeof def.validar, 'function', `${nome}: validar`);
    assert.throws(() => def.validar([], {lado: 'fiel'}), (erro) => {
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      return true;
    }, `${nome}: validar recusa despejo vazio nomeando recebido/esperado`);
  }
  assert.equal(TELAS.busca.opcoesEstado?.recaptura, true, 'busca: preset plano-congelado com recaptura (revisão sem B.7 com "teorema")');
  const notasPdf = JSON.parse(String(TELAS.notas.opcoesEstado?.pdfNotes ?? '{}'));
  assert.ok(Array.isArray(notasPdf['curso-b1']) && notasPdf['curso-b1'].length >= 2, 'notas: pdfNotes preserva os dois cartões');
  assert.equal(notasPdf['curso-b1'][0].quote, QUOTE_1, 'notas: citação do primeiro cartão');
  assert.equal(notasPdf['curso-b1'][0].note, NOTE_1, 'notas: observação do primeiro cartão');
  assert.equal(notasPdf['curso-b1'][1].quote, QUOTE_2, 'notas: citação do segundo cartão');
  assert.equal(notasPdf['curso-b1'][1].note, NOTE_2, 'notas: observação do segundo cartão');
  assert.deepEqual(TELAS['phone-stopped'].opcoesEstado?.bounds, BOUNDS_PHONE, 'phone-stopped: viewport medido preservado');
  for (const nome of ['notas', 'phone-stopped']) {
    assert.equal(typeof TELAS[nome].porte?.antes, 'function',
      `${nome}: porte.antes; esperado esperar o boot (desk.log) antes dos gestos`);
  }
  const opsNotas = TELAS.notas.porte.ops;
  assert.ok(opsNotas.includes('cmdshift') && opsNotas.slice(opsNotas.indexOf('cmdshift')).includes('click'),
    'notas: clique real no Editar depois do cmdshift; esperado sem depender de Tab no WKWebView');
  assert.equal(opsNotas.includes('tab'), false, 'notas: sem tecla tab no porte (WKWebView pula botoes no tab)');
  const opsTelefone = TELAS['phone-stopped'].porte.ops;
  assert.ok(opsTelefone.includes('typekey') && opsTelefone.includes(' '),
    'phone-stopped: ativa o item focado do menu Anexar com Espaco (WKWebView nao clica botao com Return)');
  assert.equal(opsTelefone.includes('return'), false, 'phone-stopped: sem Return para clicar o item do menu no WKWebView');
  assert.ok(opsTelefone.filter((op) => op === 'activate').length >= 2,
    'phone-stopped: reativa o app antes dos cliques (foco disputado entre agentes)');
});

test('semente sem B.7: mesmo hash fiel x porte nos dois temas, zero marcadores B.7 e cenário de cada tela preservado', () => {
  for (const nome of TELAS_RESTANTES) {
    for (const tema of ['claro', 'escuro']) {
      comBase((base) => {
        const {fiel, porte} = montarPar(base, nome, tema);
        conferirPar(nome, fiel, porte);
        for (const [lado, montado, arquivoEstado] of [
          ['fiel', fiel, path.join(fiel.raiz, 'desk.json')],
          ['porte', porte, path.join(porte.raiz, 'estado.json')],
        ]) {
          const estado = montado.estado;
          assert.equal(lerJson(arquivoEstado).theme, tema === 'escuro' ? 'dark' : 'light', `${nome} (${lado}): tema`);
          if (ESTADO_ESPERADO[nome] === 'caderno-vazio') {
            assert.deepEqual(estado.studyPlan, {tasks: [], notes: '', exams: [], examDismissedOn: ''}, `${nome} (${lado}): plano vazio puro`);
            assert.equal(estado.review, null, `${nome} (${lado}): review; esperado sem loja de revisao`);
            assert.equal(estado.reviewSchedule, null, `${nome} (${lado}): reviewSchedule; esperado sem agenda`);
            for (const revisao of ['review.json', 'review-schedule.json',
              path.join('estudo', 'review.json'), path.join('estudo', 'review-schedule.json')]) {
              assert.equal(existsSync(path.join(montado.raiz, revisao)), false,
                `${nome} (${lado}): recebido ${revisao}; esperado semente sem revisao (sem Caderno 1)`);
            }
          } else {
            const plano = estado.studyPlan;
            assert.deepEqual(plano.tasks.map((t) => t.text), [...TAREFAS_PLANO_RECAPTURA], `busca (${lado}): tarefas da recaptura sem B.7`);
            assert.equal(plano.tasks.every((t) => t.done === true), true, `busca (${lado}): tarefas feitas (sem Plano · agora)`);
            const review = estado.review?.['curso-b1'];
            assert.ok(Array.isArray(review) && review.length === 4, `busca (${lado}): review com 4 itens`);
            assert.deepEqual(review.map((i) => i.question), PERGUNTAS_REVISAO_RECAPTURA.map((p) => p.question),
              `busca (${lado}): perguntas da recaptura sem B.7`);
            assert.ok(review.some((i) => i.question.includes('teorema')), `busca (${lado}): item com "teorema" para o resultado da busca`);
            const agenda = estado.reviewSchedule?.courses?.['curso-b1']?.items;
            assert.ok(Array.isArray(agenda) && agenda.length === 4, `busca (${lado}): agenda com 4 itens`);
            const stats = lado === 'fiel'
              ? path.join(montado.raiz, 'study-stats.json')
              : path.join(montado.raiz, 'estudo', 'study-stats.json');
            assert.ok(lerJson(stats).prompts.every((p) => p.id.startsWith('semente-estudo-')),
              `busca (${lado}): ids dos prompts sem B.7`);
          }
          if (nome === 'notas') {
            const notasArquivo = lado === 'fiel'
              ? path.join(montado.raiz, 'pdf-notes.json')
              : path.join(montado.raiz, 'estudo', 'pdf-notes.json');
            const notas = lerJson(notasArquivo);
            assert.equal(notas['curso-b1'][0].quote, QUOTE_1, `notas (${lado}): citação do primeiro cartão`);
            assert.equal(notas['curso-b1'][0].note, NOTE_1, `notas (${lado}): observação do primeiro cartão`);
            assert.equal(notas['curso-b1'][1].quote, QUOTE_2, `notas (${lado}): citação do segundo cartão`);
            assert.equal(notas['curso-b1'][1].note, NOTE_2, `notas (${lado}): observação do segundo cartão`);
          }
          if (nome === 'phone-stopped') {
            const limites = lado === 'fiel' ? lerJson(arquivoEstado).bounds : lerJson(path.join(montado.raiz, 'janela-limites.json'));
            assert.deepEqual(limites, BOUNDS_PHONE, `${nome} (${lado}): bounds preservados`);
          }
          const arquivos = [
            arquivoEstado, path.join(montado.raiz, 'config.json'),
            path.join(montado.raiz, 'review.json'), path.join(montado.raiz, 'review-schedule.json'),
            path.join(montado.raiz, 'estudo', 'review.json'), path.join(montado.raiz, 'estudo', 'review-schedule.json'),
            path.join(montado.raiz, 'study-stats.json'), path.join(montado.raiz, 'estudo', 'study-stats.json'),
            path.join(montado.raiz, 'pdf-notes.json'), path.join(montado.raiz, 'estudo', 'pdf-notes.json'),
            path.join(montado.raiz, 'janela-limites.json'),
          ].filter((caminho) => existsSync(caminho)).map((caminho) => readFileSync(caminho, 'utf8'));
          const texto = [JSON.stringify(estado), ...arquivos].join('\n');
          for (const marcador of MARCADORES_B7) {
            assert.equal(marcador.test(texto), false,
              `${nome} (${lado}): recebido ${JSON.stringify(marcador.exec(texto)?.[0])}; esperado estado sem semente B.7`);
          }
        }
      });
    }
  }
});

function linha(caminho, tag, texto, attrs = {}) {
  return {caminho, tag, texto, attrs};
}

function linhasCabecalhoRecaptura() {
  const base = 'body>header:nth-of-type(1)>div:nth-of-type(1)';
  const plano = `${base}>div:nth-of-type(3)`;
  return [
    linha(`${base}>div:nth-of-type(2)`, 'div', '', {id: 'course-tabs', role: 'tablist', 'aria-label': 'Matérias'}),
    linha(`${base}>div:nth-of-type(2)>button:nth-of-type(4)`, 'button', 'Caderno', {
      id: 'review-tab', role: 'tab', 'aria-label': 'Abrir o Caderno de revisão — 2 itens', title: 'Abrir o Caderno de revisão — 2 itens',
    }),
    linha(`${base}>div:nth-of-type(2)>button:nth-of-type(4)>span:nth-of-type(1)`, 'span', '2', {id: 'review-count'}),
    linha(plano, 'div', '', {id: 'study-plan-menu'}),
    linha(`${plano}>button:nth-of-type(1)`, 'button', '', {title: 'Plano de estudo'}),
    linha(`${plano}>button:nth-of-type(1)>span:nth-of-type(2)`, 'span', 'Plano', {}),
  ];
}

function linhasCabecalhoVazio() {
  const base = 'body>header:nth-of-type(1)>div:nth-of-type(1)';
  return [
    linha(`${base}>div:nth-of-type(2)>button:nth-of-type(4)`, 'button', 'Caderno', {
      id: 'review-tab', role: 'tab', 'aria-label': 'Abrir o Caderno de revisão', title: 'Abrir o Caderno de revisão',
    }),
    linha(`${base}>div:nth-of-type(2)>button:nth-of-type(4)>span:nth-of-type(1)`, 'span', '0', {id: 'review-count'}),
  ];
}

function linhasBusca() {
  const dlg = 'body>dialog:nth-of-type(17)';
  const form = `${dlg}>form:nth-of-type(1)`;
  return [
    linha(dlg, 'dialog', '', {id: 'study-search-dialog'}),
    linha(`${form}>div:nth-of-type(1)>input:nth-of-type(1)`, 'input', '', {id: 'study-search-input', value: 'teorema'}),
    linha(`${form}>div:nth-of-type(1)>label:nth-of-type(1)`, 'label', 'Matéria', {}),
    linha(`${form}>div:nth-of-type(1)>label:nth-of-type(2)`, 'label', 'Conteúdo', {}),
    linha(`${form}>ol:nth-of-type(1)`, 'ol', '', {id: 'study-search-results'}),
    linha(`${form}>ol:nth-of-type(1)>li:nth-of-type(1)`, 'li', '', {class: 'study-search-result'}),
    linha(`${form}>ol:nth-of-type(1)>li:nth-of-type(1)>p:nth-of-type(1)`, 'p', 'O que diz o teorema do valor intermediário?', {class: 'study-search-title'}),
    linha(`${form}>p:nth-of-type(3)`, 'p', '1 resultado', {id: 'study-search-status', role: 'status'}),
  ];
}

function linhasLeitores() {
  const dlg = 'body>dialog:nth-of-type(16)';
  const layout = `${dlg}>form:nth-of-type(1)>div:nth-of-type(2)>section:nth-of-type(1)`;
  return [
    linha(dlg, 'dialog', '', {id: 'settings-dialog'}),
    linha(layout, 'section', '', {id: 'cfg-layout'}),
    linha(`${layout}>fieldset:nth-of-type(1)>label:nth-of-type(1)`, 'label', 'Leitores de PDF', {}),
    linha(`${layout}>fieldset:nth-of-type(1)>label:nth-of-type(2)`, 'label', 'Leitor 1', {}),
    linha(`${layout}>fieldset:nth-of-type(1)>label:nth-of-type(3)`, 'label', 'Leitor 2', {}),
    linha(`${layout}>div:nth-of-type(1)>span:nth-of-type(1)`, 'span', '', {id: 'cfg-layout-preview-toggle'}),
  ];
}

function linhasNotas() {
  const dlg = 'body>dialog:nth-of-type(15)';
  const form = `${dlg}>form:nth-of-type(1)`;
  const lista = `${form}>div:nth-of-type(1)`;
  const cartao1 = `${lista}>ol:nth-of-type(1)>li:nth-of-type(1)`;
  const cartao2 = `${lista}>ol:nth-of-type(1)>li:nth-of-type(2)`;
  const compose = `${form}>div:nth-of-type(2)`;
  return [
    linha(dlg, 'dialog', '', {id: 'study-notes-dialog'}),
    linha(`${lista}>p:nth-of-type(1)`, 'p', '2 anotações', {id: 'study-notes-status', role: 'status'}),
    linha(`${lista}>ol:nth-of-type(1)`, 'ol', '', {id: 'study-notes-list'}),
    linha(cartao1, 'li', '', {class: 'study-note-card'}),
    linha(`${cartao1}>p:nth-of-type(1)`, 'p', QUOTE_1, {class: 'study-note-quote'}),
    linha(`${cartao1}>p:nth-of-type(2)`, 'p', NOTE_1, {}),
    linha(`${cartao1}>div:nth-of-type(1)>span:nth-of-type(1)`, 'span', 'p. 1', {}),
    linha(`${cartao1}>div:nth-of-type(1)>span:nth-of-type(2)`, 'span', 'sintetico-a.pdf', {}),
    linha(`${cartao1}>div:nth-of-type(1)>span:nth-of-type(3)`, 'span', 'Observação', {}),
    linha(`${cartao1}>div:nth-of-type(2)>button:nth-of-type(1)`, 'button', 'Editar', {}),
    linha(`${cartao1}>div:nth-of-type(2)>button:nth-of-type(2)`, 'button', 'Remover', {}),
    linha(cartao2, 'li', '', {class: 'study-note-card'}),
    linha(`${cartao2}>p:nth-of-type(1)`, 'p', QUOTE_2, {}),
    linha(`${cartao2}>p:nth-of-type(2)`, 'p', NOTE_2, {}),
    linha(`${cartao2}>div:nth-of-type(1)>span:nth-of-type(1)`, 'span', 'p. 2', {}),
    linha(`${cartao2}>div:nth-of-type(1)>span:nth-of-type(2)`, 'span', 'sintetico-b.pdf', {}),
    linha(`${cartao2}>div:nth-of-type(1)>span:nth-of-type(3)`, 'span', 'Dúvida', {}),
    linha(compose, 'div', '', {class: 'study-notes-compose'}),
    linha(`${compose}>h3:nth-of-type(1)`, 'h3', 'Editar a anotação', {id: 'study-note-compose-title'}),
    linha(`${compose}>p:nth-of-type(1)`, 'p', 'Editando uma anotação — salve ou cancele.', {}),
    linha(`${compose}>textarea:nth-of-type(1)`, 'textarea', '', {id: 'study-note-quote', value: QUOTE_1}),
    linha(`${compose}>textarea:nth-of-type(2)`, 'textarea', '', {id: 'study-note-note', value: NOTE_1}),
    linha(`${compose}>label:nth-of-type(1)`, 'label', 'Página', {}),
    linha(`${compose}>select:nth-of-type(1)`, 'select', '', {id: 'study-note-page', value: '1'}),
    linha(`${compose}>label:nth-of-type(2)`, 'label', 'Material', {}),
    linha(`${compose}>select:nth-of-type(2)`, 'select', '', {id: 'study-note-kind', value: 'nota'}),
    linha(`${compose}>div:nth-of-type(1)>button:nth-of-type(1)`, 'button', 'Cancelar', {id: 'study-note-cancel-edit'}),
    linha(`${compose}>div:nth-of-type(1)>button:nth-of-type(2)`, 'button', 'Salvar anotação', {id: 'study-note-save'}),
  ];
}

function linhasPhoneStopped() {
  const pop = 'body>main:nth-of-type(1)>aside:nth-of-type(1)>section:nth-of-type(1)>div:nth-of-type(7)>div:nth-of-type(9)';
  return [
    linha(pop, 'div', '', {id: 'phone-pop', role: 'dialog'}),
    linha(`${pop}>p:nth-of-type(1)`, 'p', 'Aponte a câmera do celular para o código.'),
    linha(`${pop}>p:nth-of-type(3)`, 'p', TEXTO_ESTADO_PHONE.stopped, {id: 'phone-state', role: 'status'}),
    linha(`${pop}>div:nth-of-type(2)>button:nth-of-type(2)`, 'button', TEXTO_LIGAR_DE_NOVO, {id: 'phone-restart'}),
  ];
}

test('validador busca: aceita o diálogo com resultado "teorema" e recusa ausências e marcadores B.7', () => {
  const def = TELAS.busca;
  assert.ok(def, 'tela busca ausente');
  const escopo = linhasBusca();
  const todas = [...linhasCabecalhoRecaptura(), ...escopo];
  def.validar(escopo, {lado: 'fiel', todas});
  def.validar(escopo, {lado: 'porte'});
  assert.throws(() => def.validar(escopo.filter((l) => l.attrs?.id !== 'study-search-input'), {lado: 'fiel', todas}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /study-search-input/.test(erro.message),
    'busca: recusa campo de busca ausente');
  assert.throws(() => def.validar(escopo.filter((l) => l.attrs?.id !== 'study-search-status'), {lado: 'fiel', todas}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message),
    'busca: recusa status ausente');
  assert.throws(() => def.validar(escopo.filter((l) => l.texto !== 'Matéria'), {lado: 'fiel', todas}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /Matéria/.test(erro.message),
    'busca: recusa filtro Matéria ausente');
  assert.throws(() => def.validar(escopo.map((l) => (l.attrs?.id === 'study-search-input' ? {...l, attrs: {...l.attrs, value: 'outro'}} : l)), {lado: 'placar', todas}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message),
    'busca: recusa termo diferente no campo');
  const comAgora = [...todas, linha('body>header>div>button>span', 'span', '· agora: Fazer o exercício 1.2 (f(3))', {})];
  assert.throws(() => def.validar(escopo, {lado: 'fiel', todas: comAgora}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /agora/.test(erro.message),
    'busca: recusa Plano · agora no despejo completo');
  const comB7 = [...todas, linha('body>header', 'span', 'Simulado sintético B.7', {})];
  assert.throws(() => def.validar(escopo, {lado: 'porte', todas: comB7}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /B\.7/.test(erro.message),
    'busca: recusa Simulado sintético B.7 no despejo completo');
  const comCaderno1 = todas.map((l) => (l.attrs?.id === 'review-count' ? {...l, texto: '1'} : l));
  assert.throws(() => def.validar(escopo, {lado: 'fiel', todas: comCaderno1}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /Caderno/.test(erro.message),
    'busca: recusa selo Caderno 1 no despejo completo');
});

test('validador leitores: aceita a seção #cfg-layout e recusa chip/legenda ausentes e marcadores B.7', () => {
  const def = TELAS.leitores;
  assert.ok(def, 'tela leitores ausente');
  const escopo = linhasLeitores();
  const todas = [...linhasCabecalhoVazio(), ...escopo];
  def.validar(escopo, {lado: 'fiel', todas});
  def.validar(escopo, {lado: 'porte'});
  assert.throws(() => def.validar(escopo.filter((l) => l.attrs?.id !== 'cfg-layout-preview-toggle'), {lado: 'fiel', todas}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /cfg-layout-preview-toggle/.test(erro.message),
    'leitores: recusa chip da prévia ausente');
  assert.throws(() => def.validar(escopo.filter((l) => l.texto !== 'Leitores de PDF'), {lado: 'fiel', todas}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /Leitores de PDF/.test(erro.message),
    'leitores: recusa legenda "Leitores de PDF" ausente');
  assert.throws(() => def.validar(escopo.filter((l) => l.texto !== 'Leitor 2'), {lado: 'fiel', todas}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /Leitor 2/.test(erro.message),
    'leitores: recusa Leitor 2 ausente');
  const comAgora = [...todas, linha('body>header>div>button>span', 'span', '· agora: Revisar as anotações da aula', {})];
  assert.throws(() => def.validar(escopo, {lado: 'fiel', todas: comAgora}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /agora/.test(erro.message),
    'leitores: recusa Plano · agora no despejo completo');
  const comB7 = [...todas, linha('body>header', 'span', 'Plano sintético da prova B.7.', {})];
  assert.throws(() => def.validar(escopo, {lado: 'porte', todas: comB7}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /B\.7/.test(erro.message),
    'leitores: recusa marcador B.7 no despejo completo');
  const comCaderno1 = todas.map((l) => (l.attrs?.id === 'review-count' ? {...l, texto: '1'} : l));
  assert.throws(() => def.validar(escopo, {lado: 'fiel', todas: comCaderno1}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /Caderno/.test(erro.message),
    'leitores: recusa selo Caderno 1 no despejo completo');
  const comRotuloContado = todas.map((l) => (l.attrs?.id === 'review-tab' ? {...l, attrs: {...l.attrs, 'aria-label': 'Abrir o Caderno de revisão — 1 item'}} : l));
  assert.throws(() => def.validar(escopo, {lado: 'fiel', todas: comRotuloContado}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /Caderno/.test(erro.message),
    'leitores: recusa rótulo do Caderno com contagem (Caderno 1)');
});

test('validador notas: aceita os cartões e a composição e recusa ausências e marcadores B.7', () => {
  const def = TELAS.notas;
  assert.ok(def, 'tela notas ausente');
  const escopo = linhasNotas();
  const todas = [...linhasCabecalhoVazio(), ...escopo];
  def.validar(escopo, {lado: 'fiel', todas});
  def.validar(escopo, {lado: 'porte'});
  assert.throws(() => def.validar(escopo.filter((l) => l.attrs?.id !== 'study-note-quote'), {lado: 'fiel', todas}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /study-note-quote/.test(erro.message),
    'notas: recusa citação ausente');
  assert.throws(() => def.validar(escopo.map((l) => (l.attrs?.id === 'study-note-note' ? {...l, attrs: {...l.attrs, value: ''}} : l)), {lado: 'fiel', todas}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /study-note-note/.test(erro.message),
    'notas: recusa observação vazia');
  assert.throws(() => def.validar(escopo.filter((l) => l.attrs?.id !== 'study-note-kind'), {lado: 'fiel', todas}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /study-note-kind/.test(erro.message),
    'notas: recusa seletor de tipo ausente');
  assert.throws(() => def.validar(escopo.map((l) => (l.attrs?.id === 'study-note-save' ? {...l, texto: 'Salvar'} : l)), {lado: 'fiel', todas}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /Salvar anotação/.test(erro.message),
    'notas: recusa botão Salvar anotação ausente');
  assert.throws(() => def.validar(escopo.filter((l) => l.texto !== NOTE_2), {lado: 'fiel', todas}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && erro.message.includes(NOTE_2),
    'notas: recusa observação do segundo cartão ausente');
  const comB7 = [...todas, linha('body>header', 'span', 'Simulado sintético B.7', {})];
  assert.throws(() => def.validar(escopo, {lado: 'porte', todas: comB7}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /B\.7/.test(erro.message),
    'notas: recusa marcador B.7 no despejo completo');
  const comCaderno1 = todas.map((l) => (l.attrs?.id === 'review-count' ? {...l, texto: '1'} : l));
  assert.throws(() => def.validar(escopo, {lado: 'fiel', todas: comCaderno1}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /Caderno/.test(erro.message),
    'notas: recusa selo Caderno 1 no despejo completo');
});

test('validador phone-stopped: aceita o popover parado e recusa estado vivo, ausência e marcadores B.7', () => {
  const def = TELAS['phone-stopped'];
  assert.ok(def, 'tela phone-stopped ausente');
  const escopo = linhasPhoneStopped();
  const todas = [...linhasCabecalhoVazio(), ...escopo];
  def.validar(escopo, {lado: 'fiel', todas});
  def.validar(escopo, {lado: 'porte'});
  assert.throws(() => def.validar(escopo.filter((l) => l.attrs?.id !== 'phone-restart'), {lado: 'fiel', todas}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /phone-restart/.test(erro.message),
    'phone-stopped: recusa botão Ligar de novo ausente');
  assert.throws(() => def.validar(escopo.filter((l) => l.attrs?.id !== 'phone-state'), {lado: 'fiel', todas}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /phone-state/.test(erro.message),
    'phone-stopped: recusa texto de estado ausente');
  assert.throws(() => def.validar(escopo.map((l) => (l.attrs?.id === 'phone-state' ? {...l, texto: TEXTO_ESTADO_PHONE.waiting} : l)), {lado: 'porte', todas}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && erro.message.includes(TEXTO_ESTADO_PHONE.stopped),
    'phone-stopped: recusa texto do estado waiting');
  assert.throws(() => def.validar([...escopo, linha('x', 'div', '', {id: 'phone-qr'})], {lado: 'fiel', todas}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /phone-qr/.test(erro.message),
    'phone-stopped: recusa QR no estado desligado');
  const comB7 = [...todas, linha('body>header', 'span', 'Simulado sintético B.7', {})];
  assert.throws(() => def.validar(escopo, {lado: 'porte', todas: comB7}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /B\.7/.test(erro.message),
    'phone-stopped: recusa marcador B.7 no despejo completo');
  const comAgora = [...todas, linha('body>header>div>button>span', 'span', '· agora: Fazer a lista 1 de exercícios', {})];
  assert.throws(() => def.validar(escopo, {lado: 'fiel', todas: comAgora}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /agora/.test(erro.message),
    'phone-stopped: recusa Plano · agora no despejo completo');
  const comCaderno1 = todas.map((l) => (l.attrs?.id === 'review-count' ? {...l, texto: '1'} : l));
  assert.throws(() => def.validar(escopo, {lado: 'fiel', todas: comCaderno1}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /Caderno/.test(erro.message),
    'phone-stopped: recusa selo Caderno 1 no despejo completo');
});
