// @ts-check
/* B.11 export-where (DECISÃO nº 1 das capturas-porte): a semente de mesa
   limpa do harness de captura. A fiel e o porte nascem com plano vazio e
   Caderno zerado (o shim não semeia mais Plano nem Caderno). A semente
   limpa do harness ocupa as lojas com o que renderiza limpo: plano todo
   marcado (sem "agora") e revisão vencendo só no futuro (due 0 hoje), com o
   id sha1(keySource) que o núcleo gerado assina — o mesmo formato que a
   1.5.3 grava. O default da pasta do diálogo em si é provado em cargo
   (`pasta_sugerida_exportacao_espelha_a_fiel` em janela.rs). */
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import reviewschedule from '../casca-real/src/generated/reviewschedule.core.js';
import {currentTaskId, sanitizeStudyPlan} from '../casca-real/src/study/study-plan.mjs';
import {planoLimpo, escreverSementeMesaLimpa} from '../scripts/semente-estado-travado.mjs';
import {modoDeProvaAceito} from './apoio-modos-prova.mjs';

const dirLimpo = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-exportwhere-'));
after(() => fs.rmSync(dirLimpo, {recursive: true, force: true}));

test('plano limpo: tem tarefas e nenhuma é o agora', () => {
  const plano = planoLimpo();
  /* O plano do harness tem tarefa marcada e nada em andamento. */
  assert.equal(plano.tasks.length, 1);
  assert.equal(plano.tasks[0].done, true);
  /* O gatilho `Plano · agora: …` lê o "agora" do núcleo fiel: todo marcado
     não tem agora, e o saneador do renderer mantém a tarefa. */
  assert.equal(currentTaskId(plano), '');
  const saneado = sanitizeStudyPlan(plano);
  assert.equal(saneado.tasks.length, 1);
  assert.equal(currentTaskId(saneado), '');
});

test('revisão limpa: item único vencendo no futuro, id do núcleo gerado', () => {
  const marcos = escreverSementeMesaLimpa(dirLimpo);
  assert.ok(marcos.due > marcos.hoje, `due ${marcos.due} esperado > hoje ${marcos.hoje}`);
  assert.equal(marcos.due - marcos.hoje, 30);
  const review = JSON.parse(fs.readFileSync(path.join(dirLimpo, 'review.json'), 'utf8'));
  const agenda = JSON.parse(fs.readFileSync(path.join(dirLimpo, 'review-schedule.json'), 'utf8'));
  const itensReview = review['curso-b1'];
  const itensAgenda = agenda.courses['curso-b1'].items;
  assert.equal(itensReview.length, 1, 'loja da semente de mesa limpa tem um único item');
  assert.equal(itensAgenda.length, 1);
  const item = itensAgenda[0];
  assert.equal(item.due, marcos.due);
  assert.equal(item.active, true);
  assert.ok(item.due > marcos.hoje, 'due futuro: summary.due de hoje fica 0, selo some');
  /* O id é o sha1(keySource(pergunta, nome, página, caminho, exercício))
     do núcleo gerado — o mesmo que a 1.5.3 assina e o sync reconhece. */
  const idEsperado = createHash('sha1')
    .update(String(reviewschedule.keySource(item.question, 'sintetico.pdf', 2, '', '')))
    .digest('hex').slice(0, 16);
  assert.equal(item.id, idEsperado);
  assert.equal(itensReview[0].question, item.question);
});

test('a sonda exportpend está na allowlist Rust e no artefato da casca', () => {
  assert.ok(modoDeProvaAceito('exportpend'), 'lado_prova_de aceita exportpend');
  const cascaHtml = fs.readFileSync(new URL('../casca.html', import.meta.url), 'utf8');
  assert.match(cascaHtml, /sondaExportPend/, 'bloco embutido carrega a sonda de exportar');
  assert.match(cascaHtml, /guarda sintetica visivel=/, 'sonda guarda a matéria sintética antes de clicar');
  /* Sem sombreamento: o despachante roteia exportpend à função
     dedicada; um segundo ramo inline em sondarProvaLateral seria
     código morto (foi o caso até 13/12). */
  const shim = fs.readFileSync(new URL('../casca-real/shim-boot.mjs', import.meta.url), 'utf8');
  assert.equal((shim.match(/modo === 'exportpend'/g) || []).length, 1, 'exportpend tem um só despachante');
  assert.match(shim, /if \(modo === 'exportpend'\) await sondarProvaExportPend\(\);/, 'despachante chama sondarProvaExportPend');
});
