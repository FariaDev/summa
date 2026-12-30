// @ts-check
/* Sonda anti-loopback do protocolo mesa-activity (G1/AT1). Roda na janela
   auxiliar `mesa-prova` criada pelo host quando `SUMMA_NATIVO_LADO_PROVA` é
   `antiloopback-<porta>`: fora da CSP da casca.html, que mascararia fetch e
   iframes antes de chegarem ao wry ou à rede. A sonda navega iframes e faz
   fetch dos alvos na forma que o wry entrega ao handler (`mesa-activity://`
   no macOS/Linux; `http://mesa-activity.<host>` no Windows), faz o controle
   positivo no listener 127.0.0.1:<porta> e publica cada linha pelo
   registrador da janela (que cai em `registrar_log`). */

const PADRAO_MODO_LOOPBACK = /^antiloopback-([1-9][0-9]{0,4})$/;
const HOST_PROBE = 'act-abc12345--v1';
const SUFIXO_HOST_ATIVIDADE_WINDOWS = '.mesa-activity.localhost';
export const CAMINHO_CONTROLE_ANTILOOPBACK = '/controle-positivo';

/** @param {string} modo @returns {number|null} porta validada pelo modo de prova */
export function portaAntiLoopbackModo(modo) {
  const achado = PADRAO_MODO_LOOPBACK.exec(String(modo || ''));
  if (!achado) return null;
  const porta = Number(achado[1]);
  return porta >= 1 && porta <= 65535 ? porta : null;
}

/** @param {{windows?: boolean}} [opcoes] @returns {boolean} */
function ehWindows(opcoes = {}) {
  if (typeof opcoes.windows === 'boolean') return opcoes.windows;
  const ua = typeof navigator !== 'undefined' && navigator ? navigator.userAgent || '' : '';
  return /windows nt/i.test(ua);
}

/**
 * URL na forma que o wry leva ao handler `mesa-activity`: esquema canônico
 * no macOS/Linux e workaround `http://mesa-activity.<host>` no Windows.
 * @param {string} host @param {string} caminho @param {boolean} windows @returns {string}
 */
function urlAtividadeWry(host, caminho, windows) {
  return windows
    ? `http://mesa-activity.${host}${caminho}`
    : `mesa-activity://${host}${caminho}`;
}

/**
 * Alvos da sonda. `semPorta` marca os que só podem ser provados pelo registro
 * explícito do handler Rust (`[anti-loopback-rust]`), porque a porta 80 não é
 * monitorada; os alvos com `:<porta>` são cobertos pelo listener efêmero.
 * `host` é a autoridade que chega ao Rust (no Windows o workaround reverte
 * para `mesa-activity://<host>`).
 * @param {number} porta @param {{windows?: boolean}} [opcoes]
 * @returns {{nome: string, host: string, caminho: string, url: string, semPorta: boolean, statusEsperado: number}[]}
 */
export function alvosProvaAntiLoopback(porta, opcoes = {}) {
  if (!Number.isInteger(porta) || porta < 1 || porta > 65535) {
    throw new Error(`alvosProvaAntiLoopback: recebido porta ${JSON.stringify(porta)}; esperado inteiro de 1 a 65535.`);
  }
  const windows = ehWindows(opcoes);
  const evil = 'evil.mesa-activity.localhost';
  const prefixoEvil = 'mesa-activity.evil.mesa-activity.localhost';
  const hostPublicado = `${HOST_PROBE}${SUFIXO_HOST_ATIVIDADE_WINDOWS}`;
  const hostValido = windows ? hostPublicado : HOST_PROBE;
  /**
   * @param {string} nome @param {string} host @param {string} caminho
   * @param {boolean} semPorta @param {number} statusEsperado
   */
  const alvo = (nome, host, caminho, semPorta, statusEsperado) => ({
    nome,
    host,
    caminho,
    url: urlAtividadeWry(host, caminho, windows),
    semPorta,
    statusEsperado,
  });
  return [
    alvo('valido-canonico', hostValido, '/index.html', true, 200),
    alvo('valido-windows-publicado', hostPublicado, '/index.html', true, 200),
    alvo('valido-windows-publicado-com-porta', `${hostPublicado}:${porta}`, '/index.html', false, 404),
    alvo('evil-sem-porta-index', evil, '/index.html', true, 404),
    alvo('evil-sem-porta-raiz', evil, '/', true, 404),
    alvo('evil-com-porta-index', `${evil}:${porta}`, '/index.html', false, 404),
    alvo('evil-com-porta-raiz', `${evil}:${porta}`, '/', false, 404),
    alvo('mesa-activity-evil-sem-porta', prefixoEvil, '/index.html', true, 404),
    alvo('mesa-activity-evil-com-porta', `${prefixoEvil}:${porta}`, '/index.html', false, 404),
  ];
}

