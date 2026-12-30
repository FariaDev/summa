// @ts-check
/* Validadores dos despejos estruturais das telas do Tutor real no runner
   (`tutor-desligado`, `tutor-mesa`, `tutor-lado`, `tutor-sessao` e o
   `tutor-state` sem semente B.7): conferem texto, aria-label, role e
   estrutura do escopo, recusam ausências/estado errado e chamam o
   `validarSemMarcadoresB7` em `contexto.todas` (despejo completo). */
import {INSTANTE_CONGELADO_MS} from '../semente-estado-travado.mjs';
import {validarSemMarcadoresB7} from './sidechat-apoio.mjs';
import {BOTOES_ERRO_OPENCODE, TEXTO_ERRO_TUTOR, TEXTO_OPENCODE_NAO_INSTALADO} from './tutor-apoio.mjs';

const PERGUNTA = 'o que é limite?';
const TEXTO_DESLIGADO = 'O tutor está desligado.';
const TEXTO_VAZIO = 'Pergunte aqui.';
const TEXTO_CHAMAR_TUTOR = 'Chamar o tutor';
const HINT_DESLIGADO = 'Ou escreva: o tutor liga para responder…';
const HINT_LIGADO = 'Pergunte…';
/* Em `error`, `composerHint` devolve `composer.hint.calling`
   (`tutorstate.core.js:551-569`; `pt-BR.json:526`), não o hint desligado.
   O chip usa `indicator.hint.status` com `tutor.link.error`
   (`pt-BR.json:1654,3075`). */
const HINT_ERRO_OPENCODE = 'Pode ir escrevendo: vai assim que ele atender…';
const CHIP_ERRO_OPENCODE = 'Tutor sem resposta. Modelo e esforço.';
const CHIP_DESLIGADO = 'Tutor desligado. Modelo e esforço.';
const MARCA_RESPOSTA = 'Limite de uma função';
const DIA_MS = 24 * 60 * 60 * 1000;

function listaDe(linhas) {
  return Array.isArray(linhas) ? linhas : [];
}
function textoDe(lista) {
  return lista.map((linha) => String(linha?.texto || '')).join('\n');
}
function porId(lista, id) {
  return lista.find((linha) => linha?.attrs?.id === id) || null;
}
function recorte(lista) {
  return JSON.stringify(textoDe(lista).slice(0, 160));
}
function erroTela(tela, lado, recebido, esperado) {
  return new Error(`tela ${tela} (${lado}): recebido ${recebido}; esperado ${esperado}`);
}
function exigir(condicao, tela, lado, recebido, esperado) {
  if (!condicao) throw erroTela(tela, lado, recebido, esperado);
}
function exigirTextos(lista, esperados, tela, lado) {
  const textos = textoDe(lista);
  for (const esperado of esperados) {
    exigir(textos.includes(esperado), tela, lado, recorte(lista),
      `o texto ${JSON.stringify(esperado)} no despejo do escopo`);
  }
}
function exigirEscopoChat(lista, tela, lado) {
  exigir(lista.length > 0, tela, lado, 'despejo sem linhas no escopo #chat', 'o bloco do Tutor real (#chat)');
  const chat = porId(lista, 'chat');
  exigir(!!chat && chat.tag === 'section', tela, lado,
    JSON.stringify({tag: chat?.tag ?? null, attrs: chat?.attrs ?? null}), 'section#chat no escopo do despejo');
  return chat;
}
function cabecalhoSessao(lista, tela, lado) {
  const titulo = porId(lista, 'session-title');
  const aria = String(titulo?.attrs?.['aria-label'] || '');
  exigir(!!titulo && aria.includes('Abrir a lista de sessões da matéria'), tela, lado,
    JSON.stringify(titulo?.attrs ?? null), '#session-title button com aria-label "Sessão: … Abrir a lista de sessões da matéria"');
}
function validarMesaBase(lista, contexto, tela) {
  const lado = contexto?.lado ?? '?';
  exigirEscopoChat(lista, tela, lado);
  const mensagens = porId(lista, 'messages');
  exigir(!!mensagens, tela, lado, recorte(lista), '#messages com o histórico pintado');
  cabecalhoSessao(lista, tela, lado);
  exigir(lista.some((linha) => linha?.tag === 'math'), tela, lado,
    JSON.stringify(lista.filter((l) => l?.tag === 'math').length), 'KaTeX (<math>) no corpo da resposta');
  exigir(lista.some((linha) => linha?.tag === 'code'), tela, lado,
    JSON.stringify(lista.filter((l) => l?.tag === 'code').length), 'código (<code>) na resposta');
  exigirTextos(lista, ['Você', PERGUNTA, 'Tutor', MARCA_RESPOSTA, 'Para conferir:', 'quadrado(2)', 'const', '// 4'], tela, lado);
  const campo = porId(lista, 'composer-field');
  exigir(!!campo && campo.attrs?.placeholder === HINT_LIGADO && campo.attrs?.['aria-label'] === 'Mensagem para o tutor',
    tela, lado, JSON.stringify(campo?.attrs ?? null),
    `#composer-field com placeholder ${JSON.stringify(HINT_LIGADO)} e aria-label "Mensagem para o tutor"`);
  const chip = porId(lista, 'model-indicator');
  const ariaChip = String(chip?.attrs?.['aria-label'] || '');
  exigir(!!chip && ariaChip.includes('Tutor ligado') && /modelo e esforço\./i.test(ariaChip), tela, lado,
    JSON.stringify(chip?.attrs ?? null), 'chip #model-indicator ligado ("Tutor ligado: … modelo e esforço.")');
  const enviar = porId(lista, 'send');
  exigir(!!enviar && enviar.attrs?.['aria-label'] === 'Enviar mensagem', tela, lado,
    JSON.stringify(enviar?.attrs ?? null), '#send com aria-label "Enviar mensagem"');
  exigir(!textoDe(lista).includes(TEXTO_DESLIGADO), tela, lado, recorte(lista),
    'estado ligado (sem "O tutor está desligado.")');
  validarSemMarcadoresB7(contexto?.todas ?? lista, tela, lado);
}

