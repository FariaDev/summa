// @ts-check
/* Recaptura do Plano de estudo e das revisões agendadas sem semente B.7
   (item 7 do plano-14): a semente travada `recaptura` dos presets
   plano-congelado/plano-congelado-vazio monta plano sem tarefa pendente
   (gatilho só "Plano", sem `· agora`), notas/prova sem B.7 e revisões
   agendadas com 2 para hoje/4 no Caderno (sem `Caderno 1`); as telas
   plano-estudo, plano-vazio e revisoes do par-tela têm o mesmo hash nos dois
   lados e validadores que aceitam o despejo esperado e recusam ausências ou
   marcadores B.7. Não abre o app nem roda captura. */
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  INSTANTE_CONGELADO_MS, conferirEstadoTravado, montarEstadoTravado,
} from '../scripts/semente-estado-travado.mjs';
import {TELAS} from '../scripts/par-telas/index.mjs';

const TELAS_PLANO = ['plano-estudo', 'plano-vazio', 'revisoes'];
const TAREFAS = ['Ler a introdução do capítulo', 'Fazer a lista 1 de exercícios', 'Revisar as anotações da aula'];
const NOTAS = 'Revisar a lista 1 antes da prova.';
const PROVA = 'Prova de cálculo';
const PERGUNTAS = [
  {question: 'O que diz o teorema do valor intermediário?', dias: -1},
  {question: 'Qual é a derivada de x^3?', dias: 0},
  {question: 'Quando uma matriz é invertível?', dias: 1},
  {question: 'O que é uma série convergente?', dias: 3},
];
const MARCADORES_B7 = [/·\s*agora/, /B\.7/, /Simulado sintético/, /Plano sintético/,
  /Fazer o exercício 1\.2|Revisar limites e continuidade/, /semente-b7/i];
