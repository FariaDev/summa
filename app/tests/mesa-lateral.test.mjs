// @ts-check
/* O chat lateral muda de janela com a resposta em curso. Na 1.5.3 as duas são a
   mesma página e nada acontece com o turno; aqui a janela que assume precisa
   mostrar o que já chegou e o resto, sem perguntar de novo. As duas janelas são o
   shim real, sobre o mesmo disco e o mesmo tutor falsos. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {criarMesaSimulada, criarPainelLateral, criarTela, textosDe} from './apoio-mesa-simulada.mjs';

async function mesaComLateral() {
  const mesa = criarMesaSimulada();
  const principal = await mesa.abrirJanela();
  const tela = criarTela(mesa, principal);
  await mesa.esperar(tela.abrir());
  const painel = criarPainelLateral(mesa, principal);
  await mesa.esperar(painel.abrir());
  /** "Destacar" no painel; a página da janela nova abre em seguida. */
  const soltar = async () => {
    await mesa.esperar(principal.gestos.soltar());
    await mesa.relogio.andar(5);
    const janela = await mesa.abrirSolta();
    await mesa.esperar(criarTela(mesa, janela).abrir());
    const solto = criarPainelLateral(mesa, janela);
    return {janela, solto, abrir: () => mesa.esperar(solto.abrir())};
  };
  const vez = () => mesa.tutor.ocupadas()[0];
  const perguntas = () => mesa.tutor.recebidas.map((r) => r.texto.split('\n').at(-1));
  return {mesa, principal, tela, painel, soltar, vez, perguntas};
}
const pergunta = 'o que é um limite?';

test('soltar com a resposta em curso: a janela nova mostra o que chegou e o resto', async () => {
  const {mesa, painel, soltar, vez, perguntas} = await mesaComLateral();
  await mesa.esperar(painel.perguntar(pergunta));
  let resposta = mesa.tutor.pedaco(vez()) + mesa.tutor.pedaco(vez());
  await mesa.assentar();
  const {solto, abrir} = await soltar();
  resposta += mesa.tutor.pedaco(vez());
  const abrindo = abrir();
  await mesa.assentar();
  resposta += mesa.tutor.pedaco(vez());
  await abrindo;
  assert.equal(solto.P.incerta, false);
  assert.equal(solto.P.busy, true);
  assert.deepEqual(solto.texto(), [pergunta, resposta]);
  resposta += mesa.tutor.pedaco(vez());
  await mesa.assentar();
  assert.deepEqual(solto.texto(), [pergunta, resposta]);

  mesa.tutor.terminar(vez());
  await mesa.relogio.andar(50);
  assert.equal(solto.P.busy, false);
  const [, inteira] = solto.texto();
  assert.ok(inteira.startsWith(resposta));
  await mesa.esperar(solto.perguntar('e a derivada?'));
  mesa.tutor.terminar(vez());
  await mesa.relogio.andar(50);
  assert.deepEqual(perguntas(), [pergunta, 'e a derivada?']);
  const visto = solto.texto();
  assert.deepEqual(visto.slice(0, 3), [pergunta, inteira, 'e a derivada?']);
  assert.equal(visto.length, 4);

  mesa.fecharSolta();
  await mesa.relogio.andar(50);
  assert.deepEqual(painel.texto(), visto, 'a principal relê a conversa inteira');
  assert.equal(painel.P.incerta, false);
});

test('trazer de volta com a resposta em curso: a principal segue de onde estava', async () => {
  const {mesa, painel, soltar, vez, perguntas} = await mesaComLateral();
  const {janela, solto, abrir} = await soltar();
  await abrir();
  await mesa.esperar(solto.perguntar(pergunta));
  let resposta = mesa.tutor.pedaco(vez());
  await mesa.assentar();
  await Promise.race([janela.gestos.voltar(), mesa.relogio.andar(200)]);
  assert.equal(mesa.solta.pedida, false, 'a janela fechou');
  assert.equal(painel.P.incerta, false);
  assert.deepEqual(painel.texto(), [pergunta, resposta]);
  resposta += mesa.tutor.pedaco(vez());
  mesa.tutor.terminar(vez());
  await mesa.relogio.andar(50);
  assert.equal(painel.P.busy, false);
  const [, inteira, ...resto] = painel.texto();
  assert.ok(inteira.startsWith(resposta));
  assert.deepEqual(resto, []);
  assert.deepEqual(perguntas(), [pergunta]);
});

test('resposta em várias mensagens: nada se repete na tela nem nos arquivos', async () => {
  const {mesa, painel, soltar, vez} = await mesaComLateral();
  await mesa.esperar(painel.perguntar(pergunta));
  mesa.tutor.passo(vez());
  mesa.tutor.pedaco(vez());
  await mesa.assentar();
  const {solto, abrir} = await soltar();
  await abrir();
  assert.equal(solto.texto().length, 3);
  mesa.tutor.passo(vez());
  mesa.tutor.terminar(vez());
  await mesa.relogio.andar(9000);
  const visto = solto.texto();
  assert.equal(visto.length, 4);
  const nativa = [...mesa.disco.conversas].map(([, texto]) => JSON.parse(texto)).find((c) => textosDe(c.messages, 'assistant').length);
  assert.deepEqual(textosDe(nativa.messages, 'assistant'), visto.slice(1));
  assert.equal(textosDe(nativa.messages, 'user').length, 1);
  assert.equal(nativa.delivery.status, 'settled');
});

