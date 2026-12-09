import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deskJsonDaCena,
  indiceMarkdown,
  LARGURAS,
  nomeDaCaptura,
  parseCapturaArgs,
  planoDeCaptura,
  TEMAS,
  TELAS,
} from '../scripts/captura-consistencia-plano.mts';

/* A parte pura da varredura da #549: a lista de telas da issue, o produto
   telas × temas × larguras, os nomes `<tela>-<tema>-<largura>.png` e o índice
   que só lista (não julga) os controles vistos. O script que abre o Electron
   não entra aqui: nada de janela neste teste. */

const ESPERADAS = [
  'livre',
  'materia',
  'livros-biblioteca',
  'livros-leitor',
  'livros-tutor',
  'livros-quiz',
  'livros-prova',
  'plano',
  'quadro',
  'configuracoes-materias',
  'configuracoes-leitores',
  'configuracoes-abas',
  'configuracoes-mesa',
  'configuracoes-avisos',
  'configuracoes-pastas',
  'chat-lateral',
  'aviso-limite',
  'aviso-limite-lateral',
  'dialogo-cartao-revisao',
  'dialogo-adicionar-pdf',
  'primeira-abertura',
];

test('telas: a lista da issue, ids únicos e descrição de como chegar', () => {
  assert.deepEqual(TELAS.map((tela) => tela.id), ESPERADAS);
  assert.equal(new Set(TELAS.map((tela) => tela.id)).size, TELAS.length);
  for (const tela of TELAS) {
    assert.match(tela.id, /^[a-z][a-z0-9-]*$/, `${tela.id}: id fora do formato do arquivo`);
    assert.ok(tela.titulo.trim(), `${tela.id}: sem título`);
    assert.ok(tela.comoChegou.trim(), `${tela.id}: sem "como chegou"`);
  }
});

test('plano: cada tela × tema × largura, com nome único e formato fixo', () => {
  const plano = planoDeCaptura();
  assert.equal(plano.length, TELAS.length * TEMAS.length * LARGURAS.length);
  assert.deepEqual([...new Set(plano.map((item) => item.arquivo))].length, plano.length, 'arquivo repetido no plano');
  for (const tela of TELAS) {
    for (const largura of LARGURAS) {
      for (const tema of TEMAS) {
        const arquivo = `${tela.id}-${tema}-${largura}.png`;
        assert.match(arquivo, /^[a-z][a-z0-9-]*-(claro|escuro)-(900|1400)\.png$/);
        const item = plano.find((entrada) => entrada.tela.id === tela.id && entrada.tema === tema && entrada.largura === largura);
        assert.ok(item, `${tela.id}: falta a combinação ${tema}/${largura}`);
        assert.equal(item.arquivo, arquivo);
      }
    }
  }
});

test('nomeDaCaptura reprova tela, tema e largura fora do vocabulário', () => {
  assert.equal(nomeDaCaptura('livros-quiz', 'escuro', 1400), 'livros-quiz-escuro-1400.png');
  assert.throws(() => nomeDaCaptura('Livros Quiz', 'claro', 900), /tela inválida: "Livros Quiz"/);
  assert.throws(() => nomeDaCaptura('materia', 'auto', 900), /tema inválido: "auto"/);
  assert.throws(() => nomeDaCaptura('materia', 'claro', 1024), /largura inválida: "1024"/);
});

test('índice lista arquivo, como chegou e controles, e separa as não capturadas', () => {
  const md = indiceMarkdown(
    [{
      tela: TELAS[0],
      arquivos: ['livre-claro-900.png', 'livre-escuro-1400.png'],
      controles: ['button "Abrir PDF"', 'select "Matéria"'],
    }],
    [{id: 'quadro', motivo: 'a peça não abriu | sem iframe'}],
  );
  assert.match(md, /# Varredura de captura da #549/);
  assert.match(md, /\[livre-claro-900\.png\]\(livre-claro-900\.png\)/);
  assert.match(md, /\[livre-escuro-1400\.png\]\(livre-escuro-1400\.png\)/);
  assert.match(md, /button "Abrir PDF"/);
  assert.match(md, /select "Matéria"/);
  assert.match(md, /## Não capturadas/);
  assert.match(md, /\| quadro \| a peça não abriu \\\| sem iframe \|/);
  assert.doesNotMatch(md, /Nenhuma tela ficou de fora/);
});

test('índice sem falhas diz que nenhuma tela ficou de fora', () => {
  const md = indiceMarkdown([{tela: TELAS[0], arquivos: ['livre-claro-900.png'], controles: []}]);
  assert.match(md, /Nenhuma tela ficou de fora nesta rodada/);
});

test('parse: --out, --help e o -- do npm', () => {
  assert.deepEqual(parseCapturaArgs(['--out', '/tmp/549']), {out: '/tmp/549', help: false});
  assert.deepEqual(parseCapturaArgs(['--', '--out', '/tmp/549']), {out: '/tmp/549', help: false});
  assert.equal(parseCapturaArgs(['--help']).help, true);
  assert.equal(parseCapturaArgs(['-h']).help, true);
  assert.deepEqual(parseCapturaArgs([]), {out: '', help: false});
  assert.deepEqual(parseCapturaArgs(['--out']), {out: '', help: false});
});

test('cena: o Plano semeado mora nos dois espelhos que o persist grava', () => {
  const desk = deskJsonDaCena({runtime: '/tmp/r', curso: '/tmp/r/curso', apostila: '/tmp/r/curso/a.pdf', session: '/tmp/r/sessao.jsonl'});
  assert.deepEqual(desk.studyPlan, desk.courseStates.calc.studyPlan, 'o espelho do topo (lido no boot) e o da matéria são o mesmo plano');
  assert.deepEqual(desk.studyPlan.tasks.map((task) => task.text), ['Revisar limites', 'Lista 3']);
  assert.equal(desk.studyPlan.notes, 'Anotações de captura.');
  assert.deepEqual(desk.studyPlan.exams, [{id: 'e1', name: 'Prova de Cálculo', date: '2099-08-21'}]);
  assert.deepEqual(desk.courseStates.calc.pdfs, [{path: '/tmp/r/curso/a.pdf', page: 1, zoom: 1}]);
});
