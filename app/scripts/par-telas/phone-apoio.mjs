// @ts-check
/* Apoio do par da Foto do celular por estado (phone-estados-recaptura e
   phone-estados-sonda). Os seis estados do renderer byte-fiel (`stateText` de
   `casca-real/src/phone/phone-photo.mjs`) com o texto do catálogo pt-BR, o
   alcance de captura de cada lado e o validador do escopo `#phone-pop`.

   O estado travado em disco é o do módulo compartilhado (`plano-congelado`,
   com bounds 20/40/1191×763 para repetir o viewport medido do phonepar); o
   gesto real (Anexar → Foto do celular → Parar) sela o fluxo `waiting` →
   `stopped` do host. Nenhum estado aqui é semeado em arquivo: o host do
   celular só existe em memória (1.5.3 `desk/phone-host.cjs:133-146`).

   `seen`, `received`, `error` e `expired` são cobertos pelo par `phonepar`
   (fatias phone-estados-sonda e phone-expired-sonda): loopback nas costuras
   existentes, segundo despejo depois da mudança de estado e `win.show()` da
   janela fiel pelo inspector; `expired` usa a ociosidade real do host
   (600 s sem pedido válido, sem GET/POST; corrida longa acordada na DECISÃO
   C, sem relógio/flag nova). O estado travado `stopped` segue na tela
   `phone-stopped`; PARIDADE só vira coberto após captura/Duet. */
import {createHash} from 'node:crypto';
import {expandirDespejo, filtrarEscopo} from '../estrutural.mjs';

export const TEXTO_PARAR = 'Parar';
export const TEXTO_LIGAR_DE_NOVO = 'Ligar de novo';

/** Texto de `#phone-state` por estado (`t()` do catálogo pt-BR, contagem 1). */
export const TEXTO_ESTADO_PHONE = Object.freeze({
  waiting: 'Esperando o celular…',
  seen: 'Celular conectado. Pode tirar a foto.',
  received: '1 foto recebida',
  stopped: 'Parado. Nenhum celular envia mais nada.',
  expired: 'Desligou depois de 10 minutos sem uso.',
  error: 'Nenhuma rede local encontrada. Conecte o computador ao Wi-Fi ou ao hotspot do celular e clique em Ligar de novo.',
});

const DEFS = Object.freeze([
  {id: 'waiting', nome: 'popover com QR no ar (waiting)', vivo: true,
    fluxo: {state: 'waiting', count: 0, seen: false},
    alcance: {fiel: 'ok', porte: 'ok'}, captura: 'phonepar (existente)'},
  {id: 'seen', nome: 'popover com o celular conectado (seen)', vivo: true,
    fluxo: {state: 'waiting', count: 0, seen: true},
    alcance: {fiel: 'ok', porte: 'ok'}},
  {id: 'received', nome: 'popover com uma foto recebida (received)', vivo: true,
    fluxo: {state: 'received', count: 1, seen: false},
    alcance: {fiel: 'ok', porte: 'ok'}},
  {id: 'stopped', nome: 'popover parado (stopped)', vivo: false,
    fluxo: {state: 'stopped', count: 0, seen: false},
    alcance: {fiel: 'ok', porte: 'ok'}, tela: 'phone-stopped'},
  {id: 'expired', nome: 'popover desligado por ociosidade (expired)', vivo: false,
    fluxo: {state: 'expired', count: 0, seen: false},
    alcance: {fiel: 'ok', porte: 'ok'}},
  {id: 'error', nome: 'popover sem rede local (error)', vivo: false,
    fluxo: {state: 'error', count: 0, seen: false},
    alcance: {fiel: 'ok', porte: 'ok'}},
]);

