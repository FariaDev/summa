// @ts-check
/* Classificação das falhas do turno OpenCode no shim (#577): espelho do
   núcleo fiel `desk/src/agents/opencode-failure.mts` +
   `opencode-provider-auth.mts`, com as frases curtas que a janela mostra.
   O texto cru do provedor nunca entra na frase da conversa: ele vai só para
   o desk.log, redigido como no `redactErrorDetail` fiel. */

import CATALOGO_LOG_PT_BR from './src/locales/pt-BR.json' with {type: 'json'};

/** O mesmo catálogo, para o relatório reconhecer as frases do app no log. */
export const CATALOGO_DO_LOG = CATALOGO_LOG_PT_BR;

/** Mensagem marcada do catálogo (`message(key, args)` de `src/i18n.mjs:103`):
 *  o renderer resolve o idioma e reconhece chaves como o limite do grátis. */
function marcaCatalogo(/** @type {string} */ chave, /** @type {Record<string, string | number>} */ args = {}) {
  const escapar = (/** @type {string} */ texto) => texto
    .replaceAll('\uE002', '\uE002\uE002')
    .replaceAll('\uE000', '\uE002\uE000')
    .replaceAll('\uE001', '\uE002\uE001');
  const pares = Object.entries(args).flatMap(([nome, valor]) => [nome, escapar(String(valor))]);
  return [`\uE000${chave}`, ...pares].join('\uE001');
}

/* `opencode-http.cjs:21,142-144` fiel: recusa provada é só estes status; os
   demais (500/503/202/200 sem item) são incerteza (`opencode-delivery.cjs:96-116`,
   `opencode-compaction.cjs:140-144`). O mesmo classificador vale para o tutor
   principal, o refazer, a compactação e o chat lateral. */
export const STATUS_RECUSA_HTTP = Object.freeze([400, 401, 404, 409]);

/** @param {unknown} status @returns {boolean} */
export function ehRecusaHttp(status) {
  return STATUS_RECUSA_HTTP.includes(Number(status));
}

/**
 * O `deliveryCore.outcome(accepted, !accepted && !isRefusal(status))` fiel
 * (`opencode-delivery.cjs:98-116`): resposta aceita, recusa provada ou incerteza.
 * @param {boolean} aceita
 * @param {unknown} status
 * @returns {'aceita' | 'recusa' | 'incerta'}
 */
export function classificarRespostaHttp(aceita, status) {
  if (aceita) return 'aceita';
  return ehRecusaHttp(status) ? 'recusa' : 'incerta';
}

export const MSG_MODELO_INDISPONIVEL = marcaCatalogo('opencode.controls.turnUnavailable');
export const MSG_MODELO_TROCADO = marcaCatalogo('opencode.controls.savedUnavailableRetry');
export const MSG_MODELO_ESCOLHA = marcaCatalogo('opencode.controls.savedUnavailablePick');
export const MSG_PROVEDOR_FALHOU = marcaCatalogo('opencode.event.providerFailed');
export const MSG_TURNO_FALHOU = marcaCatalogo('opencode.event.turnFailed');
export const MSG_CONTA_SEM_PROVEDOR = marcaCatalogo('opencode.event.providerAuthNoProvider');
export const MSG_PERMISSAO_RECUSADA = marcaCatalogo('opencode.permission.refused');
export const MSG_COMPACTACAO_FALHOU = marcaCatalogo('opencode.compact.failed');
export const MSG_COMPACTACAO_OCUPADA = marcaCatalogo('opencode.compact.busy');
export const MSG_COMPACTACAO_RECUSADA = marcaCatalogo('err.opencode.refused', {action: 'opencode.action.compact'});
export const MSG_COMPACTACAO_INCONFIRMADA = marcaCatalogo('err.opencode.unconfirmed', {action: 'opencode.action.compact'});
export const MSG_COMPACTACAO_PERDIDA = marcaCatalogo('opencode.compact.lost');
export const MSG_OPENCODE_INALCANCAVEL = marcaCatalogo('err.opencode.unreachable');
export const MSG_COMPACTADA = marcaCatalogo('opencode.compacted');
export const MSG_GRATIS_RECUSADO = marcaCatalogo('opencode.event.freeTier');
export const MSG_GRATIS_LIMITE = marcaCatalogo('opencode.event.freeLimit');
export const MSG_REDE = marcaCatalogo('opencode.event.network');
export const MSG_SERVICO_INALCANCAVEL = marcaCatalogo('opencode.event.providerUnreachable');

