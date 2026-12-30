// @ts-check
/* Regressões da conversa principal achadas pelo modelo `tear-conversa.tear.ts`,
   cada uma no menor caso: a Mesa inteira sobre disco e tutor falsos, com o
   relógio virtual. Diferenças para a 1.5.3, que não tinha nenhuma delas. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {criarMesaSimulada, criarTela, textosDe} from './apoio-mesa-simulada.mjs';

async function abrir() {
  const mesa = criarMesaSimulada();
  const janela = await mesa.abrirJanela();
  const tela = criarTela(mesa, janela);
  await mesa.esperar(tela.abrir());
  const {desk} = janela.g;
  return {
    mesa, tela, S: tela.S, chamar: (/** @type {string} */ nome, /** @type {any[]} */ ...a) => mesa.esperar(desk[nome](...a)),
    andar: (ms = 20) => mesa.relogio.andar(ms),
    vez: () => mesa.tutor.ocupadas()[0],
    visto: (/** @type {string} */ conversa) => tela.S.visto.filter((v) => v.conversa === conversa).map((v) => v.texto).join(''),
    /** O texto da conversa no disco. */
    guardado: (/** @type {string} */ conversa, papel = 'assistant') => {
      const texto = mesa.disco.conversas.get(conversa.split('/').pop() || '');
      return texto ? textosDe(JSON.parse(texto).messages, papel).join('') : '';
    },
  };
}