/** Desligado (followup R12/D21): convite "O tutor está desligado." + "Chamar o
 *  tutor" (#connect), composer-hint offline e chip "Tutor desligado". */
export function validarDesligado(linhas, contexto = {}) {
  const lista = listaDe(linhas);
  const lado = contexto?.lado ?? '?';
  const tela = 'tutor-desligado';
  exigir(lista.length > 0, tela, lado, 'despejo sem linhas no escopo #chat', 'o bloco do Tutor desligado (#chat)');
  exigirEscopoChat(lista, tela, lado);
  const bloco = porId(lista, 'tutor-state');
  exigir(!!bloco, tela, lado, recorte(lista), 'div#tutor-state (convite do estado desligado) no #chat');
  exigirTextos(lista, [TEXTO_DESLIGADO, 'Chame-o quando precisar.', 'Chamar o tutor', 'Tutor desligado'], tela, lado);
  const botao = porId(lista, 'connect');
  exigir(!!botao && botao.tag === 'button' && String(botao.texto || '').trim() === 'Chamar o tutor'
    && botao.attrs?.title === 'Liga o tutor desta sessão', tela, lado, JSON.stringify(botao?.attrs ?? null),
    'button#connect "Chamar o tutor" com title "Liga o tutor desta sessão"');
  const campo = porId(lista, 'composer-field');
  exigir(!!campo && campo.attrs?.placeholder === HINT_DESLIGADO && campo.attrs?.['aria-label'] === 'Mensagem para o tutor',
    tela, lado, JSON.stringify(campo?.attrs ?? null),
    `#composer-field com placeholder ${JSON.stringify(HINT_DESLIGADO)} e aria-label "Mensagem para o tutor"`);
  const chip = porId(lista, 'model-indicator');
  exigir(!!chip && chip.attrs?.['aria-label'] === CHIP_DESLIGADO, tela, lado,
    JSON.stringify(chip?.attrs ?? null), `chip #model-indicator com aria-label ${JSON.stringify(CHIP_DESLIGADO)}`);
  const enviar = porId(lista, 'send');
  exigir(!!enviar && enviar.attrs?.['aria-label'] === 'Enviar mensagem', tela, lado,
    JSON.stringify(enviar?.attrs ?? null), '#send com aria-label "Enviar mensagem"');
  cabecalhoSessao(lista, tela, lado);
  validarSemMarcadoresB7(contexto?.todas ?? lista, tela, lado);
}