/** @param {Window} janela @returns {Set<unknown>} fontes que publicaram o marcador do documento válido */
function instalarEscutaDocumentoLoopback(janela) {
  const fontes = new Set();
  janela.addEventListener('message', (evento) => {
    const dados = /** @type {{mesaAntiLoopback?: unknown}|null} */ (evento.data);
    if (dados && typeof dados === 'object' && dados.mesaAntiLoopback === 'carregou') {
      fontes.add(evento.source);
    }
  });
  return fontes;
}

/**
 * Navega um iframe sandboxado no documento real. A atribuição usa a URL já
 * na forma que o wry entrega ao handler do protocolo — é justamente a
 * navegação que precisa ser interceptada pelo wry, nunca contornada pelo
 * harness.
 * @param {Document} documento @param {{nome: string, url: string}} alvo @param {Set<unknown>|null} fontesValidas
 * @returns {Promise<{nome: string, url: string, iframe: string, mensagem: boolean}>}
 */
function navegarAlvoLoopback(documento, alvo, fontesValidas) {
  return new Promise((resolve) => {
    const quadro = documento.createElement('iframe');
    quadro.setAttribute('sandbox', 'allow-scripts');
    quadro.setAttribute('width', '16');
    quadro.setAttribute('height', '16');
    quadro.style.cssText = 'position:fixed;left:0;bottom:0;width:16px;height:16px;opacity:.01;pointer-events:none';
    let finalizado = false;
    /** @type {ReturnType<typeof setTimeout>|null} */
    let timer = null;
    const finalizar = (estado) => {
      if (finalizado) return;
      finalizado = true;
      if (timer !== null) clearTimeout(timer);
      const concluir = () => resolve({
        nome: alvo.nome,
        url: quadro.src || alvo.url,
        iframe: estado,
        mensagem: fontesValidas?.has(quadro.contentWindow) === true,
      });
      /* O postMessage do documento é tarefa da webview filha e chega depois do
         load: numa máquina lenta, bem mais que cem ms. Espera até um segundo;
         sem o recado, segue valendo `msg=0`. */
      if (estado === 'load' && fontesValidas && alvo.nome.startsWith('valido-')) {
        const limite = Date.now() + 1000;
        const conferir = () => {
          if (fontesValidas.has(quadro.contentWindow) || Date.now() >= limite) concluir();
          else setTimeout(conferir, 25);
        };
        conferir();
      } else {
        concluir();
      }
    };
    quadro.addEventListener('load', () => finalizar('load'));
    quadro.addEventListener('error', () => finalizar('error'));
    documento.body.appendChild(quadro);
    quadro.src = alvo.url;
    timer = setTimeout(() => finalizar('timeout-1200ms'), 1200);
    setTimeout(() => quadro.remove(), 2500);
  });
}

/** @param {(url: string, init?: RequestInit) => Promise<Response>} buscar @param {{nome: string, url: string}} alvo */
async function buscarAlvoLoopback(buscar, alvo) {
  try {
    const resposta = await buscar(alvo.url, {mode: 'no-cors', cache: 'no-store', credentials: 'omit'});
    return `resposta:${resposta.type}`;
  } catch (erro) {
    return `erro:${erro && typeof erro === 'object' && 'name' in erro ? erro.name : String(erro)}`;
  }
}

/**
 * Controle positivo: prova que o listener 127.0.0.1:<porta> está vivo e que a
 * webview consegue abrir conexão HTTP real a partir da janela de prova (sem a
 * CSP mascaradora). Sem ele, zero vazamento poderia ser falso negativo.
 * @param {(url: string, init?: RequestInit) => Promise<Response>} buscar
 * @param {number} porta @returns {Promise<string>}
 */