/* Sonda phone-estados-sonda/phone-expired-sonda: estados extras do par
   phonepar. `seen` e `received` usam o loopback nas costuras existentes (fiel
   `LEARNING_DESK_PHONE_HOST` em `DESK_TEST=1`, porte `SUMMA_NATIVO_PHONE_HOST`);
   `error` força TEST-NET-1 (192.0.2.1), cujo bind falha localmente sem tráfego;
   `expired` usa o loopback e NENHUM GET/POST: a ociosidade real de 600 s sem
   pedido válido desliga o host (`phone-host.cjs:157`, `phone.rs:34,390`) e o
   teto abaixo cobre essa espera longa (sem variável/flag nova). */
export const ESTADOS_SONDA_PHONE = Object.freeze(['seen', 'received', 'error', 'expired']);
export const LIMITE_OCIOSIDADE_MS = 700000;
export const HOST_PHONE_LOOPBACK = '127.0.0.1';
export const HOST_PHONE_TESTNET = '192.0.2.1';
export const CHAVE_SONDA_PHONEPAR = 'sonda-phonepar';
export const CHAVE_SEGUNDO_DESPEJO = 'sonda-phonepar-2';
export const CHAVE_PEDIDO_SEGUNDO_DESPEJO = 'sonda-phonepar-2-pedido';
/** Estados do par phonepar na ordem fixa de captura (popover/pagina + sonda). */
export const ESTADOS_PHONEPAR = Object.freeze(['popover', 'pagina', ...ESTADOS_SONDA_PHONE]);

/** @param {string} id @returns {'seen'|'received'|'error'|'expired'} */
function estadoSondaPhone(id) {
  if (id !== 'seen' && id !== 'received' && id !== 'error' && id !== 'expired') {
    throw new Error(`sonda phone: recebido estado ${JSON.stringify(id)}; esperado um de seen, received, error, expired`);
  }
  return id;
}

/** Host forçado da fase do par phonepar. @param {string} id */
export function hostDoSondaPhone(id) {
  const estado = estadoSondaPhone(id);
  return estado === 'error' ? HOST_PHONE_TESTNET : HOST_PHONE_LOOPBACK;
}

/**
 * Filtro de estados aceito pelo CLI do phonepar (CSV fechado). Vazio ou
 * ausente devolve os seis na ordem fixa; duplicatas saem e a ordem é sempre a
 * fixa; valor desconhecido recusa nomeando recebido e esperado.
 * @param {string | null | undefined} [arg] @returns {string[]}
 */
export function resolverEstadosPhonepar(arg) {
  const texto = arg == null ? '' : String(arg).trim();
  if (!texto) return [...ESTADOS_PHONEPAR];
  const escolhidos = new Set();
  for (const item of texto.split(',')) {
    const estado = item.trim();
    if (!ESTADOS_PHONEPAR.includes(estado)) {
      throw new Error(`estados phonepar: recebido ${JSON.stringify(estado)}; esperado um de ${ESTADOS_PHONEPAR.join(', ')}`);
    }
    escolhidos.add(estado);
  }
  return ESTADOS_PHONEPAR.filter((estado) => escolhidos.has(estado));
}

/** Temas aceitos pelo CLI do phonepar (ambos|claro|escuro). @param {string} arg */
export function resolverTemasPhonepar(arg) {
  if (arg === 'ambos') return ['claro', 'escuro'];
  if (arg === 'claro' || arg === 'escuro') return [arg];
  throw new Error(`tema: recebido ${JSON.stringify(arg)}; esperado claro|escuro|ambos`);
}

/** JPEG sintético mínimo, byte a byte igual ao `jpeg_sintetico` do teste Rust
 *  (`phone.rs:990-1001`): SOI, APP0 JFIF, SOS, dados, EOI. @returns {Buffer} */
export function jpegSintetico() {
  return Buffer.from([
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x07, 0x4a, 0x46, 0x49, 0x46, 0x00,
    0xff, 0xda, 0x00, 0x06, 0x01, 0x02, 0x03, 0x04,
    0x09, 0x09, 0x09, 0xff, 0xd9,
  ]);
}

