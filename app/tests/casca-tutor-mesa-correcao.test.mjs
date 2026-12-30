// @ts-check
/* Mesa do tutor — hora/copiar e bolha do usuário (fatia
   tutor-mesa-correcao, decorre de tutor-real-tela-inteira cf55a00):
   o par travado media três lacunas na mesa do porte — hora e botão
   copiar ausentes no despejo/foto e bolha do usuário +92 px — com o
   restante das caixas iguais. A sonda `mesacorrecao` roda o turno
   real, sonda os FATOS do rodapé no DOM (o despejo estrutural filtra
   opacity:0, e hora/copiar nascem com opacity:0 até hover/foco —
   `.message-time`/`.message-actions button` em tutor-chat.css, regra
   idêntica na fiel), trava a bolha do usuário na vista (o
   `contain-intrinsic-size:auto 160px` da regra :not(:last-child)
   mede 160 no WebKit quando a bolha sai da vista sem ter sido
   renderizada como não-última; 160−68=92) e foca o botão copiar
   (focus-within revela hora/copiar nos dois motores, mesmo gesto),
   despeja e sonda o clique de copiar — tudo na mesma execução.
   O comportamento visível é provado pelas recapturas da fatia; aqui
   ficam a fiação (sem a qual a sonda nunca roda) e o contrato do
   tradutor no fecho do stream (o `message_end` do host fiel,
   opencode-events.cjs:344: timestamp do início da mensagem e
   modelo só quando o fio o anuncia). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {modoDeProvaAceito} from './apoio-modos-prova.mjs';

import {criarTradutorTutor} from '../casca-real/tutor-fake.mjs';

const shim = readFileSync(new URL('../casca-real/shim-boot.mjs', import.meta.url), 'utf8');
const casca = readFileSync(new URL('../casca.html', import.meta.url), 'utf8');

test('tradutor: message_end carrega o timestamp do primeiro delta (a hora da mesa nasce dele)', () => {
  /** @type {Array<Record<string, any>>} */
  const eventos = [];
  const tradutor = criarTradutorTutor({emitir: (e) => eventos.push(e), conversationId: 'conv-mesa', agora: () => 1797346800000});
  tradutor.abrirTurno('msg_u_mesa');
  tradutor.receberSse('session.text.delta', {sessionID: 'ses_1', assistantMessageID: 'msg_a_mesa', delta: 'Limite.'});
  tradutor.receberSse('session.text.ended', {sessionID: 'ses_1', assistantMessageID: 'msg_a_mesa', text: 'Limite de uma função.'});
  tradutor.receberSse('session.execution.succeeded', {sessionID: 'ses_1'});
  const fim = eventos.find((e) => e.type === 'message_end');
  assert.ok(fim, 'o fecho emite message_end');
  assert.equal(fim.message.timestamp, 1797346800000, 'timestamp é o instante do primeiro delta, como entry.startedAt do host fiel');
  assert.ok(Number.isFinite(fim.message.timestamp) && fim.message.timestamp > 0, 'timestamp pintável pelo setMessageTime do renderer');
});

test('tradutor: sem modelo no fio, message_end nao inventa modelo (hora sai sem sufixo)', () => {
  /** @type {Array<Record<string, any>>} */
  const eventos = [];
  const tradutor = criarTradutorTutor({emitir: (e) => eventos.push(e), conversationId: 'conv-mesa', agora: () => 1797346800000});
  tradutor.abrirTurno('msg_u_mesa2');
  tradutor.receberSse('message.updated', {sessionID: 'ses_1', info: {id: 'msg_a_mesa2', role: 'assistant', model: null}});
  tradutor.receberSse('session.text.delta', {sessionID: 'ses_1', assistantMessageID: 'msg_a_mesa2', delta: 'Limite.'});
  tradutor.receberSse('session.execution.succeeded', {sessionID: 'ses_1'});
  const fim = eventos.find((e) => e.type === 'message_end');
  assert.ok(fim, 'o fecho emite message_end');
  assert.equal(fim.message.model, undefined, 'model null do fio não vira modelo no evento');
  assert.equal(fim.message.modelName, undefined, 'sem modelName inventado no rodapé');
});

