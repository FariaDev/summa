// @ts-check
/* A conversa Livre que vira matéria, no caminho inteiro do porte. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {LIVRE, criarMesaSimulada, criarTela, desenhoDoB64} from './apoio-mesa-simulada.mjs';

async function naLivre() {
  const mesa = criarMesaSimulada();
  /** @type {any} */ const m = {mesa, pasta: '/iso/novas'};
  mesa.extras.casca_escolher = () => (m.pasta ? {caminho: m.pasta} : null);
  m.abrir = async () => {
    const janela = await mesa.abrirJanela();
    m.desk = () => janela.g.desk;
    m.tela = criarTela(mesa, janela);
    m.janela = janela;
    await mesa.esperar(m.tela.abrir());
  };
  m.salvar = (/** @type {string} */ draft) => mesa.esperar(m.desk().save({draft, theme: 'light', study: {}, pdfs: []}));
  m.promover = () => mesa.esperar(m.tela.trocarPor(async () => (await m.desk().freePromote({name: 'Óptica'})).data));
  await m.abrir();
  await mesa.esperar(m.tela.trocarCurso(LIVRE));
  return m;
}

test('cancelar a pasta da matéria nova não renomeia a conversa', async () => {
  const m = await naLivre();
  await m.mesa.esperar(m.desk().freeRename('Meu nome'));
  m.pasta = '';
  await m.mesa.esperar(m.desk().freePromote({name: 'Óptica'}));
  const {workspaces} = JSON.parse(m.mesa.disco.estadoJson).free;
  assert.deepEqual(Object.values(workspaces).map((/** @type {any} */ w) => w.title), ['Meu nome']);
});

test('diário da promoção que ficou no disco não devolve a matéria ao que era', async () => {
  const m = await naLivre();
  const pagina = m.janela.abrirGgb();
  m.mesa.falhar('casca_livre_diario_concluir');
  await m.promover();
  assert.equal(m.mesa.disco.diarios.size, 1);
  await m.salvar('escrito depois');
  await m.mesa.esperar(m.desk().ggbShow({visible: true, covered: false, rect: {x: 0, y: 0, width: 400, height: 300}}));
  await m.mesa.relogio.andar(2000);
  pagina.objetos.push('A');
  await m.mesa.esperar(m.desk().ggbSnapshot());
  m.janela.matar();
  await m.abrir();
  assert.equal(m.tela.S.rascunho, 'escrito depois');
  assert.equal(m.mesa.disco.diarios.size, 0);
  assert.deepEqual([...m.mesa.disco.desenhos.values()].flatMap(desenhoDoB64), ['A']);
});

test('diário que ficou no disco não tira o aluno da matéria em que ele estava', async () => {
  const m = await naLivre();
  m.mesa.falhar('casca_livre_diario_concluir');
  await m.promover();
  await m.mesa.esperar(m.tela.trocarCurso('fisica'));
  await m.salvar('rascunho de física');
  m.janela.matar();
  await m.abrir();
  assert.deepEqual([m.tela.S.curso, m.tela.S.rascunho], ['fisica', 'rascunho de física']);
  assert.equal(m.mesa.disco.diarios.size, 0);
});

test('esconder a calculadora enquanto a matéria é criada não some com ela', async () => {
  const m = await naLivre();
  m.mesa.segurar('casca_livre_promover_commit');
  const criada = m.desk().freePromote({name: 'Óptica'});
  await m.mesa.assentar();
  const chave = m.desk().setCalculatorVisible(false);
  await m.mesa.assentar();
  m.mesa.soltar('casca_livre_promover_commit');
  await m.mesa.esperar(Promise.all([criada, chave]));
  const {courses, desk} = m.mesa.disco.config;
  assert.deepEqual(courses.map((/** @type {any} */ c) => c.name), ['Cálculo', 'Física', 'Óptica']);
  assert.equal(desk.calculator, false);
});