test('a resposta que termina entre uma janela e a outra aparece inteira', async () => {
  const {mesa, painel, soltar, vez} = await mesaComLateral();
  await mesa.esperar(painel.perguntar(pergunta));
  mesa.tutor.pedaco(vez());
  const {solto, abrir} = await soltar();
  await abrir();
  mesa.solta.janela.matar();
  mesa.tutor.terminar(vez());
  mesa.fecharSolta();
  await mesa.relogio.andar(50);
  assert.equal(painel.P.busy, false);
  assert.equal(painel.P.incerta, false);
  assert.equal(painel.texto().length, 2);
  assert.ok(painel.texto()[1].startsWith(solto.texto()[1]));
});

test('a pergunta que ainda está saindo quando a janela muda não se perde nem sai duas vezes', async () => {
  const {mesa, painel, soltar, vez, perguntas} = await mesaComLateral();
  mesa.segurar('prompt');
  void painel.perguntar(pergunta);
  await mesa.assentar();
  const {solto, abrir} = await soltar();
  const abrindo = abrir();
  await mesa.relogio.andar(1000);
  mesa.soltar('prompt');
  await abrindo;
  mesa.tutor.terminar(vez());
  await mesa.relogio.andar(50);
  assert.equal(solto.P.incerta, false);
  assert.equal(solto.texto().length, 2);
  assert.deepEqual(perguntas(), [pergunta]);
});

test('a pergunta que não chegou a sair no prazo da troca volta ao campo da janela nova', async () => {
  const {mesa, painel, soltar, perguntas} = await mesaComLateral();
  /** Só o primeiro registro demora: o da principal. @type {(v?: any) => void} */
  let seguir = () => {};
  const demora = new Promise((r) => { seguir = r; });
  mesa.extras.casca_mesa_mcp_registrar = async () => { delete mesa.extras.casca_mesa_mcp_registrar; await demora; return {status: 200, connected: true}; };
  void painel.perguntar(pergunta);
  await mesa.assentar();
  const {solto, abrir} = await soltar();
  await abrir();
  seguir();
  await mesa.relogio.andar(50);
  assert.equal(solto.P.rascunho, pergunta);
  assert.equal(solto.P.incerta, false);
  assert.deepEqual(solto.texto(), []);
  assert.deepEqual(perguntas(), []);
});

test('Parar na janela que assumiu para a resposta', async () => {
  const {mesa, painel, soltar, vez} = await mesaComLateral();
  await mesa.esperar(painel.perguntar(pergunta));
  mesa.tutor.pedaco(vez());
  const {solto, abrir} = await soltar();
  await abrir();
  assert.equal((await mesa.esperar(solto.parar())).aborted, true);
  await mesa.relogio.andar(50);
  assert.equal(vez(), undefined);
  assert.equal(solto.P.busy, false);
  assert.equal(solto.texto().length, 2);
});

test('se a conexão caiu no meio da troca, a entrega fica incerta', async () => {
  const {mesa, painel, soltar, vez} = await mesaComLateral();
  await mesa.esperar(painel.perguntar(pergunta));
  mesa.tutor.pedaco(vez());
  await mesa.assentar();
  const {solto, abrir} = await soltar();
  mesa.tutor.cair();
  await abrir();
  assert.equal(solto.P.incerta, true);
  assert.equal(solto.P.busy, false);
});

test('abrir a janela solta não mexe na resposta em curso da conversa principal', async () => {
  const {mesa, tela, soltar} = await mesaComLateral();
  await mesa.esperar(tela.escrever('da principal'));
  mesa.tutor.pedaco(mesa.tutor.ocupadas()[0]);
  await mesa.assentar();
  const nome = tela.S.conversa.split('/').at(-1);
  const arquivos = () => [mesa.disco.conversas.get(nome), mesa.disco.conversas.get(`${nome}.turn`)];
  const antes = arquivos();
  const {abrir} = await soltar();
  await abrir();
  assert.deepEqual(arquivos(), antes);
});

test('idioma do tutor, busca na web e app do Conferir trocados na principal chegam à janela solta', async () => {
  const {mesa, principal, soltar} = await mesaComLateral();
  const {solto, abrir} = await soltar();
  await abrir();
  const {desk} = principal.g;
  mesa.extras.casca_capturar_listar = () => ({permission: true, windows: [{id: '7', app: 'Blocos', title: 'Lista', bounds: {x: 0, y: 0, width: 800, height: 600}}]});
  mesa.extras.casca_capturar_janela = () => `data:image/png;base64,${'iVBORw0KGgo'.padEnd(200, 'A')}`;
  await mesa.esperar(desk.languageSet({tutor: 'en'}));
  await mesa.esperar(desk.webSearchPreference(true));
  await mesa.esperar(desk.captureChoose({id: '7'}));
  await mesa.relogio.andar(20);
  await mesa.esperar(solto.perguntar('oi'));
  const instrucoes = mesa.chamadas.filter(([nome, a]) => nome === 'casca_tutor_http' && a.metodo === 'PUT').map(([, a]) => a.corpo).at(-1);
  assert.match(instrucoes, /Responda em inglês/);
  assert.match(instrucoes, /resolve à mão no Blocos/);
  /* O prompt do lateral não fala de busca na web, aqui e na 1.5.3: vale o aviso. */
  const avisos = mesa.chamadas.filter(([nome]) => nome === 'casca_sidechat_avisar').map(([, a]) => a);
  assert.deepEqual(avisos.at(-1), {assunto: 'preferencias', dados: {tutorLanguage: 'en', webSearch: true, conferirApp: {app: 'Blocos', key: 'blocos'}}});
});