const require = createRequire(import.meta.url);
const estatisticasFiel = require('../casca-real/src/study-data/statistics.cjs');

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'plano-recaptura-'));
  try {
    return usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

function lerJson(caminho) {
  return JSON.parse(readFileSync(caminho, 'utf8'));
}

function diaLocalMs(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function diaLocalDeSegundos(segundos) {
  const d = new Date(segundos * 1000);
  return Number.parseInt(`${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`, 10);
}

function hojeCongelado() {
  const d = new Date(INSTANTE_CONGELADO_MS);
  const local = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
  return Math.trunc(local);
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

test('definicoes: plano-estudo, plano-vazio e revisoes existem com estado, escopo, fluxo, porte e validadores', () => {
  for (const nome of TELAS_PLANO) {
    const def = TELAS[nome];
    assert.ok(def, `${nome}: tela ausente em scripts/par-telas/index.mjs; esperado definicao registrada`);
    assert.equal(def.id, nome, `${nome}: id`);
    assert.equal(def.estado, nome === 'plano-vazio' ? 'plano-congelado-vazio' : 'plano-congelado', `${nome}: estado`);
    assert.equal(def.escopo?.descricao, nome === 'revisoes' ? '#review-bar + #review-view' : '#study-plan-menu', `${nome}: escopo`);
    assert.equal(typeof def.fiel, 'function', `${nome}: fluxo fiel`);
    assert.ok(Array.isArray(def.porte?.ops), `${nome}: porte.ops`);
    assert.ok(!def.porte.ops.includes('moveabs'), `${nome}: o runner move o ponteiro no fim`);
    for (let i = 0; i < def.porte.ops.length; i++) {
      if (def.porte.ops[i] !== 'wait') continue;
      const ms = Number(def.porte.ops[i + 1]);
      assert.ok(Number.isFinite(ms) && ms > 0 && ms <= 2000, `${nome}: pausa ${def.porte.ops[i + 1]} ms; esperado ate 2000 ms`);
    }
    assert.equal(typeof def.validar, 'function', `${nome}: validar`);
    assert.throws(() => def.validar([], {lado: 'fiel'}), (erro) => {
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      return true;
    }, `${nome}: validar recusa despejo vazio nomeando recebido/esperado`);
  }
});

test('semente recaptura: mesmo hash nos dois lados nos dois temas, plano sem B.7 e revisoes agendadas 2 para hoje/4 no Caderno', () => {
  for (const nome of TELAS_PLANO) {
    for (const tema of ['claro', 'escuro']) {
      comBase((base) => {
        const {fiel, porte} = montarPar(base, nome, tema);
        conferirPar(nome, fiel, porte);
        for (const [lado, montado] of [['fiel', fiel], ['porte', porte]]) {
          const estado = montado.estado;
          const plano = estado.studyPlan;
          assert.ok(plano && Array.isArray(plano.tasks), `${nome} (${lado}): studyPlan.tasks`);
          if (nome === 'plano-vazio') {
            assert.deepEqual(plano.tasks, [], `${nome} (${lado}): plano vazio sem tarefas`);
            assert.equal(plano.notes, '', `${nome} (${lado}): plano vazio sem notas`);
            assert.deepEqual(plano.exams, [], `${nome} (${lado}): plano vazio sem provas`);
          } else {
            assert.deepEqual(plano.tasks.map((t) => t.text), TAREFAS, `${nome} (${lado}): tarefas sinteticas`);
            assert.equal(plano.tasks.every((t) => t.done === true), true,
              `${nome} (${lado}): tarefas feitas (sem pendente nao ha Plano · agora)`);
            assert.equal(plano.notes, NOTAS, `${nome} (${lado}): notas`);
            assert.equal(plano.exams.length, 1, `${nome} (${lado}): uma prova`);
            assert.equal(plano.exams[0].name, PROVA, `${nome} (${lado}): nome da prova`);
            assert.equal(plano.exams[0].date, diaLocalMs(INSTANTE_CONGELADO_MS + 3 * 24 * 60 * 60 * 1000),
              `${nome} (${lado}): data da prova em +3 dias do instante`);
          }
          const hoje = hojeCongelado();
          const agenda = estado.reviewSchedule?.courses?.['curso-b1']?.items;
          assert.ok(Array.isArray(agenda) && agenda.length === 4, `${nome} (${lado}): agenda com 4 itens`);
          assert.deepEqual(agenda.map((i) => i.question), PERGUNTAS.map((p) => p.question), `${nome} (${lado}): perguntas`);
          assert.deepEqual(agenda.map((i) => i.due), PERGUNTAS.map((p) => hoje + p.dias), `${nome} (${lado}): due -1/0/+1/+3`);
          assert.equal(agenda.filter((i) => i.due <= hoje).length, 2, `${nome} (${lado}): 2 para hoje`);
          const review = estado.review?.['curso-b1'];
          assert.ok(Array.isArray(review) && review.length === 4, `${nome} (${lado}): review.json com 4 itens`);
          const arquivoEstado = lado === 'fiel' ? path.join(montado.raiz, 'desk.json') : path.join(montado.raiz, 'estado.json');
          assert.equal(lerJson(arquivoEstado).theme, tema === 'escuro' ? 'dark' : 'light', `${nome} (${lado}): tema`);
          const stats = lado === 'fiel'
            ? path.join(montado.raiz, 'study-stats.json')
            : path.join(montado.raiz, 'estudo', 'study-stats.json');
          assert.equal(existsSync(stats), true, `${nome} (${lado}): recebido sem study-stats.json; esperado stats congelado (hash estavel pos-boot)`);
          assert.ok(lerJson(stats).prompts.every((p) => p.id.startsWith('semente-estudo-')),
            `${nome} (${lado}): ids dos prompts sem B.7`);
          const arquivos = [
            arquivoEstado, path.join(montado.raiz, 'config.json'),
            path.join(montado.raiz, 'estudo', 'review.json'), path.join(montado.raiz, 'estudo', 'review-schedule.json'),
            path.join(montado.raiz, 'estudo', 'study-stats.json'),
            path.join(montado.raiz, 'review.json'), path.join(montado.raiz, 'review-schedule.json'),
            stats, path.join(montado.raiz, 'janela-limites.json'),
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

test('semente recaptura: tema e instante mudam o hash; plano-congelado sem recaptura continua com a semente antiga', () => {
  comBase((base) => {
    const claro = montarEstadoTravado('plano-congelado', {recaptura: true, lado: 'fiel', raiz: path.join(base, 'claro'), tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS});
    const escuro = montarEstadoTravado('plano-congelado', {recaptura: true, lado: 'fiel', raiz: path.join(base, 'escuro'), tema: 'escuro', instanteMs: INSTANTE_CONGELADO_MS});
    const outroInstante = montarEstadoTravado('plano-congelado', {recaptura: true, lado: 'fiel', raiz: path.join(base, 'outro'), tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS + 24 * 60 * 60 * 1000});
    assert.equal(claro.hash, escuro.hash, 'o hash da projecao independe do tema (como nos demais presets)');
    assert.equal(lerJson(path.join(claro.raiz, 'desk.json')).theme, 'light', 'tema claro no desk.json');
    assert.equal(lerJson(path.join(escuro.raiz, 'desk.json')).theme, 'dark', 'tema escuro no desk.json');
    assert.notEqual(claro.hash, outroInstante.hash, 'outro instante muda o hash');
    const antigo = montarEstadoTravado('plano-congelado', {lado: 'fiel', raiz: path.join(base, 'antigo'), tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS});
    assert.equal(antigo.estado.studyPlan.exams[0].name, 'Simulado sintético B.7', 'preset sem recaptura mantem a semente antiga');
    assert.equal(antigo.estado.reviewSchedule.courses['curso-b1'].items[0].question, 'O que o teorema garante?',
      'preset sem recaptura mantem a revisao antiga');
    assert.ok(lerJson(path.join(antigo.raiz, 'study-stats.json')).prompts.every((p) => p.id.startsWith('semente-b7-')),
      'preset sem recaptura mantem os ids antigos');
  });
});

test('semente recaptura: show do boot grava meta.frozen:false e o estado continua conferindo nos dois lados', () => {
  for (const nome of ['plano-estudo', 'plano-vazio', 'revisoes']) {
    comBase((base) => {
      const {fiel, porte} = montarPar(base, nome, 'claro');
      estatisticasFiel.recordLifecycle(fiel.raiz, {
        id: '11111111-1111-4111-8111-111111111111', at: INSTANTE_CONGELADO_MS, kind: 'show',
      });
      const statsFiel = lerJson(path.join(fiel.raiz, 'study-stats.json'));
      assert.equal(statsFiel.meta.frozen, false, `${nome} (fiel): show grava meta.frozen:false`);
      const cf = conferirEstadoTravado({nome: fiel.nome, lado: 'fiel', raiz: fiel.raiz, hashDeclarado: fiel.hash});
      assert.equal(cf.ok, true, `${nome} (fiel): confere depois do show (${cf.divergencias.join('; ')})`);
      const statsPorte = path.join(porte.raiz, 'estudo', 'study-stats.json');
      const bruto = lerJson(statsPorte);
      bruto.meta.frozen = false;
      bruto.meta.lifecycle = {kind: 'show', at: INSTANTE_CONGELADO_MS};
      bruto.meta.boot = {id: '22222222-2222-4222-8222-222222222222', at: INSTANTE_CONGELADO_MS};
      bruto.meta.seen.push('22222222-2222-4222-8222-222222222222');
      writeFileSync(statsPorte, `${JSON.stringify(bruto, null, 1)}\n`);
      const cp = conferirEstadoTravado({nome: porte.nome, lado: 'porte', raiz: porte.raiz, hashDeclarado: porte.hash});
      assert.equal(cp.ok, true, `${nome} (porte): confere depois do show (${cp.divergencias.join('; ')})`);
      assert.equal(cf.hash, cp.hash, `${nome}: hash fiel x porte se mantem depois do show`);
    });
  }
});

function linha(caminho, tag, texto, attrs = {}) {
  return {caminho, tag, texto, attrs};
}

function linhasCabecalho() {
  const base = 'body>header:nth-of-type(1)>div:nth-of-type(1)';
  const plano = `${base}>div:nth-of-type(3)`;
  return [
    linha(`${base}>div:nth-of-type(2)`, 'div', '', {id: 'course-tabs', role: 'tablist', 'aria-label': 'Matérias'}),
    linha(`${base}>div:nth-of-type(2)>button:nth-of-type(4)`, 'button', 'Caderno', {id: 'review-tab', role: 'tab', 'aria-label': 'Abrir o Caderno de revisão — 2 itens', title: 'Abrir o Caderno de revisão — 2 itens'}),
    linha(`${base}>div:nth-of-type(2)>button:nth-of-type(4)>span:nth-of-type(1)`, 'span', '2', {id: 'review-count'}),
    linha(plano, 'div', '', {id: 'study-plan-menu'}),
    linha(`${plano}>button:nth-of-type(1)`, 'button', '', {}),
    linha(`${plano}>button:nth-of-type(1)>span:nth-of-type(2)`, 'span', 'Plano', {}),
  ];
}

function linhasPlano(cena = 'normal') {
  const menu = 'body>header:nth-of-type(1)>div:nth-of-type(1)>div:nth-of-type(3)';
  const pop = `${menu}>div:nth-of-type(1)`;
  const comuns = [
    linha(menu, 'div', '', {id: 'study-plan-menu'}),
    linha(`${menu}>button:nth-of-type(1)`, 'button', '', {title: 'Plano de estudo'}),
    linha(`${menu}>button:nth-of-type(1)>span:nth-of-type(2)`, 'span', 'Plano', {}),
    linha(pop, 'div', '', {id: 'study-plan-pop', role: 'dialog', 'aria-label': 'Plano de estudo'}),
    linha(`${pop}>div:nth-of-type(1)`, 'div', '', {}),
    linha(`${pop}>div:nth-of-type(1)>span:nth-of-type(1)`, 'span', 'Plano de estudo', {}),
  ];
  if (cena === 'vazio') {
    return [
      ...comuns,
      linha(`${pop}>div:nth-of-type(2)`, 'div', '', {}),
      linha(`${pop}>p:nth-of-type(1)`, 'p', 'Escreva o que você vai estudar agora.', {}),
      linha(`${pop}>button:nth-of-type(1)`, 'button', 'Nova tarefa', {}),
      linha(`${pop}>div:nth-of-type(3)`, 'div', '', {}),
      linha(`${pop}>div:nth-of-type(3)>label:nth-of-type(1)`, 'label', 'Observações', {}),
      linha(`${pop}>div:nth-of-type(3)>textarea:nth-of-type(1)`, 'textarea', '', {id: 'study-plan-notes', 'aria-label': 'Observações', value: ''}),
      linha(`${pop}>section:nth-of-type(1)`, 'section', '', {'aria-labelledby': 'study-plan-exams-title'}),
      linha(`${pop}>section:nth-of-type(1)>h3:nth-of-type(1)`, 'h3', 'Provas', {id: 'study-plan-exams-title'}),
      linha(`${pop}>section:nth-of-type(1)>button:nth-of-type(1)`, 'button', 'Adicionar prova', {}),
    ];
  }
  const linhas = [
    ...comuns,
    linha(`${pop}>div:nth-of-type(1)>span:nth-of-type(2)`, 'span', '3 de 3', {}),
    linha(`${pop}>div:nth-of-type(2)`, 'div', '', {}),
  ];
  TAREFAS.forEach((texto, i) => {
    const n = i + 1;
    linhas.push(
      linha(`${pop}>div:nth-of-type(2)>div:nth-of-type(${n})`, 'div', '', {}),
      linha(`${pop}>div:nth-of-type(2)>div:nth-of-type(${n})>input:nth-of-type(1)`, 'input', '', {'aria-label': 'Feita', value: 'on'}),
      linha(`${pop}>div:nth-of-type(2)>div:nth-of-type(${n})>div:nth-of-type(1)>textarea:nth-of-type(1)`, 'textarea', '', {'aria-label': 'Tarefa', value: texto}),
    );
  });
  linhas.push(
    linha(`${pop}>button:nth-of-type(1)`, 'button', 'Nova tarefa', {}),
    linha(`${pop}>div:nth-of-type(3)`, 'div', '', {}),
    linha(`${pop}>div:nth-of-type(3)>label:nth-of-type(1)`, 'label', 'Observações', {}),
    linha(`${pop}>div:nth-of-type(3)>textarea:nth-of-type(1)`, 'textarea', '', {id: 'study-plan-notes', 'aria-label': 'Observações', value: NOTAS}),
    linha(`${pop}>section:nth-of-type(1)`, 'section', '', {'aria-labelledby': 'study-plan-exams-title'}),
    linha(`${pop}>section:nth-of-type(1)>h3:nth-of-type(1)`, 'h3', 'Provas', {id: 'study-plan-exams-title'}),
    linha(`${pop}>section:nth-of-type(1)>ul:nth-of-type(1)`, 'ul', '', {}),
    linha(`${pop}>section:nth-of-type(1)>ul:nth-of-type(1)>li:nth-of-type(1)`, 'li', '', {}),
    linha(`${pop}>section:nth-of-type(1)>ul:nth-of-type(1)>li:nth-of-type(1)>span:nth-of-type(1)`, 'span', PROVA, {}),
    linha(`${pop}>section:nth-of-type(1)>ul:nth-of-type(1)>li:nth-of-type(1)>time:nth-of-type(1)`, 'time', '17/12/2026', {}),
    linha(`${pop}>section:nth-of-type(1)>ul:nth-of-type(1)>li:nth-of-type(1)>div:nth-of-type(1)>button:nth-of-type(1)`, 'button', 'Montar plano para a prova', {}),
    linha(`${pop}>section:nth-of-type(1)>ul:nth-of-type(1)>li:nth-of-type(1)>div:nth-of-type(1)>button:nth-of-type(2)`, 'button', 'Pedir simulado', {}),
    linha(`${pop}>section:nth-of-type(1)>ul:nth-of-type(1)>li:nth-of-type(1)>div:nth-of-type(1)>button:nth-of-type(3)`, 'button', 'Rodada sem dicas', {}),
    linha(`${pop}>section:nth-of-type(1)>button:nth-of-type(1)`, 'button', 'Adicionar prova', {}),
  );
  return linhas;
}

function linhasRevisoes() {
  const pai = 'body>main:nth-of-type(1)>section:nth-of-type(2)';
  const barra = `${pai}>div:nth-of-type(3)`;
  const visao = `${pai}>div:nth-of-type(4)`;
  const hoje = `${visao}>section:nth-of-type(1)`;
  const lista = `${visao}>aside:nth-of-type(1)`;
  return [
    linha(pai, 'section', '', {id: 'references', 'aria-label': 'Referências de estudo'}),
    linha(barra, 'div', '', {id: 'review-bar'}),
    linha(`${barra}>div:nth-of-type(1)>h2:nth-of-type(1)`, 'h2', 'Caderno de revisão', {}),
    linha(`${barra}>div:nth-of-type(1)>span:nth-of-type(1)`, 'span', 'Estudo (B.1)', {}),
    linha(`${barra}>div:nth-of-type(1)>span:nth-of-type(2)`, 'span', '2 para hoje · 4 no Caderno', {}),
    linha(`${barra}>div:nth-of-type(1)>div:nth-of-type(1)>button:nth-of-type(1)`, 'button', 'Revisão', {}),
    linha(`${barra}>div:nth-of-type(1)>div:nth-of-type(1)>button:nth-of-type(1)>span:nth-of-type(1)`, 'span', '2', {}),
    linha(`${barra}>div:nth-of-type(1)>div:nth-of-type(1)>button:nth-of-type(2)`, 'button', 'Notas', {}),
    linha(`${barra}>div:nth-of-type(1)>button:nth-of-type(1)`, 'button', 'Fechar o Caderno', {'aria-label': 'Fechar o Caderno', title: 'Fechar o Caderno'}),
    linha(visao, 'div', '', {id: 'review-view'}),
    linha(hoje, 'section', '', {id: 'review-today', 'aria-label': 'Revisar hoje'}),
    linha(`${hoje}>div:nth-of-type(1)>span:nth-of-type(1)`, 'span', 'Para hoje', {}),
    linha(`${hoje}>div:nth-of-type(1)>span:nth-of-type(2)`, 'span', '1 de 2', {}),
    linha(`${hoje}>article:nth-of-type(1)>h3:nth-of-type(1)`, 'h3', PERGUNTAS[0].question, {}),
    linha(`${hoje}>article:nth-of-type(1)>div:nth-of-type(1)>button:nth-of-type(1)`, 'button', 'Tentar de novo', {'aria-label': 'Tentar de novo com o tutor', title: 'Tentar de novo com o tutor'}),
    linha(`${hoje}>article:nth-of-type(1)>div:nth-of-type(1)>button:nth-of-type(2)`, 'button', 'Pedir um parecido', {'aria-label': 'Pedir um exercício semelhante com outros números'}),
    linha(`${hoje}>article:nth-of-type(1)>div:nth-of-type(1)>button:nth-of-type(3)`, 'button', 'Editar', {'aria-label': 'Editar o item do Caderno'}),
    linha(`${hoje}>article:nth-of-type(1)>div:nth-of-type(1)>button:nth-of-type(4)`, 'button', 'Remover', {'aria-label': 'Remover o item do Caderno'}),
    linha(`${hoje}>div:nth-of-type(2)`, 'div', '', {'aria-label': 'Como foi?'}),
    linha(`${hoje}>div:nth-of-type(2)>span:nth-of-type(1)`, 'span', 'Como foi?', {}),
    linha(`${hoje}>div:nth-of-type(2)>button:nth-of-type(1)`, 'button', 'Errei', {title: 'marcar como errei'}),
    linha(`${hoje}>div:nth-of-type(2)>button:nth-of-type(1)>span:nth-of-type(2)`, 'span', 'Volta amanhã', {}),
    linha(`${hoje}>div:nth-of-type(2)>button:nth-of-type(2)`, 'button', 'Difícil', {title: 'marcar como difícil'}),
    linha(`${hoje}>div:nth-of-type(2)>button:nth-of-type(2)>span:nth-of-type(2)`, 'span', 'Volta amanhã', {}),
    linha(`${hoje}>div:nth-of-type(2)>button:nth-of-type(3)`, 'button', 'Bom', {title: 'marcar como bom'}),
    linha(`${hoje}>div:nth-of-type(2)>button:nth-of-type(3)>span:nth-of-type(2)`, 'span', 'Volta em 2 dias', {}),
    linha(`${hoje}>div:nth-of-type(2)>button:nth-of-type(4)`, 'button', 'Fácil', {title: 'marcar como fácil'}),
    linha(`${hoje}>div:nth-of-type(2)>button:nth-of-type(4)>span:nth-of-type(2)`, 'span', 'Volta em 3 dias', {}),
    linha(lista, 'aside', '', {id: 'review-list', 'aria-label': 'Todos os itens'}),
    linha(`${lista}>div:nth-of-type(1)>h3:nth-of-type(1)`, 'h3', 'Todos os itens', {}),
    linha(`${lista}>div:nth-of-type(1)>span:nth-of-type(1)`, 'span', '4', {}),
    linha(`${lista}>div:nth-of-type(2)>div:nth-of-type(1)>h4:nth-of-type(1)`, 'h4', 'Vence hoje', {}),
    linha(`${lista}>div:nth-of-type(2)>div:nth-of-type(1)>button:nth-of-type(1)>span:nth-of-type(1)`, 'span', PERGUNTAS[0].question, {}),
    linha(`${lista}>div:nth-of-type(2)>div:nth-of-type(1)>button:nth-of-type(2)>span:nth-of-type(1)`, 'span', PERGUNTAS[1].question, {}),
    linha(`${lista}>div:nth-of-type(2)>div:nth-of-type(2)>h4:nth-of-type(1)`, 'h4', 'Próximos', {}),
    linha(`${lista}>div:nth-of-type(2)>div:nth-of-type(2)>button:nth-of-type(1)>span:nth-of-type(1)`, 'span', PERGUNTAS[2].question, {}),
    linha(`${lista}>div:nth-of-type(2)>div:nth-of-type(2)>button:nth-of-type(1)>span:nth-of-type(3)`, 'span', 'amanhã', {}),
    linha(`${lista}>div:nth-of-type(2)>div:nth-of-type(2)>button:nth-of-type(2)>span:nth-of-type(1)`, 'span', PERGUNTAS[3].question, {}),
    linha(`${lista}>div:nth-of-type(2)>div:nth-of-type(2)>button:nth-of-type(2)>span:nth-of-type(3)`, 'span', 'em 3 dias', {}),
  ];
}

test('fiel plano-estudo: congela new Date() antes de abrir Caderno/Plano para as ofertas da prova aparecerem', async () => {
  const def = TELAS['plano-estudo'];
  assert.ok(def, 'tela plano-estudo ausente');
  const chamadas = [];
  const cdp = {
    async avaliar(script) {
      chamadas.push(String(script));
      if (String(script).includes('window.__summaParTelaDataFixa')) return INSTANTE_CONGELADO_MS;
      return {x: 10, y: 10, w: 20, h: 20};
    },
    async enviar() {},
    async esperar() {},
  };
  await def.fiel({cdp, aguardar: async () => {}});
  assert.ok(chamadas.length > 0, 'fiel chamou cdp.avaliar');
  assert.match(chamadas[0], /window\.__summaParTelaDataFixa/,
    'primeira avaliacao congela new Date() (examOfferDays compara com o dia real; 1.5.3 study-plan-view.mjs:171,192)');
  assert.ok(chamadas.slice(1).some((script) => script.includes('review-tab')), 'abre o Caderno depois de congelar a data');
});

test('validador plano-estudo: aceita o popover da semente e recusa ausencias, gatilho com agora e marcadores B.7', () => {
  const def = TELAS['plano-estudo'];
  assert.ok(def, 'tela plano-estudo ausente');
  const escopo = linhasPlano('normal');
  const todas = [...linhasCabecalho(), ...escopo];
  def.validar(escopo, {lado: 'fiel', todas});
  def.validar(escopo, {lado: 'porte'});
  assert.throws(() => def.validar(escopo.filter((l) => l.attrs?.['aria-label'] !== 'Tarefa' || l.attrs?.value !== TAREFAS[1]), {lado: 'fiel', todas}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && erro.message.includes(TAREFAS[1]),
    'plano-estudo: recusa tarefa ausente');
  assert.throws(() => def.validar(escopo.filter((l) => l.attrs?.id !== 'study-plan-notes'), {lado: 'fiel', todas}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /study-plan-notes/.test(erro.message),
    'plano-estudo: recusa notas ausentes');
  assert.throws(() => def.validar(escopo.filter((l) => l.texto !== PROVA), {lado: 'fiel', todas}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && erro.message.includes(PROVA),
    'plano-estudo: recusa prova ausente');
  const comAgora = [...todas.map((l) => (l.texto === 'Plano' && l.tag === 'span' ? {...l, texto: 'Plano'} : l)),
    linha('body>header:nth-of-type(1)>div:nth-of-type(1)>div:nth-of-type(3)>button:nth-of-type(1)>span:nth-of-type(3)', 'span', '· agora: Fazer o exercício 1.2 (f(3))', {})];
  assert.throws(() => def.validar(escopo, {lado: 'fiel', todas: comAgora}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /B\.7|agora/.test(erro.message),
    'plano-estudo: recusa gatilho Plano · agora');
  const comB7 = [...todas, linha('body>header', 'span', 'Simulado sintético B.7', {})];
  assert.throws(() => def.validar(escopo, {lado: 'porte', todas: comB7}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /B\.7/.test(erro.message),
    'plano-estudo: recusa marcador B.7 no despejo completo');
  const comCaderno1 = todas.map((l) => (l.attrs?.id === 'review-count' ? {...l, texto: '1'} : l));
  assert.throws(() => def.validar(escopo, {lado: 'fiel', todas: comCaderno1}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /Caderno/.test(erro.message),
    'plano-estudo: recusa selo Caderno 1');
});

test('validador plano-vazio: aceita o convite .study-plan-empty e recusa tarefas, prova, notas ou marcadores B.7', () => {
  const def = TELAS['plano-vazio'];
  assert.ok(def, 'tela plano-vazio ausente');
  const escopo = linhasPlano('vazio');
  const todas = [...linhasCabecalho(), ...escopo];
  def.validar(escopo, {lado: 'fiel', todas});
  def.validar(escopo, {lado: 'porte'});
  assert.throws(() => def.validar(escopo.filter((l) => l.texto !== 'Escreva o que você vai estudar agora.'), {lado: 'fiel', todas}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /Escreva o que você vai estudar agora/.test(erro.message),
    'plano-vazio: recusa convite ausente');
  assert.throws(() => def.validar(escopo.filter((l) => l.attrs?.id !== 'study-plan-notes'), {lado: 'fiel', todas}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /study-plan-notes/.test(erro.message),
    'plano-vazio: recusa campo de notas ausente');
  const comTarefa = [...escopo, linha('body>header:nth-of-type(1)>div:nth-of-type(1)>div:nth-of-type(3)>div:nth-of-type(1)>div:nth-of-type(2)>div:nth-of-type(1)', 'div', '', {}),
    linha('body>header:nth-of-type(1)>div:nth-of-type(1)>div:nth-of-type(3)>div:nth-of-type(1)>div:nth-of-type(2)>div:nth-of-type(1)>textarea:nth-of-type(1)', 'textarea', '', {'aria-label': 'Tarefa', value: TAREFAS[0]})];
  assert.throws(() => def.validar(comTarefa, {lado: 'fiel', todas: [...linhasCabecalho(), ...comTarefa]}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /tarefa/i.test(erro.message),
    'plano-vazio: recusa tarefa no plano vazio');
  const comProva = [...todas, linha('body>header', 'span', 'Simulado sintético B.7', {})];
  assert.throws(() => def.validar(escopo, {lado: 'porte', todas: comProva}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /B\.7/.test(erro.message),
    'plano-vazio: recusa marcador B.7');
});

test('validador revisoes: aceita a visao geral/hoje/revisoes da semente e recusa ausencias, Caderno 1 e marcadores B.7', () => {
  const def = TELAS['revisoes'];
  assert.ok(def, 'tela revisoes ausente');
  const escopo = linhasRevisoes();
  const todas = [...linhasCabecalho(), ...escopo];
  def.validar(escopo, {lado: 'fiel', todas});
  def.validar(escopo, {lado: 'porte'});
  assert.throws(() => def.validar(escopo.filter((l) => l.attrs?.id !== 'review-list'), {lado: 'fiel', todas}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /review-list/.test(erro.message),
    'revisoes: recusa lista Todos os itens ausente');
  assert.throws(() => def.validar(escopo.filter((l) => l.attrs?.id !== 'review-today'), {lado: 'fiel', todas}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /review-today/.test(erro.message),
    'revisoes: recusa painel Para hoje ausente');
  assert.throws(() => def.validar(escopo.filter((l) => l.texto !== PERGUNTAS[3].question), {lado: 'fiel', todas}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && erro.message.includes(PERGUNTAS[3].question),
    'revisoes: recusa pergunta dos Proximos ausente');
  assert.throws(() => def.validar(escopo.filter((l) => l.texto !== 'em 3 dias'), {lado: 'fiel', todas}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /em 3 dias/.test(erro.message),
    'revisoes: recusa rotulo em 3 dias ausente');
  const comCaderno1 = todas.map((l) => (l.attrs?.id === 'review-count' ? {...l, texto: '1'} : l));
  assert.throws(() => def.validar(escopo, {lado: 'fiel', todas: comCaderno1}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /Caderno/.test(erro.message),
    'revisoes: recusa selo Caderno 1');
  const comB7 = [...todas, linha('body>header', 'span', 'Plano sintético da prova B.7.', {})];
  assert.throws(() => def.validar(escopo, {lado: 'porte', todas: comB7}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /B\.7/.test(erro.message),
    'revisoes: recusa marcador B.7');
  const comAgora = [...todas, linha('body>header>div>button>span', 'span', '· agora: ' + TAREFAS[0], {})];
  assert.throws(() => def.validar(escopo, {lado: 'fiel', todas: comAgora}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message) && /agora/.test(erro.message),
    'revisoes: recusa Plano · agora no despejo completo');
});