test('tradutor: modelo anunciado no message.updated entra como model/modelName 1:1 do modelFields fiel', () => {
  /** @type {Array<Record<string, any>>} */
  const eventos = [];
  const tradutor = criarTradutorTutor({emitir: (e) => eventos.push(e), conversationId: 'conv-mesa', agora: () => 1797346800000});
  tradutor.abrirTurno('msg_u_mesa3');
  tradutor.receberSse('message.updated', {sessionID: 'ses_1', info: {id: 'msg_a_mesa3', role: 'assistant', model: {providerID: 'opencode', id: 'big-pickle'}}});
  tradutor.receberSse('session.text.delta', {sessionID: 'ses_1', assistantMessageID: 'msg_a_mesa3', delta: 'Limite.'});
  tradutor.receberSse('session.execution.succeeded', {sessionID: 'ses_1'});
  const fim = eventos.find((e) => e.type === 'message_end');
  assert.ok(fim, 'o fecho emite message_end');
  assert.equal(fim.message.model, 'opencode/big-pickle', 'modelo completo provedor/id');
  assert.equal(fim.message.modelName, 'big-pickle', 'nome curto depois da barra');
});

test('dispatch roteia mesacorrecao para turno + despejo na mesma execução', () => {
  assert.ok(shim.includes("modo === 'mesacorrecao'"), 'dispatch conhece mesacorrecao');
  assert.ok(shim.includes('await sondarProvaMesaCorrecao()'), 'dispatch chama a sonda da mesa');
  assert.ok(shim.includes('async function sondarProvaMesaCorrecao()'), 'sonda da mesa definida');
  assert.ok(shim.includes('despejarEGravarEstrutura()'), 'despejo pelo helper único partilhado com a sonda estrutura');
});

test('sonda registra os fatos do rodapé no DOM (hora, copiar, latest) antes do despejo', () => {
  /* O despejo filtra opacity:0; sem sondar o DOM, "ausente no
     despejo" não distingue nó escondido de nó inexistente — a
     distinção que decide se a lacuna é de produto ou de captura. */
  assert.ok(shim.includes('sondaMesaCorrecaoFatos'), 'fatos do rodapé registrados no log');
  assert.ok(shim.includes(".message-time"), 'sonda a hora no DOM');
  assert.ok(shim.includes("'.msg-copy'") || shim.includes('".msg-copy"') || shim.includes('.msg-copy'), 'sonda o botão copiar no DOM');
  assert.ok(shim.includes('data-latest-answer'), 'sonda o estado da última resposta');
});

test('sonda trava a bolha do usuário na vista e espera o hover real antes do despejo', () => {
  assert.ok(shim.includes('scrollIntoView'), 'bolha rola para a vista (render real como não-última)');
  assert.ok(shim.includes("rolarConversasAoFundo(['#messages'])"), 'conversas voltam ao fundo depois de aprender a altura');
  /* O foco programático não revela hora/copiar no WKWebView (medido
     na recaptura: opacity seguiu 0 com o botão focado); o gesto de
     prova é o mouse real do harness (moveabs), sinalizado pela
     sentinela sonda-mesa-hover que a sonda sondando espera. */
  assert.ok(shim.includes("'hover-pronto'"), 'sonda anuncia o pronto para o hover');
  assert.ok(shim.includes("'sonda-mesa-hover'"), 'sonda espera a sentinela do hover real');
  assert.ok(shim.includes("invoke('casca_ggb_guardados_ler'"), 'sentinela lida do runtime isolado');
});

test('whitelist do Rust aceita mesacorrecao', () => {
  assert.ok(modoDeProvaAceito('mesacorrecao'), 'janela.rs aceita mesacorrecao');
});

test('casca.html regenerado carrega a fiação da sonda mesacorrecao', () => {
  assert.ok(casca.includes('mesacorrecao'), 'casca.html tem mesacorrecao');
  assert.ok(casca.includes('sondarProvaMesaCorrecao'), 'bloco embutido tem a sonda da mesa');
});