/** Gestos `foco` e `Ligar` do tutor desligado (`tutor-desligado-foco` e
 *  `tutor-desligado-ligar`): o connect recusa com `err.opencode.notFound` e a
 *  coluna pinta `#tutor-state` em erro com os 3 botões do OpenCode ausente
 *  (`tutorstate.core.js:474-535`), sem `#connect` nem o convite desligado;
 *  composer mantém o hint de chamada e o chip fica "Tutor sem resposta". O
 *  despejo não guarda `class`/`data-state`; a prova é id/texto/aria-label/title. */
export function validarErroOpenCodeAusente(linhas, contexto = {}) {
  const lista = listaDe(linhas);
  const lado = contexto?.lado ?? '?';
  const tela = String(contexto?.tela || 'tutor-desligado-foco/ligar');
  exigir(lista.length > 0, tela, lado, 'despejo sem linhas no escopo #chat', 'o bloco do Tutor real (#chat)');
  exigirEscopoChat(lista, tela, lado);
  const bloco = porId(lista, 'tutor-state');
  exigir(!!bloco && bloco.tag === 'div', tela, lado,
    JSON.stringify({tag: bloco?.tag ?? null, attrs: bloco?.attrs ?? null}),
    'div#tutor-state (estado de erro do OpenCode ausente) no #chat');
  exigirTextos(lista, [TEXTO_ERRO_TUTOR, TEXTO_OPENCODE_NAO_INSTALADO], tela, lado);
  for (const esperado of BOTOES_ERRO_OPENCODE) {
    const botao = porId(lista, esperado.id);
    exigir(!!botao && botao.tag === 'button' && String(botao.texto || '').trim() === esperado.texto
      && botao.attrs?.title === esperado.title, tela, lado,
    JSON.stringify({tag: botao?.tag ?? null, texto: botao?.texto ?? null, attrs: botao?.attrs ?? null}),
    `button#${esperado.id} com o texto ${JSON.stringify(esperado.texto)} e title ${JSON.stringify(esperado.title)}`);
  }
  const connect = porId(lista, 'connect');
  exigir(!connect, tela, lado,
    JSON.stringify({tag: connect?.tag ?? null, texto: connect?.texto ?? null, attrs: connect?.attrs ?? null}),
    'estado de erro sem #connect (sem o botão "Chamar o tutor" visível)');
  for (const proibido of [TEXTO_DESLIGADO, TEXTO_CHAMAR_TUTOR]) {
    exigir(!textoDe(lista).includes(proibido), tela, lado,
      `o texto ${JSON.stringify(proibido)}`,
      `estado de erro sem o texto ${JSON.stringify(proibido)} (convite desligado ausente)`);
  }
  const campo = porId(lista, 'composer-field');
  exigir(!!campo && campo.attrs?.placeholder === HINT_ERRO_OPENCODE && campo.attrs?.['aria-label'] === 'Mensagem para o tutor',
    tela, lado, JSON.stringify(campo?.attrs ?? null),
    `#composer-field com placeholder ${JSON.stringify(HINT_ERRO_OPENCODE)} e aria-label "Mensagem para o tutor"`);
  const chip = porId(lista, 'model-indicator');
  exigir(!!chip && chip.attrs?.['aria-label'] === CHIP_ERRO_OPENCODE, tela, lado,
    JSON.stringify(chip?.attrs ?? null), `chip #model-indicator com aria-label ${JSON.stringify(CHIP_ERRO_OPENCODE)}`);
  const enviar = porId(lista, 'send');
  exigir(!!enviar && enviar.attrs?.['aria-label'] === 'Enviar mensagem', tela, lado,
    JSON.stringify(enviar?.attrs ?? null), '#send com aria-label "Enviar mensagem"');
  validarSemMarcadoresB7(contexto?.todas ?? lista, tela, lado);
}