/** URL do host tem de ser loopback (127.0.0.1:<porta>/<token>); recusa qualquer outra. @param {string} url */
export function exigirUrlLoopback(url) {
  const texto = String(url || '');
  if (!/^http:\/\/127\.0\.0\.1:\d+\/[A-Za-z0-9_-]+$/.test(texto)) {
    throw new Error(`URL do host fora do loopback: recebido ${JSON.stringify(texto)}; esperado http://127.0.0.1:<porta>/<token>`);
  }
  return texto;
}

/** Rota do POST da foto (1.5.3 `phone-host.cjs:171`): GET/POST só no loopback. @param {string} url */
export function urlDoPost(url) {
  return `${exigirUrlLoopback(url)}/photo`;
}

/** Pedido do segundo despejo do porte, em base64 UTF-8 (canal ggb-kept). @param {string} id */
export function b64PedidoSegundoDespejo(id) {
  const estado = estadoSondaPhone(id);
  if (estado === 'error') {
    throw new Error(`pedido do segundo despejo: recebido estado ${JSON.stringify(id)}; esperado seen, received ou expired (error despeja sem QR pelo ramo próprio)`);
  }
  const texto = TEXTO_ESTADO_PHONE[estado];
  return Buffer.from(JSON.stringify({estado, texto}), 'utf8').toString('base64');
}

function canonizar(valor) {
  if (valor === null || typeof valor !== 'object') {
    if (valor === undefined) return 'null';
    if (typeof valor === 'number' && !Number.isFinite(valor)) return 'null';
    return JSON.stringify(valor);
  }
  if (Array.isArray(valor)) return `[${valor.map((item) => canonizar(item === undefined ? null : item)).join(',')}]`;
  const chaves = Object.keys(valor).filter((chave) => valor[chave] !== undefined).sort();
  return `{${chaves.map((chave) => `${JSON.stringify(chave)}:${canonizar(valor[chave])}`).join(',')}}`;
}

/** Lista congelada dos seis estados (com texto, fluxo, alcance e bloqueio). */
export const ESTADOS_PHONE = Object.freeze(DEFS.map((def) => Object.freeze({
  ...def,
  texto: TEXTO_ESTADO_PHONE[/** @type {keyof typeof TEXTO_ESTADO_PHONE} */ (def.id)],
  fluxo: Object.freeze({...def.fluxo}),
  alcance: Object.freeze({...def.alcance}),
})));

/** Definição do estado; recusa com recebido/esperado fora da lista fechada. @param {string} id */
export function estadoPhone(id) {
  const definicao = ESTADOS_PHONE.find((e) => e.id === id);
  if (!definicao) {
    throw new Error(`estado phone: recebido ${JSON.stringify(id)}; esperado um de ${ESTADOS_PHONE.map((e) => e.id).join(', ')}`);
  }
  return definicao;
}

/** Hash sha256 do contrato de estado (id, fluxo, texto, vivo e alcance). @param {string} id */
export function hashEstadoPhone(id) {
  const definicao = estadoPhone(id);
  return createHash('sha256').update(canonizar({
    id: definicao.id,
    fluxo: definicao.fluxo,
    texto: definicao.texto,
    vivo: definicao.vivo,
    alcance: definicao.alcance,
  }), 'utf8').digest('hex');
}

/**
 * Valida o escopo `#phone-pop` de um despejo para o estado pedido: o texto de
 * `#phone-state`, o QR/endereço/Parar dos estados vivos e o `Ligar de novo`
 * dos desligados. Recusa nomeando recebido e esperado.
 * @param {string} id @param {Array<Record<string, any>>} linhas @param {{lado?: string}} [opcoes]
 */