async function buscarControleLoopback(buscar, porta) {
  try {
    const resposta = await buscar(`http://127.0.0.1:${porta}${CAMINHO_CONTROLE_ANTILOOPBACK}`, {
      mode: 'cors', cache: 'no-store', credentials: 'omit',
    });
    const ok = Boolean(resposta && (resposta.ok === true || resposta.status === 200 || resposta.type === 'basic'));
    return ok ? 'ok' : `status:${resposta && typeof resposta.status === 'number' ? resposta.status : '?'}`;
  } catch (erro) {
    return `erro:${erro && typeof erro === 'object' && 'name' in erro ? erro.name : String(erro)}`;
  }
}

/**
 * Executa a sonda e publica início/controle/resultado/fim pelo registrador;
 * o harness exige a linha de fim para que zero conexões não seja um falso
 * negativo de sonda que não rodou, o controle positivo e a evidência Rust.
 * @param {{modo: string, registrar: (nome: string, detalhe: string, limite?: number) => void,
 *          documento?: Document, janela?: Window,
 *          buscar?: (url: string, init?: RequestInit) => Promise<Response>,
 *          windows?: boolean}} opcoes
 * @returns {Promise<boolean>} true quando a sonda rodou até o fim
 */
export async function executarProvaAntiLoopback(opcoes) {
  const porta = portaAntiLoopbackModo(opcoes.modo);
  const documento = opcoes.documento ?? globalThis.document;
  const buscar = opcoes.buscar ?? globalThis.fetch?.bind(globalThis);
  if (!porta || !documento?.body || !buscar) return false;
  const alvos = alvosProvaAntiLoopback(porta, {windows: opcoes.windows});
  const janela = opcoes.janela ?? documento.defaultView;
  const fontesValidas = janela ? instalarEscutaDocumentoLoopback(janela) : null;
  opcoes.registrar('antiLoopback', `inicio porta=${porta} alvos=${alvos.length}`, 240);
  const controle = await buscarControleLoopback(buscar, porta);
  opcoes.registrar('antiLoopback', `controle=${controle}`, 240);
  for (const alvo of alvos) {
    const navegacao = await navegarAlvoLoopback(documento, alvo, fontesValidas);
    const busca = await buscarAlvoLoopback(buscar, alvo);
    const marca = navegacao.mensagem ? ' msg=1' : ' msg=0';
    opcoes.registrar('antiLoopback', `${alvo.nome} iframe=${navegacao.iframe}${marca} fetch=${busca}`, 240);
  }
  opcoes.registrar('antiLoopback', `fim porta=${porta} alvos=${alvos.length}`, 240);
  return true;
}

/**
 * Entrada da janela auxiliar `mesa-prova`: lê `?modo=antiloopback-<porta>`,
 * publica cada resultado em `registrar_log` (com SUMMA_NATIVO_DEBUG=1 vai ao
 * stderr lido pelo harness) e nunca lança para fora.
 * @param {{registrar?: (nome: string, detalhe: string, limite?: number) => void}} [opcoes]
 * @returns {Promise<boolean>}
 */
export async function iniciarProvaAntiLoopbackJanela(opcoes = {}) {
  const parametros = new URLSearchParams((globalThis.location && globalThis.location.search) || '');
  const modo = parametros.get('modo') || '';
  const registrar = opcoes.registrar || ((nome, detalhe, limite = 240) => {
    const linha = `REAL desk.${nome} ${detalhe === undefined ? '' : JSON.stringify(detalhe)?.slice(0, limite) ?? ''}`;
    try { console.info(`[casca-prova] ${linha}`); } catch { /* console pode faltar */ }
    try {
      const internos = globalThis.window && globalThis.window.__TAURI_INTERNALS__;
      if (internos && typeof internos.invoke === 'function') {
        void internos.invoke('registrar_log', {mensagem: `SUMMA_CASCA ${linha}`}).catch(() => {});
      }
    } catch { /* janela sem Tauri (teste) só registra no console */ }
  });
  try {
    return await executarProvaAntiLoopback({modo, registrar});
  } catch (erro) {
    try {
      const nome = erro && typeof erro === 'object' && 'name' in erro ? erro.name : String(erro);
      registrar('antiLoopback', `erro=${nome}`, 240);
    } catch { /* registrador sem console/Tauri não pode propagar */ }
    return false;
  }
}
