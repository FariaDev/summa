// @ts-check
/* URLs e origens dos protocolos customizados da Mesa. O wry expõe o mesmo
   documento como `<esquema>://<host>` no macOS/Linux e como
   `http://<esquema>.<host>` no Windows (a forma `https` existe quando o
   webview é configurado assim; o porte usa o default `http`). Centralizar
   aqui evita validar `postMessage` ou montar iframe com a literal de um só
   sistema. */

const PADRAO_ESQUEMA = /^[a-z][a-z0-9+.-]*$/;
const PADRAO_HOST_CUSTOM = /^[a-z0-9][a-z0-9.-]*$/;
const SUFIXO_HOST_ATIVIDADE_WINDOWS = '.mesa-activity.localhost';
const PADRAO_HOST_ATIVIDADE = /^(?:act|pv|prv)-[a-z0-9][a-z0-9-]{2,63}--v([1-9][0-9]{0,6})$/;

/** @param {string} nome @param {unknown} valor @param {string} esperado @returns {Error} */
function erroProtocolo(nome, valor, esperado) {
  return new Error(`protocolo custom: ${nome} recebeu ${JSON.stringify(valor)}; esperado ${esperado}.`);
}

/** @param {string} valor @returns {boolean} userAgent do WebView2/Chromium no Windows */
export function ehWindowsWebView(valor = '') {
  const ua = valor || (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  return /windows nt/i.test(ua);
}

/** @param {string} esquema @param {string} host @param {string} caminho */
function validarPedaco(esquema, host, caminho) {
  if (!PADRAO_ESQUEMA.test(esquema)) throw erroProtocolo('esquema', esquema, 'scheme minúsculo de URL');
  if (!PADRAO_HOST_CUSTOM.test(host) || host.includes('..')) throw erroProtocolo('host', host, 'host interno minúsculo, sem userinfo nem porta');
  if (!/^\/[^\s#]*$/.test(caminho)) throw erroProtocolo('caminho', caminho, 'caminho absoluto sem hash');
}

/**
 * URL real do documento customizado na plataforma corrente.
 * @param {string} esquema @param {string} host @param {string} caminho
 * @param {{windows?: boolean, https?: boolean}} [opcoes] testes podem fixar a plataforma
 * @returns {string}
 */
export function urlProtocoloCustom(esquema, host, caminho, opcoes = {}) {
  validarPedaco(esquema, host, caminho);
  const windows = typeof opcoes.windows === 'boolean' ? opcoes.windows : ehWindowsWebView();
  if (!windows) return `${esquema}://${host}${caminho}`;
  const externo = opcoes.https === true ? 'https' : 'http';
  return `${externo}://${esquema}.${host}${caminho}`;
}

/**
 * Origem real do documento customizado na plataforma corrente (sem `/`).
 * @param {string} esquema @param {string} host @param {{windows?: boolean, https?: boolean}} [opcoes]
 * @returns {string}
 */
export function origemProtocoloCustom(esquema, host, opcoes = {}) {
  return urlProtocoloCustom(esquema, host, '/', opcoes).slice(0, -1);
}

/** @param {string} caminho @param {{windows?: boolean, https?: boolean}} [opcoes] @returns {string} */
export function urlMesaGgb(caminho, opcoes = {}) {
  return urlProtocoloCustom('mesa-ggb', 'app', caminho, opcoes);
}

/** @param {{windows?: boolean, https?: boolean}} [opcoes] @returns {string} */
export function origemMesaGgb(opcoes = {}) {
  return origemProtocoloCustom('mesa-ggb', 'app', opcoes);
}

/**
 * @param {string} id @param {number|string} versao @param {string} caminho
 * @param {{windows?: boolean, https?: boolean}} [opcoes] @returns {string}
 */
export function urlMesaActivity(id, versao, caminho = '/index.html', opcoes = {}) {
  const host = `${String(id)}--v${String(versao)}`;
  const windows = typeof opcoes.windows === 'boolean' ? opcoes.windows : ehWindowsWebView();
  const final = windows ? hostAtividadeComSufixoWindows(host) : host;
  if (!final) throw erroProtocolo('host de atividade', host, '(act|pv|prv)-<id>--v<1..1000000>');
  return urlProtocoloCustom('mesa-activity', final, caminho, opcoes);
}

/**
 * Host de atividade na forma com sufixo loopback exigida no workaround do
 * Windows. Aceita a forma canônica ou a já sufixada; qualquer userinfo,
 * porta, subdomínio extra ou revisão fora da gramática volta `null` para o
 * chamador NÃO transformar a URL (o handler Rust segue rejeitando-a).
 * @param {string} host @returns {string|null}
 */
export function hostAtividadeComSufixoWindows(host) {
  const canonico = host.endsWith(SUFIXO_HOST_ATIVIDADE_WINDOWS)
    ? host.slice(0, -SUFIXO_HOST_ATIVIDADE_WINDOWS.length)
    : host;
  const achado = PADRAO_HOST_ATIVIDADE.exec(canonico);
  if (!achado || canonico.length > 78 || Number(achado[1]) > 1000000) return null;
  return `${canonico}${SUFIXO_HOST_ATIVIDADE_WINDOWS}`;
}

/**
 * Forma carregável no Windows de uma URL canônica `mesa-*`. Fora do Windows
 * o texto volta intacto; no Windows o wry publica `<esquema>://<host>` como
 * `http(s)://<esquema>.<host>` e o handler reverte essa forma antes do Rust.
 * @param {string} texto URL canônica ou qualquer outra URL de iframe
 * @param {{windows?: boolean, https?: boolean}} [opcoes] testes podem fixar a plataforma
 * @returns {string}
 */
export function urlMesaCarregavel(texto, opcoes = {}) {
  const windows = typeof opcoes.windows === 'boolean' ? opcoes.windows : ehWindowsWebView();
  const bruta = String(texto);
  if (!windows) return bruta;
  const externo = opcoes.https === true ? 'https' : 'http';
  const prefixoGgb = 'mesa-ggb://';
  if (bruta.startsWith(prefixoGgb)) {
    const resto = bruta.slice(prefixoGgb.length);
    const corte = resto.search(/[/?#]/);
    const host = corte < 0 ? resto : resto.slice(0, corte);
    const cauda = corte < 0 ? '' : resto.slice(corte);
    /* Só o host canônico `app` vira `http://mesa-ggb.app`; host fora dele
       permanece na forma canônica inválida e nunca vira URL http de rede. */
    if (host === 'app') return `${externo}://mesa-ggb.app${cauda}`;
    return bruta;
  }
  const prefixoAtividade = 'mesa-activity://';
  if (bruta.startsWith(prefixoAtividade)) {
    const resto = bruta.slice(prefixoAtividade.length);
    const corte = resto.search(/[/?#]/);
    const host = corte < 0 ? resto : resto.slice(0, corte);
    const cauda = corte < 0 ? '' : resto.slice(corte);
    const comSufixo = hostAtividadeComSufixoWindows(host);
    /* Host inválido permanece na forma canônica inválida: o Rust devolve 404
       e o helper nunca vira uma rota para userinfo/porta/loopback. */
    if (!comSufixo) return bruta;
    return `${externo}://mesa-activity.${comSufixo}${cauda}`;
  }
  return bruta;
}

/**
 * Adaptação do renderer fiel sem tocar `casca-real/src`: o arquivo vendorizado
 * monta `mesa-activity://` em string literal, mas no WebView2 essa navegação de
 * iframe precisa chegar já na forma workaround. A reescrita fica restrita a
 * `src` de iframes e só aos dois esquemas internos; não é fronteira de
 * segurança (o parent é confiável), é compatibilidade de plataforma.
 * @param {{windows?: boolean, https?: boolean}} [opcoes] testes podem fixar a plataforma
 * @returns {boolean} true quando ao menos um ponto de escrita foi adaptado
 */
export function instalarReescritaIframesMesa(opcoes = {}) {
  const windows = typeof opcoes.windows === 'boolean' ? opcoes.windows : ehWindowsWebView();
  if (!windows || typeof window === 'undefined') return false;
  const construtor = window.HTMLIFrameElement;
  const proto = construtor && construtor.prototype;
  if (!proto) return false;
  let instalado = false;
  const descricaoSrc = Object.getOwnPropertyDescriptor(proto, 'src');
  if (descricaoSrc && descricaoSrc.configurable && typeof descricaoSrc.set === 'function') {
    const setterNativo = descricaoSrc.set;
    Object.defineProperty(proto, 'src', {
      ...descricaoSrc,
      /** @this {HTMLIFrameElement} @param {string} valor */
      set(valor) {
        setterNativo.call(this, urlMesaCarregavel(valor, opcoes));
      },
    });
    instalado = true;
  }
  const setAttributeNativo = proto.setAttribute;
  if (typeof setAttributeNativo === 'function') {
    Object.defineProperty(proto, 'setAttribute', {
      configurable: true,
      writable: true,
      /** @this {HTMLIFrameElement} @param {string} nome @param {string} valor */
      value(nome, valor) {
        const final = String(nome).toLowerCase() === 'src' ? urlMesaCarregavel(valor, opcoes) : valor;
        return setAttributeNativo.call(this, nome, final);
      },
    });
    instalado = true;
  }
  return instalado;
}

/**
 * Serializa origem mesmo quando `URL.origin` devolve `null` para esquema não
   especial; os hostnames dos protocolos da Mesa são ASCII internos.
 * @param {string} texto @returns {string} origem ou string vazia
 */
export function origemDeUrlTexto(texto) {
  try {
    const url = new URL(String(texto));
    if (url.origin && url.origin !== 'null') return url.origin;
    const achado = /^([a-z][a-z0-9+.-]*):\/\/([^\/?#]+)/i.exec(url.href);
    return achado ? `${achado[1].toLowerCase()}://${achado[2].toLowerCase()}` : '';
  } catch {
    return '';
  }
}

/**
 * Aceita só a origem exata da plataforma. O quadro GGB mantém
 * `allow-same-origin` justamente para a origem ser endereçável; `null` ou
 * origem ausente não é evidência de identidade e não entra.
 * @param {unknown} origem @param {string} esperada @returns {boolean}
 */
export function origemPostMessageAceita(origem, esperada) {
  return String(origem || '') === esperada;
}

/**
 * Origem de um iframe `sandbox` sem `allow-same-origin`: o documento fica
 * opaco (`null`); alguns Chromium entregam vazio. Qualquer origem nominada é
 * incompatível com esse sandbox e não entra. Isto não distingue navegação
 * posterior dentro do mesmo frame opaco — a fonte (`event.source`) e o CSP de
 * frame continuam sendo a fronteira até a child webview.
 * @param {unknown} origem @returns {boolean}
 */
export function origemSandboxPostMessageAceita(origem) {
  const valor = String(origem || '');
  return valor === '' || valor === 'null';
}

/** O Tauri manda cada comando por `fetch` e, se o `fetch` falha, manda DE NOVO
 *  por postMessage. Recarregar a página cancela os que estavam no ar, e o Rust
 *  repetia todos: o menu reabria sozinho, uma pergunta ao tutor podia ir duas
 *  vezes. Com a página saindo, a falha não volta a quem pediu e nada se repete.
 *  O que é pedido já na saída (a gravação do `beforeunload`) nem sai por `fetch`,
 *  que seria cancelado: a recusa manda direto por postMessage, uma vez só.
 *  @param {any} janela */
export function naoRepetirComandosAoSair(janela) {
  const original = janela.fetch;
  if (typeof original !== 'function' || typeof janela.addEventListener !== 'function') return;
  let saindo = false;
  const sair = () => {
    saindo = true;
    /* Se a página ficou (a saída foi recusada), uma falha de verdade volta a valer. */
    janela.setTimeout(() => { saindo = false; }, 2000);
  };
  janela.addEventListener('beforeunload', sair);
  janela.addEventListener('pagehide', sair);
  /** @param {Promise<any>} pedido */
  const calarNaSaida = (pedido) => pedido.catch((erro) => {
    if (saindo) return new Promise(() => {});
    throw erro;
  });
  janela.fetch = (/** @type {any} */ alvo, /** @type {any} */ opcoes) => {
    if (!/^(?:ipc:\/\/localhost|https?:\/\/ipc\.localhost)\//.test(String(alvo?.url ?? alvo))) return original.call(janela, alvo, opcoes);
    if (saindo) return Promise.reject(new TypeError('a página está saindo'));
    const pedido = original.call(janela, alvo, opcoes);
    return calarNaSaida(pedido).then((resposta) => {
      for (const leitura of ['json', 'text', 'arrayBuffer']) {
        const ler = resposta[leitura];
        if (typeof ler === 'function') resposta[leitura] = () => calarNaSaida(ler.call(resposta));
      }
      return resposta;
    });
  };
}