/** @param {unknown} v @returns {v is Record<string, any>} */
const ehObjetoTutorFalha = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** @param {unknown} raw @returns {string} */
export function textoDoErro(raw) {
  if (typeof raw === 'string') return raw;
  if (!ehObjetoTutorFalha(raw)) return '';
  if (typeof raw.message === 'string') return raw.message;
  return ehObjetoTutorFalha(raw.data) && typeof raw.data.message === 'string' ? raw.data.message : '';
}

/** @param {unknown} raw @returns {any[]} */
function cadeiaDoErroTutorFalha(raw) {
  /** @type {any[]} */
  const cadeia = [];
  let no = raw;
  for (let nivel = 0; nivel < 3 && (typeof no === 'string' || ehObjetoTutorFalha(no)); nivel++) {
    cadeia.push(no);
    if (!ehObjetoTutorFalha(no)) break;
    no = no.cause;
  }
  return cadeia;
}

/** @param {unknown} raw @returns {string} */
function textoDeBuscaTutorFalha(raw) {
  return cadeiaDoErroTutorFalha(raw).map((no) => {
    if (typeof no === 'string') return no;
    if (!ehObjetoTutorFalha(no)) return '';
    const tipo = typeof no.type === 'string' ? no.type : typeof no.code === 'string' ? no.code : '';
    const corpo = ehObjetoTutorFalha(no.response) ? String(no.response.body || '') : '';
    return `${tipo} ${textoDoErro(no)} ${corpo}`;
  }).filter(Boolean).join('\n');
}

/** @param {unknown} raw @returns {string} */
export function detalheDoErro(raw) {
  return textoDeBuscaTutorFalha(raw).trim().slice(0, 400);
}

/**
 * O `unreachable` fiel do cliente HTTP (`opencode-http.cjs:60-69`): falha de
 * transporte vira erro marcado do catálogo com incerteza — o servidor pode
 * ter recebido. A classe vem dos campos estruturados da rejeição do Rust
 * (`code`, `timeout`, `status`), nunca do texto da mensagem recebida.
 * @param {unknown} causa valor bruto da rejeição do invoke
 * @returns {Error & {uncertain: true, notSent: false, code: string, timeout: boolean, status?: number}}
 */
export function erroDeTransporteTutor(causa) {
  const bruto = ehObjetoTutorFalha(causa) ? causa : {};
  const tempoEsgotado = bruto.timeout === true || String(bruto.code || '') === 'timeout' || String(bruto.name || '') === 'TimeoutError';
  return Object.assign(Error(MSG_OPENCODE_INALCANCAVEL), {
    uncertain: true,
    notSent: false,
    code: tempoEsgotado ? 'timeout' : String(bruto.code || ''),
    timeout: tempoEsgotado,
    ...(typeof bruto.status === 'number' ? {status: bruto.status} : {}),
  });
}