/** Turno liquidado/streaming sintético na conversa principal: bolha do aluno,
 *  resposta markdown com KaTeX (<math>) e código (<code>), chip ligado. */
export function validarMesa(linhas, contexto = {}) {
  validarMesaBase(listaDe(linhas), contexto, 'tutor-mesa');
}

/** Turno entregue no chat lateral: painel #sidechat com 2 mensagens, chip
 *  OpenCode, resposta markdown (KaTeX/código) e composer do lateral. */
export function validarLado(linhas, contexto = {}) {
  const lista = listaDe(linhas);
  const lado = contexto?.lado ?? '?';
  const tela = 'tutor-lado';
  exigir(lista.length > 0, tela, lado, 'despejo sem linhas no escopo #sidechat', 'o painel do chat lateral (#sidechat)');
  const painel = porId(lista, 'sidechat');
  exigir(!!painel && painel.tag === 'section' && painel.attrs?.['aria-label'] === 'Chat lateral', tela, lado,
    JSON.stringify(painel?.attrs ?? null), 'section#sidechat com aria-label "Chat lateral"');
  const titulo = porId(lista, 'sidechat-title');
  exigir(!!titulo && String(titulo.texto || '').trim() === 'Chat lateral', tela, lado,
    JSON.stringify(titulo?.texto ?? null), '#sidechat-title com o texto "Chat lateral"');
  const chip = porId(lista, 'sidechat-engine');
  exigir(!!chip && String(chip.texto || '').trim() === 'OpenCode', tela, lado,
    JSON.stringify(chip?.texto ?? null), 'span#sidechat-engine com o texto "OpenCode"');
  const mensagens = porId(lista, 'sidechat-messages');
  exigir(!!mensagens, tela, lado, recorte(lista), '#sidechat-messages com as mensagens do lateral');
  const artigos = lista.filter((linha) => linha?.tag === 'article' && linha?.attrs?.role === 'group');
  exigir(artigos.length >= 2, tela, lado, JSON.stringify(artigos.length),
    'ao menos 2 article role="group" (mensagens do lateral)');
  exigir(lista.some((linha) => linha?.tag === 'math'), tela, lado,
    JSON.stringify(lista.filter((l) => l?.tag === 'math').length), 'KaTeX (<math>) na resposta do lateral');
  exigir(lista.some((linha) => linha?.tag === 'code'), tela, lado,
    JSON.stringify(lista.filter((l) => l?.tag === 'code').length), 'código (<code>) na resposta do lateral');
  exigirTextos(lista, ['Você', PERGUNTA, 'OpenCode', MARCA_RESPOSTA, 'Para conferir:', 'quadrado(2)', 'const', '// 4', 'Só aqui', 'Atualizar contexto'], tela, lado);
  const campo = porId(lista, 'sidechat-prompt');
  exigir(!!campo && campo.attrs?.placeholder === 'Pergunte no lateral…' && campo.attrs?.['aria-label'] === 'Mensagem no chat lateral',
    tela, lado, JSON.stringify(campo?.attrs ?? null),
    '#sidechat-prompt com placeholder "Pergunte no lateral…" e aria-label "Mensagem no chat lateral"');
  const enviar = porId(lista, 'sidechat-send');
  exigir(!!enviar && enviar.attrs?.['aria-label'] === 'Enviar mensagem', tela, lado,
    JSON.stringify(enviar?.attrs ?? null), '#sidechat-send com aria-label "Enviar mensagem"');
  const pino = porId(lista, 'sidechat-pin') || lista.find((linha) => linha?.attrs?.['aria-label'] === 'Sempre por cima ligado');
  exigir(!pino, tela, lado, JSON.stringify(pino?.attrs ?? null), 'pino oculto no lateral anexado');
  validarSemMarcadoresB7(contexto?.todas ?? lista, tela, lado);
}