export function validarPhoneEstado(id, linhas, opcoes = {}) {
  const definicao = estadoPhone(id);
  const lado = opcoes.lado || '?';
  const prefixo = `estado ${id} (${lado})`;
  const lista = Array.isArray(linhas) ? linhas : [];
  if (!lista.length) {
    throw new Error(`${prefixo}: recebido despejo sem linhas no escopo #phone-pop; esperado o popover visível com ${JSON.stringify(definicao.texto)}`);
  }
  /** @param {string} nome @returns {Array<Record<string, any>>} */
  const porId = (nome) => lista.filter((l) => String(l?.attrs?.id || '') === nome);
  /** @param {string} nome @param {string} comoFalta @returns {Record<string, any>} */
  const exigirUm = (nome, comoFalta) => {
    const achados = porId(nome);
    if (achados.length !== 1) {
      throw new Error(`${prefixo}: recebido ${achados.length} elemento(s) #${nome}; esperado exatamente 1 (${comoFalta})`);
    }
    return achados[0];
  };
  /** @param {string} nome */
  const exigirAusente = (nome) => {
    const achados = porId(nome);
    if (achados.length) {
      throw new Error(`${prefixo}: recebido ${achados.length} elemento(s) #${nome}; esperado nenhum (${definicao.vivo ? 'estado vivo não mostra o botão de religar' : 'estado desligado não mostra QR/endereço/Parar'})`);
    }
  };
  exigirUm('phone-pop', `popover do estado ${id}`);
  const estado = exigirUm('phone-state', `texto ${JSON.stringify(definicao.texto)}`);
  const texto = String(estado.texto || '').trim();
  if (texto !== definicao.texto) {
    throw new Error(`${prefixo}: recebido #phone-state ${JSON.stringify(texto)}; esperado ${JSON.stringify(definicao.texto)}`);
  }
  if (definicao.vivo) {
    exigirUm('phone-qr', 'QR no ar');
    exigirUm('phone-address-row', 'linha do endereço digitável');
    const endereco = exigirUm('phone-address', 'URL do host para o celular');
    const url = String(endereco.texto || '').trim();
    if (!/^http:\/\//.test(url)) {
      throw new Error(`${prefixo}: recebido #phone-address ${JSON.stringify(url)}; esperado http://<endereço>:<porta>/<token>`);
    }
    const parar = exigirUm('phone-stop', 'botão Parar');
    if (String(parar.texto || '').trim() !== TEXTO_PARAR) {
      throw new Error(`${prefixo}: recebido botão Parar ${JSON.stringify(parar.texto || '')}; esperado ${JSON.stringify(TEXTO_PARAR)}`);
    }
    exigirAusente('phone-restart');
  } else {
    exigirAusente('phone-qr');
    exigirAusente('phone-address-row');
    exigirAusente('phone-address');
    exigirAusente('phone-stop');
    exigirAusente('phone-hint');
    const religar = exigirUm('phone-restart', 'botão Ligar de novo no estado desligado');
    if (String(religar.texto || '').trim() !== TEXTO_LIGAR_DE_NOVO) {
      throw new Error(`${prefixo}: recebido botão religar ${JSON.stringify(religar.texto || '')}; esperado ${JSON.stringify(TEXTO_LIGAR_DE_NOVO)}`);
    }
  }
}

/**
 * Valida um despejo no formato compacto do `despejarEstrutura` (ou expandido):
 * expande, recorta a subárvore `#phone-pop` e delega a `validarPhoneEstado`.
 * @param {string} id @param {object|Array<Record<string, any>>} despejo @param {{lado?: string}} [opcoes]
 */
export function validarDespejoPhone(id, despejo, opcoes = {}) {
  const {linhas} = expandirDespejo(despejo);
  const pop = linhas.find((l) => String(l?.attrs?.id || '') === 'phone-pop');
  if (!pop) {
    throw new Error(`estado ${id} (${opcoes.lado || '?'}): recebido despejo sem #phone-pop; esperado o popover visível`);
  }
  validarPhoneEstado(id, filtrarEscopo(linhas, String(pop.caminho)), opcoes);
}