test('com resposta em curso, trocar de matéria ou conversa e salvar a config são recusados', async () => {
  const {mesa, tela, S, chamar, andar, vez, visto} = await abrir();
  const dona = S.conversa;
  await tela.nova(); await andar(500);
  const outra = S.conversa;
  await tela.abrirConversa(dona); await andar(500);
  void tela.escrever('pergunta'); await andar(500);
  await assert.rejects(chamar('switchCourse', 'fisica'), /Pare a resposta antes de trocar de matéria/);
  await assert.rejects(chamar('openSession', outra), /Pare a resposta antes de trocar de sessão/);
  await assert.rejects(chamar('newSession', null), /Pare a resposta antes de começar outra sessão/);
  await assert.rejects(chamar('saveConfig', {}), /Pare a resposta antes de mudar as configurações/);
  mesa.tutor.terminar(vez()); await andar();
  assert.match(visto(dona), /#1\]/, 'a resposta continua na conversa dona');
  await chamar('switchCourse', 'fisica');
});

test('a resposta de um envio incerto não entra na conversa aberta depois', async () => {
  const {mesa, tela, S, andar, vez, visto, guardado} = await abrir();
  const dona = S.conversa;
  mesa.tutor.estado.envio = 'resposta-perdida';
  void tela.escrever('pergunta'); await andar(500);
  assert.equal(S.incerta, true);
  mesa.tutor.pedaco(vez()); await andar();
  mesa.tutor.estado.envio = 'ok';
  await tela.nova(); await andar(500);
  const outra = S.conversa;
  void tela.escrever('segunda'); await andar(500);
  for (const sessao of mesa.tutor.ocupadas()) mesa.tutor.terminar(sessao);
  await andar();
  const [primeira, segunda] = [...mesa.tutor.sessoes.values()].map((s) => s.respostas[0]);
  assert.ok(!visto(outra).includes(primeira) && !guardado(outra).includes(primeira), 'nada da primeira na outra');
  assert.ok(visto(outra).includes(segunda) && guardado(outra).includes(segunda));
  assert.ok(guardado(dona).includes(`[${primeira}#1]`), 'o que chegou na dona ficou nela');
  assert.equal(mesa.tutor.recebidas.length, 2, 'nada foi reenviado');
});

test('a resposta que chega depois de um envio incerto fica no arquivo da conversa', async () => {
  const {mesa, tela, S, andar, vez, guardado} = await abrir();
  mesa.tutor.estado.envio = 'resposta-perdida';
  void tela.escrever('pergunta'); await andar(500);
  mesa.tutor.pedaco(vez()); mesa.tutor.terminar(vez()); await andar();
  assert.match(guardado(S.conversa), /#1\].*#2\]/);
});

test('a resposta em andamento vai ao disco a cada 8 s, sem esperar o fim', async () => {
  const {mesa, tela, S, andar, vez, guardado} = await abrir();
  void tela.escrever('pergunta'); await andar(500);
  mesa.tutor.pedaco(vez()); await andar(9000);
  assert.match(guardado(S.conversa), /#1\]/, 'uma queda do app agora não leva o que já apareceu');
  mesa.tutor.terminar(vez()); await andar();
  assert.equal(guardado(S.conversa).match(/#1\]/g)?.length, 1, 'e o fim não repete o pedaço');
});

test('o servidor que morre no meio da resposta deixa a entrega incerta, sem prender a tela', async () => {
  const {mesa, tela, S, andar, vez, guardado} = await abrir();
  void tela.escrever('pergunta'); await andar(500);
  mesa.tutor.pedaco(vez()); await andar();
  mesa.tutor.cair(); await andar(500);
  assert.equal(S.busy, false);
  assert.equal(S.incerta, true);
  assert.match(guardado(S.conversa), /#1\]/, 'o que chegou fica');
  assert.equal(mesa.tutor.recebidas.length, 1, 'e nada é reenviado');
});

test('"Enviar agora" corta a resposta e a nova aparece no mesmo turno', async () => {
  const {mesa, tela, S, andar, vez, visto, guardado} = await abrir();
  void tela.escrever('primeira'); await andar(500);
  mesa.tutor.pedaco(vez()); await andar();
  void tela.agora('segunda'); await andar(500);
  assert.equal(S.busy, true, 'o tutor segue respondendo');
  mesa.tutor.terminar(vez()); await andar();
  const [cortada, nova] = [...mesa.tutor.sessoes.values()][0].respostas;
  for (const texto of [visto(S.conversa), guardado(S.conversa)]) assert.ok(texto.includes(`[${cortada}#1]`) && texto.includes(`[${nova}#1]`));
  assert.equal(S.busy, false);
  assert.equal(S.cancelado, false, 'o turno não termina como interrompido');
});

test('"Enviar agora" no instante em que a resposta termina: a nova pergunta vira um turno e aparece', async () => {
  const {mesa, tela, S, andar, vez, visto, guardado} = await abrir();
  void tela.escrever('primeira'); await andar(500);
  mesa.tutor.pedaco(vez()); await andar();
  const {http} = mesa.tutor;
  mesa.extras.casca_tutor_http = (a) => {
    /* O fim da primeira sai do servidor antes de ele receber a segunda. */
    if (/\/prompt$/.test(a.rota)) mesa.tutor.terminar(vez());
    return http(a);
  };
  void tela.agora('segunda'); await andar(500);
  assert.equal(S.busy, true, 'o fim da primeira não fecha a segunda');
  mesa.tutor.terminar(vez()); await andar();
  const [primeira, segunda] = [...mesa.tutor.sessoes.values()][0].respostas;
  for (const texto of [visto(S.conversa), guardado(S.conversa)]) assert.ok(texto.includes(`[${primeira}#1]`) && texto.includes(`[${segunda}#1]`), texto);
  assert.equal(S.busy, false);
});

/* Guarda, não regressão: antes do conserto do "Enviar agora" o eco do interrupt
   fechava o turno de qualquer jeito. Desde que ele é esperado, só o vigia de 4 s
   (`RESUME_WATCH_MS`, opencode-steer-now.cjs) livra a tela se nada retomar. */
test('"Enviar agora" sem retomada do servidor fecha o turno pelo vigia', async () => {
  const {mesa, tela, S, andar, vez} = await abrir();
  void tela.escrever('primeira'); await andar(500);
  mesa.tutor.pedaco(vez());
  const {http} = mesa.tutor;
  mesa.extras.casca_tutor_http = (a) => {
    const r = http(a);
    if (a.rota.includes('resume=true')) [...mesa.tutor.sessoes.values()][0].turno = null;
    return r;
  };
  void tela.agora('segunda'); await andar(3000);
  assert.equal(S.busy, true, 'antes do prazo ainda espera a retomada');
  await andar(2000);
  assert.deepEqual([S.busy, S.cancelado], [false, true]);
});

test('Parar antes do aceite não deixa o tutor responder', async () => {
  const {mesa, tela, S, andar} = await abrir();
  mesa.segurar('casca_conversa_ler');
  void tela.escrever('pergunta'); await andar();
  void tela.parar(); await andar(500);
  assert.equal(S.busy, false, 'a tela volta na hora');
  mesa.soltar('casca_conversa_ler'); await andar(500);
  assert.equal(mesa.tutor.recebidas.length, 0, 'a pergunta nem sai');
  assert.deepEqual(S.campo, ['pergunta'], 'e volta ao campo');
});

test('Parar com o envio no ar interrompe assim que o aceite chega e guarda a pergunta', async () => {
  const {mesa, tela, S, andar, guardado} = await abrir();
  const {http} = mesa.tutor;
  /** @type {(v?: any) => void} */ let responder = () => {};
  mesa.extras.casca_tutor_http = async (a) => {
    const r = http(a);
    if (/\/prompt$/.test(a.rota)) await new Promise((ok) => { responder = ok; });
    return r;
  };
  void tela.escrever('pergunta'); await andar(500);
  void tela.parar(); await andar(300);
  assert.equal(S.busy, false);
  responder(); await andar(500);
  assert.deepEqual(mesa.tutor.ocupadas(), [], 'o servidor não segue respondendo');
  assert.match(guardado(S.conversa, 'user'), /^pergunta/);
  delete mesa.extras.casca_tutor_http;
  void tela.escrever('outra'); await andar(500);
  assert.equal(S.busy, true, 'o eco da parada não fecha o turno seguinte');
  mesa.tutor.terminar(mesa.tutor.ocupadas()[0]); await andar();
  assert.equal(S.busy, false);
});

test('Parar fecha o turno mesmo com o servidor sem responder ao interrupt', async () => {
  const {mesa, tela, S, andar, vez, guardado} = await abrir();
  void tela.escrever('pergunta'); await andar(500);
  mesa.tutor.pedaco(vez()); await andar();
  const {http} = mesa.tutor;
  mesa.extras.casca_tutor_http = (a) => { if (a.rota.includes('/interrupt')) throw {code: 'timeout'}; return http(a); };
  void tela.parar(); await andar(1000);
  assert.equal(S.busy, false);
  assert.match(guardado(S.conversa), /#1\]/, 'parar não apaga o que chegou');
});

test('cada conversa volta com a fila dela, e a fila de uma não sai em outra', async () => {
  const {mesa, tela, S, andar, chamar} = await abrir();
  const dona = S.conversa;
  void tela.escrever('primeira'); await andar(500);
  void tela.escrever('guardada'); await andar();
  void tela.parar(); await andar(500);
  assert.deepEqual(S.fila.map((i) => i.text), ['guardada']);
  await tela.nova(); await andar(500);
  assert.deepEqual(S.fila, [], 'a conversa nova começa sem fila');
  await tela.abrirConversa(dona); await andar(500);
  assert.deepEqual(S.fila.map((i) => i.text), ['guardada']);
  const fisica = await chamar('switchCourse', 'fisica');
  assert.deepEqual(fisica.pending.items, []);
  const volta = await chamar('switchCourse', 'calculo');
  assert.deepEqual(volta.pending.items.map((/** @type {any} */ i) => i.text), ['guardada']);
});