function rotuloSessaoDe(ms) {
  const formatador = new Intl.DateTimeFormat('pt-BR', {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'});
  return `Sessão de ${formatador.format(new Date(ms))}`;
}

/** Sessão/histórico: histórico da sessão principal pintado e a lista
 *  #conversations-pop aberta com duas sessões (atual + anterior), busca,
 *  biblioteca e rodapé. */
export function validarSessao(linhas, contexto = {}) {
  const lista = listaDe(linhas);
  const lado = contexto?.lado ?? '?';
  const tela = 'tutor-sessao';
  validarMesaBase(lista, contexto, tela);
  const pop = porId(lista, 'conversations-pop');
  exigir(!!pop && pop.tag === 'div' && pop.attrs?.role === 'dialog' && pop.attrs?.['aria-label'] === 'Sessões da matéria',
    tela, lado, JSON.stringify(pop?.attrs ?? null), 'div#conversations-pop role="dialog" aria-label "Sessões da matéria" aberto');
  const busca = porId(lista, 'conv-search');
  exigir(!!busca && busca.tag === 'input' && busca.attrs?.role === 'combobox'
    && busca.attrs?.placeholder === 'Buscar sessões' && busca.attrs?.['aria-label'] === 'Buscar sessões',
  tela, lado, JSON.stringify(busca?.attrs ?? null),
  '#conv-search input role="combobox" com placeholder e aria-label "Buscar sessões"');
  const listaSessoes = porId(lista, 'conv-list');
  exigir(!!listaSessoes && listaSessoes.attrs?.role === 'listbox' && listaSessoes.attrs?.['aria-label'] === 'Sessões da matéria',
    tela, lado, JSON.stringify(listaSessoes?.attrs ?? null),
    '#conv-list role="listbox" aria-label "Sessões da matéria"');
  const prefixo = `${String(listaSessoes?.caminho || '')}>`;
  const linhasSessao = lista.filter((linha) => linha?.tag === 'button' && typeof linha?.caminho === 'string'
    && linha.caminho.startsWith(prefixo) && linha.caminho.slice(prefixo.length).split('>').length === 1);
  exigir(linhasSessao.length >= 2, tela, lado, `${linhasSessao.length} linha(s) em #conv-list`,
    'ao menos 2 sessões (atual + anterior) em #conv-list');
  const atual = rotuloSessaoDe(INSTANTE_CONGELADO_MS);
  const anterior = rotuloSessaoDe(INSTANTE_CONGELADO_MS - DIA_MS);
  exigirTextos(lista, ['Sessões da matéria', 'Organizar sessões…', 'Trocar mantém rascunho, fila e anexos.',
    atual, anterior, 'atual', 'Nenhuma mensagem ainda'], tela, lado);
  const biblioteca = porId(lista, 'conv-library');
  exigir(!!biblioteca && String(biblioteca.texto || '').trim() === 'Organizar sessões…', tela, lado,
    JSON.stringify(biblioteca?.attrs ?? null), 'button#conv-library com o texto "Organizar sessões…"');
}

/** Estado vazio ligado: #tutor-state visível com p.chat-empty "Pergunte aqui." */
export function validarEstadoVazioTutor(linhas, contexto = {}) {
  const lista = listaDe(linhas);
  const lado = contexto?.lado ?? '?';
  const tela = 'tutor-state';
  exigir(lista.length > 0, tela, lado, 'despejo sem linhas no escopo #tutor-state', 'o bloco #tutor-state com p.chat-empty');
  const bloco = porId(lista, 'tutor-state');
  exigir(!!bloco, tela, lado, recorte(lista), 'o elemento div#tutor-state visível no despejo');
  exigir(lista.some((linha) => linha?.tag === 'p' && String(linha?.texto || '').trim() === TEXTO_VAZIO), tela, lado,
    recorte(lista), `o parágrafo p.chat-empty com o texto ${JSON.stringify(TEXTO_VAZIO)}`);
  validarSemMarcadoresB7(contexto?.todas ?? lista, tela, lado);
}
