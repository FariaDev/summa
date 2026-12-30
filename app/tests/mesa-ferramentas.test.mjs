// @ts-check
/* Regressões das ferramentas do tutor achadas pelo modelo `tear-ferramentas.tear.ts`,
   cada uma no menor caso. Diferenças para a 1.5.3, que não tinha nenhuma delas. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {criarMesaSimulada, criarTela, desenhoDoB64} from './apoio-mesa-simulada.mjs';

async function abrir() {
  const mesa = criarMesaSimulada();
  const janela = await mesa.abrirJanela();
  const tela = criarTela(mesa, janela);
  await mesa.esperar(tela.abrir());
  const pagina = janela.abrirGgb();
  const {desk} = janela.g;
  const mostrar = () => desk.ggbShow({visible: true, covered: false, rect: {x: 0, y: 0, width: 400, height: 300}});
  let aberto = false;
  /* Com a aba já aberta o renderer não faz nada (`selectTab`). */
  desk.onGgbOpen(() => { if (!aberto) { aberto = true; void mostrar(); } });
  let serie = 0;
  return {
    mesa, tela, pagina, desk,
    /** Aberto e pronto: o porte sonda o applet a cada 700 ms. */
    abrirQuadro: async () => { aberto = true; await mesa.esperar(mostrar()); await mesa.relogio.andar(1000); },
    /** Como o renderer: fecha o GeoGebra e só então pede a troca. */
    trocar: (/** @type {string} */ curso) => { aberto = false; void desk.ggbSnapshot(); void desk.ggbShow({visible: false}); return mesa.esperar(desk.switchCourse(curso)); },
    /** O comando do tutor, como o `mesa.rs` o entrega. */
    tutor: (/** @type {string} */ nome, continuar = false) => {
      const id = `pedido-${(serie += 1)}`;
      mesa.emitir('casca-mesa-pedido', {id, conversa: '', kind: 'geogebra-run', command: `${nome}=1`, continuar});
      return id;
    },
    andar: async (ms = 100) => { for (let i = 0; i < 20; i += 1) await mesa.relogio.andar(ms / 20); },
    guardadas: (/** @type {string} */ dona) => (mesa.disco.guardadas.get(dona) ?? []).map((/** @type {any} */ i) => desenhoDoB64(i.b64)),
    salvo: (/** @type {string} */ dona) => desenhoDoB64(mesa.disco.desenhos.get(dona)),
  };
}

test('"Voltar" ao mesmo tempo que o tutor usa o GeoGebra não apaga a construção do aluno', async () => {
  const {mesa, tela, pagina, desk, tutor, abrirQuadro, andar, guardadas} = await abrir();
  await abrirQuadro();
  pagina.objetos.push('primeira');
  tutor('t1'); await andar();
  pagina.objetos.push('segunda');
  await mesa.esperar(desk.ggbRestore());
  assert.deepEqual([pagina.objetos, guardadas('calculo')], [['primeira'], [['t1', 'segunda']]]);
  /* Pergunta nova: o próximo desenho do tutor começa num quadro limpo. */
  void tela.escrever('e agora?'); await andar();
  void desk.ggbRestore();
  await new Promise((seguir) => setImmediate(seguir));
  tutor('t2'); await andar();
  const lugares = [pagina.objetos, ...guardadas('calculo')].flat();
  for (const desenho of ['primeira', 'segunda']) assert.ok(lugares.includes(desenho), `${desenho} sumiu: ${JSON.stringify(lugares)}`);
});

test('construção que não abriu na primeira vez volta antes de o tutor desenhar', async () => {
  const {pagina, tutor, abrirQuadro, trocar, andar, salvo} = await abrir();
  await abrirQuadro();
  pagina.objetos.push('do-aluno');
  await trocar('fisica');
  await trocar('calculo');
  pagina.objetos = [];
  pagina.falhar = 'restaurar';
  await abrirQuadro();
  tutor('t1', true); await andar();
  assert.deepEqual(salvo('calculo'), ['do-aluno', 't1']);
});

test('o tutor desenhando enquanto a aba Livre abre não leva para ela o desenho da matéria', async () => {
  const {mesa, pagina, tutor, abrirQuadro, trocar, andar} = await abrir();
  await trocar('mesa-free'); await abrirQuadro();
  pagina.objetos = ['da-livre'];
  await trocar('calculo'); await abrirQuadro();
  pagina.objetos = ['do-calculo'];
  mesa.segurar('casca_atividade_loja_ler_index');
  const troca = trocar('mesa-free');
  await andar();
  tutor('t1'); await andar();
  mesa.soltar('casca_atividade_loja_ler_index');
  await troca; await andar();
  const daLivre = [...mesa.disco.guardadas].filter(([dona]) => dona.startsWith('free-')).flatMap(([, itens]) => itens.map((/** @type {any} */ i) => desenhoDoB64(i.b64)));
  assert.deepEqual(daLivre, [['da-livre']]);
});