const RECUSA_MODELO_TUTOR = /provider[._ -]?no-route|model[._ -]?unavailable|model[._ -]?not[._ -]?found|model is not supported|models?\/[\w.-]+\s+(?:does not exist|is not found)|models?\b[\s:'"`]*[\w][\w.-]*['"`]?\s+(?:does not exist|is not found)|models?\s+(?:does not exist|is not found)/i;

/** @param {unknown} raw @returns {boolean} */
export function ehRecusaDeModelo(raw) {
  if (typeof raw === 'string') return RECUSA_MODELO_TUTOR.test(raw);
  if (!ehObjetoTutorFalha(raw)) return false;
  return raw.modelRefusal === true || RECUSA_MODELO_TUTOR.test(textoDeBuscaTutorFalha(raw));
}

/** @param {unknown} raw @returns {boolean} */
export function ehRecusaDeConta(raw) {
  const nos = cadeiaDoErroTutorFalha(raw).filter(ehObjetoTutorFalha);
  if (nos.some((no) => Number(no.status) === 401 || String(no.reason || '') === 'authentication')) return true;
  const estruturado = nos.map((no) => `${typeof no.type === 'string' ? no.type : ''} ${typeof no.code === 'string' ? no.code : ''}`).join('\n');
  if (/unauthorized|authentication/i.test(estruturado)) return true;
  return /\b401\b|invalid[._ -]?grant|invalid[._ -]?credential|invalid[._ -]?api[._ -]?key|refresh token is invalid|invalid refresh token/i.test(textoDeBuscaTutorFalha(raw));
}

/* Códigos que provam falta de rede (DNS, roteamento, tempo esgotado) e
   recusa local/TLS (porta parada, certificado vencido ou autoassinado). */
const CODIGOS_REDE = ['ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH', 'ETIMEDOUT'];
const CODIGOS_INALCANCAVEL = ['ECONNREFUSED'];

/** @param {unknown} raw @returns {string[]} */
function codigosDoErro(raw) {
  return cadeiaDoErroTutorFalha(raw).filter(ehObjetoTutorFalha).map((no) => (typeof no.code === 'string' ? no.code.toUpperCase() : ''));
}

/** @param {unknown} raw @returns {string} */
function mensagensEmCadeia(raw) {
  return cadeiaDoErroTutorFalha(raw).map((no) => textoDoErro(no)).filter(Boolean).join('\n');
}

/** @param {unknown} raw @returns {boolean} */
export function ehGratisRecusado(raw) {
  if (!ehObjetoTutorFalha(raw) || raw.status !== 403) return false;
  const resposta = ehObjetoTutorFalha(raw.response) ? raw.response : {};
  return String(resposta.body ?? '').includes('FreeTierError');
}

/** @param {unknown} raw @returns {boolean} */
export function ehGratisLimite(raw) {
  if (ehObjetoTutorFalha(raw) && String(raw.type) === 'provider.free-limit') return true;
  if (ehObjetoTutorFalha(raw) && Number(raw.status) === 429) {
    const resposta = ehObjetoTutorFalha(raw.response) ? raw.response : {};
    if (String(resposta.body ?? '').includes('FreeUsageLimitError')) return true;
  }
  return /free usage limit reached|freeusagelimit/i.test(textoDoErro(raw));
}

/** @param {unknown} raw @returns {boolean} */
export function ehServicoInalcancavel(raw) {
  const codigos = codigosDoErro(raw);
  if (codigos.some((codigo) => CODIGOS_INALCANCAVEL.includes(codigo) || codigo.startsWith('CERT_') || codigo.startsWith('ERR_TLS') || codigo.startsWith('ERR_SSL'))) return true;
  return /connection refused|ECONNREFUSED|certificad|certificate|self[ -]signed|unable to verify|fails to verify|SSL handshake|\bTLS\b|model is offline/i.test(mensagensEmCadeia(raw));
}

/** @param {unknown} raw @returns {boolean} */
export function ehErroDeRede(raw) {
  const codigos = codigosDoErro(raw);
  if (codigos.some((codigo) => CODIGOS_REDE.includes(codigo))) return true;
  const texto = mensagensEmCadeia(raw);
  if (/getaddrinfo|network error|ERR_INTERNET_DISCONNECTED|internet desconectada|sem (conex[aã]o|internet|rede)|appears to be offline|you're offline|está offline/i.test(texto)) return true;
  return /fetch failed|failed to fetch/i.test(texto);
}

/** @param {unknown} raw @returns {string} */
export function mensagemFalhaProvedor(raw) {
  if (ehGratisLimite(raw)) return MSG_GRATIS_LIMITE;
  if (ehGratisRecusado(raw)) return MSG_GRATIS_RECUSADO;
  if (ehServicoInalcancavel(raw)) return MSG_SERVICO_INALCANCAVEL;
  if (ehErroDeRede(raw)) return MSG_REDE;
  return detalheDoErro(raw) ? MSG_PROVEDOR_FALHOU : MSG_TURNO_FALHOU;
}

/**
 * O `turnErrorPayload` fiel: frase curta traduzida e, só na conta recusada e
 * no fallback sem classe, o detalhe cru que vai ao desk.log (nunca à conversa).
 * @param {unknown} falha @returns {{mensagem: string, auth: boolean, detalhe: string}}
 */
export function cargaDeErroDoTurno(falha) {
  const auth = ehRecusaDeConta(falha);
  const mensagem = auth ? MSG_CONTA_SEM_PROVEDOR : mensagemFalhaProvedor(falha);
  const fallback = mensagem === MSG_PROVEDOR_FALHOU;
  return {mensagem, auth, detalhe: auth || fallback ? detalheDoErro(falha) : ''};
}

/**
 * O `redactErrorDetail` fiel (`opencode-delivery.cjs:126`): o detalhe cru do
 * desk.log não leva segredo nem caminho pessoal.
 * @param {unknown} valor @returns {string}
 */
export function redigirDetalheDoErro(valor) {
  return String(valor || '')
    .replace(/(?:[A-Za-z]:)?[\\/]Users[\\/][^\\/\\s"':]+/gi, '~')
    .replace(/\/(?:Users|home)\/[^/\s"':]+/g, '~')
    .replace(/((?:api[\s_-]?key|(?:access|refresh)[\s_-]?token|token|password|secret|authorization)["']?\s*[:=]\s*["']?(?:Bearer\s+)?)[^\s"',}]+/gi, '$1***')
    .replace(/(\bkey["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, '$1***')
    .replace(/\bBearer\s+\S+/gi, 'Bearer ***')
    .replace(/\b(sk-|xai-|gsk_|AIza)[A-Za-z0-9_-]{8,}/g, '$1***')
    .slice(0, 400);
}

/**
 * Estado de corrida da recuperação de modelo recusado no turno: o
 * `selectionEpoch`/`deliveryEpoch`/`recoveryTurn`/`modelRecovery` de
 * `opencode-adapter.cjs` com `sameRefusal`/`recoverSelection` de
 * `opencode-adapter-controls.mts`. Cada espera é seguida pelo guarda: um
 * aviso atrasado não pisa na escolha do aluno nem em outro turno.
 * @param {{
 *   lerSelecao: () => {model: string, effort?: string | null, name?: string} | null,
 *   buscarPadrao: () => Promise<{model: string, effort?: string | null, name?: string} | null>,
 *   aplicarNaSessao: (modelo: string) => Promise<boolean>,
 *   definirSelecao: (selecao: {model: string, effort?: string | null, name?: string} | null) => Promise<void>,
 *   avisar: (info: {turnKey: string, aplicado: boolean}) => void,
 *   logar?: (linha: string) => void,
 * }} deps
 */
export function criarRecuperacaoModelo({lerSelecao, buscarPadrao, aplicarNaSessao, definirSelecao, avisar, logar = () => {}}) {
  let epocaSelecao = 0;
  let epocaEntrega = 0;
  let turnoAtual = '';
  let turnoRecuperado = '';
  /** @type {Promise<void> | null} */
  let recuperacao = null;

  /** @param {string} modelo @param {string} turno @param {number} epoca @param {number} entrega */
  const mesmoRecusado = (modelo, turno, epoca, entrega) => epocaSelecao === epoca
    && epocaEntrega === entrega
    && String(lerSelecao()?.model || '') === modelo
    && turnoAtual === turno;

  /** @param {{turnKey?: string, model?: string}} [info] */
  async function recuperar(info = {}) {
    const turno = String(info.turnKey || '');
    const inicial = lerSelecao();
    const salvo = String(info.model || inicial?.model || '');
    if (!salvo || !turno || turnoRecuperado === turno) return;
    turnoRecuperado = turno;
    const epoca = epocaSelecao;
    const entrega = epocaEntrega;
    const rodando = (async () => {
      const padrao = await buscarPadrao();
      if (!mesmoRecusado(salvo, turno, epoca, entrega)) return;
      let aplicado = false;
      if (padrao?.model && padrao.model !== salvo) {
        /* O padrão entra na seleção antes do POST (#657): mesmo com envio
           novo ou escolha do aluno no meio, a seleção ativa é a aplicada. */
        await definirSelecao({model: padrao.model, effort: padrao.effort ?? null, ...(padrao.name ? {name: padrao.name} : {})});
        aplicado = await aplicarNaSessao(padrao.model);
        if (!mesmoRecusado(padrao.model, turno, epoca, entrega)) {
          if (aplicado) avisar({turnKey: turno, aplicado: true});
          return;
        }
      }
      if (!aplicado && String(lerSelecao()?.model || '') !== salvo) {
        await definirSelecao({model: salvo, effort: inicial?.effort ?? null, ...(inicial?.name ? {name: inicial.name} : {})});
      }
      avisar({turnKey: turno, aplicado});
    })();
    recuperacao = rodando;
    try { await rodando; }
    catch (erro) { logar(`modelo padrão não aplicado: ${erro?.message || erro}`); }
    finally { if (recuperacao === rodando) recuperacao = null; }
  }

  return {
    recuperar,
    /** `setControls` fiel: a escolha do aluno conta antes de qualquer espera. */
    escolhaDoAluno() {
      epocaSelecao += 1;
      return recuperacao ? recuperacao.catch(() => {}) : Promise.resolve();
    },
    /** `deliverPrompt`/`deliverCommand` fiel: época nova antes do POST (a recusa antes do aceite invalida o atraso). */
    novaEntrega() {
      epocaEntrega += 1;
    },
    /** `openTurn` fiel: o turno aceito é o dono do próximo aviso. */
    abrirTurno(turno) {
      turnoAtual = String(turno || '');
    },
  };
}

/* `opencode-provider-auth.mts:15`: só os provedores que o app mostra pelo nome. */
const ROTULO_PROVEDOR_TUTOR = {openai: 'opencodeProviders.chatgpt', xai: 'opencodeProviders.grok'};

/** @param {string} modelo `provider/id` do turno @returns {string} */
export function mensagemRecusaConta(modelo) {
  const bruto = String(modelo || '').trim();
  const corte = bruto.indexOf('/');
  const provedor = corte > 0 ? bruto.slice(0, corte).trim() : '';
  if (!provedor) return MSG_CONTA_SEM_PROVEDOR;
  const rotulo = ROTULO_PROVEDOR_TUTOR[/** @type {keyof typeof ROTULO_PROVEDOR_TUTOR} */ (provedor)];
  return marcaCatalogo('opencode.event.providerAuth', {provider: rotulo ? marcaCatalogo(rotulo) : provedor});
}

/* Textos em pt-BR do catálogo fiel (`desk/src/locales/pt-BR.json`) usados
   pelo `logText` da 1.5.3 nas linhas de log do tutor: `languageHost.logText`
   traduz a mensagem marcada antes de gravar no desk.log (o log é sempre em
   português, independente do idioma da UI). O mapa é a fonte única
   `src/locales/pt-BR.json`, embutida por `scripts/gerar-shim-casca.mjs`: não
   é lista à mão, então qualquer chave do catálogo traduz. */

/** @param {string} body @returns {string[]} */
function dividirMensagemEscapada(body) {
  /** @type {string[]} */
  const partes = [];
  let parte = '';
  for (let i = 0; i < body.length; i += 1) {
    const char = body[i];
    if (char === '\uE002') {
      const next = body[i + 1];
      if (next === '\uE000' || next === '\uE001' || next === '\uE002') {
        parte += next;
        i += 1;
      } else parte += char;
      continue;
    }
    if (char === '\uE001') {
      partes.push(parte);
      parte = '';
      continue;
    }
    parte += char;
  }
  partes.push(parte);
  return partes;
}

/** @param {string} encoded @returns {string} */
function traduzirMensagemMarcada(encoded) {
  const [chave, ...pares] = dividirMensagemEscapada(encoded.slice(1));
  const frase = CATALOGO_LOG_PT_BR[/** @type {keyof typeof CATALOGO_LOG_PT_BR} */ (chave)];
  if (frase === undefined) return chave;
  /** @type {Record<string, string>} */
  const args = {};
  for (let i = 0; i + 1 < pares.length; i += 2) args[pares[i]] = pares[i + 1];
  return frase.replace(/\{(\w+)(?::(number|key))?\}/g, (todo, nome, tipo = '') => {
    if (!(nome in args)) return todo;
    const valor = args[nome];
    if (valor.startsWith('\uE000')) return traduzirMensagemMarcada(valor);
    if (tipo === 'key') return CATALOGO_LOG_PT_BR[/** @type {keyof typeof CATALOGO_LOG_PT_BR} */ (valor)] ?? valor;
    return valor;
  });
}

/**
 * O `logText` fiel (`language-host.cjs:75`; i18n em pt-BR): mensagem marcada
 * vira a frase do catálogo pt-BR; texto comum passa como veio. Usado nas
 * linhas do desk.log que herdam o texto de erro do tutor.
 * @param {unknown} raw
 * @returns {string}
 */
export function textoLogTutorPtBr(raw) {
  const texto = String(raw ?? '');
  if (!texto.startsWith('\uE000')) return texto;
  return traduzirMensagemMarcada(texto);
}
