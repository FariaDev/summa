// @ts-check
/* A janela solta do chat lateral age na página principal. Na 1.5.3 ela é filha
   da principal e o mesmo módulo serve as duas; aqui são duas páginas, e o que
   mexe na principal vai como pedido, que só vale depois da resposta dela. */

const PRAZO_PEDIDO_LATERAL_MS = 8000;

/**
 * O lado da lateral: manda o pedido e espera a principal responder.
 * @param {{invoke: (comando: string, args?: any) => Promise<any>, escutar: (canal: string, tratar: (carga: any) => void) => unknown, prazoMs?: number}} deps
 * @returns {(acao: string, dados?: any) => Promise<any>} rejeita se a principal recusar ou não responder
 */
export function criarPedidosDaLateral({invoke, escutar, prazoMs = PRAZO_PEDIDO_LATERAL_MS}) {
  /** @type {Map<string, {resolver: (valor: any) => void, recusar: (erro: Error) => void}>} */
  const esperando = new Map();
  let contador = 0;
  escutar('casca-sidechat-resposta', (resposta) => {
    const espera = esperando.get(resposta?.id);
    if (!espera) return;
    if (resposta.ok === true) espera.resolver(resposta.valor ?? null);
    else espera.recusar(Error('a janela principal recusou o pedido'));
  });
  return (acao, dados = null) => {
    contador += 1;
    const id = `${Date.now().toString(36)}-${contador}`;
    return new Promise((resolver, recusar) => {
      const relogio = setTimeout(() => recusar(Error('a janela principal não respondeu')), prazoMs);
      esperando.set(id, {
        resolver: (valor) => { clearTimeout(relogio); resolver(valor); },
        recusar: (erro) => { clearTimeout(relogio); recusar(erro); },
      });
      invoke('casca_sidechat_pedir', {id, acao, dados}).catch((erro) => esperando.get(id)?.recusar(Error(String(erro))));
    }).finally(() => esperando.delete(id));
  };
}

/**
 * O lado da principal: faz o que a lateral pediu e responde. `false`, erro ou
 * ação desconhecida contam como recusa.
 * @param {{invoke: (comando: string, args?: any) => Promise<any>, escutar: (canal: string, tratar: (carga: any) => void) => unknown,
 *   acoes: Record<string, (dados: any) => any>, registrarChamada: (canal: string, texto: string) => void}} deps
 */
export function atenderPedidosDaLateral({invoke, escutar, acoes, registrarChamada}) {
  escutar('casca-sidechat-pedido', async (pedido) => {
    const {id, acao, dados} = pedido || {};
    let ok = false;
    /** @type {any} */
    let valor = null;
    try {
      if (!Object.hasOwn(acoes, acao)) throw Error('ação desconhecida');
      valor = await acoes[acao](dados) ?? null;
      ok = valor !== false;
    } catch (erro) {
      valor = null;
      registrarChamada('sidechatPedido', `${acao}: ${erro}`);
    }
    await invoke('casca_sidechat_responder', {id, ok, valor})
      .catch((erro) => registrarChamada('sidechatPedido', `resposta de ${acao} não saiu: ${erro}`));
  });
}

/**
 * Cliques da janela solta que valem na principal, antes do renderer daqui.
 * @param {any} evento @param {(acao: string, dados?: any) => Promise<any>} pedir
 * @param {(canal: string, texto: string) => void} registrarChamada
 */
export function tratarCliqueDaLateralSolta(evento, pedir, registrarChamada) {
  const alvo = evento.target;
  if (typeof alvo?.closest !== 'function') return;
  const aoTutor = alvo.closest('.sidechat-to-main');
  const guia = alvo.closest('#sidechat [data-open-guide]');
  const voltar = alvo.closest('#sidechat-return');
  if (!aoTutor && !guia && !voltar) return;
  evento.preventDefault();
  evento.stopPropagation();
  const falhou = (/** @type {string} */ acao) => (/** @type {any} */ erro) => registrarChamada('sidechatPedido', `${acao}: ${erro.message}`);
  if (aoTutor) {
    const texto = String(aoTutor.closest('.sidechat-msg')?._text || '');
    /* O aviso de sucesso é da principal, depois de escrever no campo dela. */
    if (texto.trim()) void pedir('tutor', {texto}).catch(falhou('tutor'));
    return;
  }
  if (guia) {
    void pedir('guia', {secao: String(guia.dataset.openGuide || '')}).catch(falhou('guia'));
    return;
  }
  void pedir('voltar').catch(falhou('voltar'));
}

/**
 * Os avisos do lateral aparecem na principal, como na 1.5.3: a faixa de avisos
 * daqui fica fora do painel e ninguém a vê.
 * @param {Element} faixa o `#toast` desta página
 * @param {(acao: string, dados?: any) => Promise<any>} pedir
 * @param {(canal: string, texto: string) => void} registrarChamada
 */
export function repassarAvisosDaLateral(faixa, pedir, registrarChamada) {
  new MutationObserver((mudancas) => {
    for (const {addedNodes} of mudancas) {
      for (const no of addedNodes) {
        const texto = String(no.textContent || '').trim().slice(0, 2000);
        if (texto) void pedir('aviso', {texto}).catch((erro) => registrarChamada('sidechatPedido', `aviso: ${erro.message}`));
      }
    }
  }).observe(faixa, {childList: true});
}

/**
 * Deixa só o painel à vista. A prévia de imagem e o aviso de modelo pago ficam:
 * são diálogos modais, e escondidos travariam a janela.
 * @param {any} painel filho do corpo da página
 */
export function esconderForaDoPainel(painel) {
  for (const irmao of [...painel.parentElement.children]) {
    if (irmao === painel || irmao.id === 'image-dialog' || irmao.id === 'free-models-dialog' || !irmao.style) continue;
    if (irmao.style.display !== 'none') irmao.style.display = 'none';
  }
}

/**
 * Marca as faixas que arrastam a janela. Regravar o mesmo valor também é mudança
 * para quem observa: a janela solta repinta a cada uma e ficaria presa num laço.
 */
export function marcarArrastoBarra() {
  if (typeof document === 'undefined') return;
  document.querySelectorAll('body>header, .header-nav, .side-gap, #tabs, #tabs-list, .chat-head, #chat-strip, .setup-bar, #mini-head, .sidechat-window .sidechat-head, .sidechat-window .sidechat-head-title').forEach((el) => {
    if (!el.hasAttribute('data-tauri-drag-region')) el.setAttribute('data-tauri-drag-region', '');
  });
}

/** Cartão de pergunta, a única ferramenta que nasce no lateral. @param {any} pedido */
const podeSerDaLateral = (pedido) => pedido?.kind === 'card' && pedido.cardKind !== 'note';

/**
 * As ferramentas do tutor chegam às duas janelas. A principal executa todas,
 * menos o cartão que não é da conversa dela: esse ela segura até a janela solta
 * dizer se é dela, para nunca ser criado duas vezes nem se perder.
 * @param {{executar: (pedido: any) => unknown, lateralSolta: () => boolean, daPrincipal: (pedido: any) => boolean, prazoMs?: number}} deps
 */
const MAX_VISTOS_FERRAMENTAS = 128;

export function criarArbitroDeFerramentas({executar, lateralSolta, daPrincipal, prazoMs = 1500, maxVistos = MAX_VISTOS_FERRAMENTAS}) {
  /** @type {Map<string, any>} pedido em espera, ou `null` depois de decidido */
  const vistos = new Map();
  const podarVistos = () => {
    if (vistos.size <= maxVistos) return;
    for (const [chave, valor] of vistos) {
      if (valor === null) {
        vistos.delete(chave);
        if (vistos.size <= maxVistos) break;
      }
    }
  };
  const decidirAqui = (/** @type {string} */ id) => {
    const pedido = vistos.get(id);
    if (!pedido) return;
    vistos.set(id, null);
    podarVistos();
    void executar(pedido);
  };
  return {
    receber: (/** @type {any} */ pedido) => {
      if (!podeSerDaLateral(pedido) || !lateralSolta()) { void executar(pedido); return; }
      if (vistos.has(pedido.id)) return;
      if (daPrincipal(pedido)) { vistos.set(pedido.id, null); podarVistos(); void executar(pedido); return; }
      vistos.set(pedido.id, pedido);
      podarVistos();
      setTimeout(() => decidirAqui(pedido.id), prazoMs);
    },
    /** A resposta da lateral. @param {{id: string, assumir: boolean}} dados @returns {boolean} se a lateral executa */
    decidir: ({id, assumir}) => {
      if (!assumir) { decidirAqui(id); return false; }
      if (vistos.has(id) && vistos.get(id) === null) return false;
      vistos.set(id, null);
      podarVistos();
      return true;
    },
    tamanhoVistos: () => vistos.size,
  };
}

/**
 * O lado da janela solta: só executa o cartão que a principal lhe passar.
 * @param {any} pedido
 * @param {{pedir: (acao: string, dados?: any) => Promise<any>, minha: (pedido: any) => boolean, executar: (pedido: any) => unknown, registrarChamada: (canal: string, texto: string) => void}} deps
 */
export async function ferramentaNaLateralSolta(pedido, {pedir, minha, executar, registrarChamada}) {
  if (!podeSerDaLateral(pedido)) return;
  const assumir = minha(pedido);
  try {
    await pedir('ferramenta', {id: pedido.id, assumir});
  } catch (erro) {
    if (assumir) registrarChamada('sidechatPedido', `ferramenta ${pedido.id} ficou com a principal: ${/** @type {any} */ (erro).message}`);
    return;
  }
  if (assumir) await executar(pedido);
}

/**
 * A principal pergunta à janela solta se há resposta em andamento lá: só ela
 * sabe, e religar o tutor derruba o servidor das duas. Sem resposta no prazo,
 * conta como ocupada enquanto a janela existir.
 * @param {{avisar: (assunto: 'tutorOcupado', dados: {pergunta: string}) => unknown, lateralSolta: () => boolean, prazoMs?: number}} deps
 */
export function criarPerguntaDeOcupado({avisar, lateralSolta, prazoMs = 1500}) {
  /** @type {Map<string, (ocupado: boolean) => void>} */
  const esperando = new Map();
  let contador = 0;
  return {
    /** @returns {Promise<boolean>} */
    perguntar: async () => {
      if (!lateralSolta()) return false;
      contador += 1;
      const pergunta = `o${contador}`;
      return new Promise((resolver) => {
        const fim = (/** @type {boolean} */ ocupado) => { clearTimeout(relogio); esperando.delete(pergunta); resolver(ocupado); };
        const relogio = setTimeout(() => fim(lateralSolta()), prazoMs);
        esperando.set(pergunta, fim);
        avisar('tutorOcupado', {pergunta});
      });
    },
    /** @param {{pergunta: string, ocupado: boolean}} dados */
    responder: ({pergunta, ocupado}) => { esperando.get(pergunta)?.(ocupado); },
  };
}

/* Na 1.5.3 a janela solta copia ao vivo os atributos do `<html>` e as classes
   do corpo. Aqui vão os que mudam a aparência do painel; `style` e as outras
   classes são da disposição das colunas, que a lateral não mostra. */
const CLASSES_DO_PAINEL_LATERAL = ['dense', 'no-goes-line'];

/** @param {Document} doc @returns {{atributos: Record<string, string>, classes: string[]}} */
export function aparenciaDaPagina(doc) {
  const atributos = [...doc.documentElement.attributes]
    .filter(({name}) => name === 'lang' || name.startsWith('data-'))
    .map(({name, value}) => [name, value]);
  return {
    atributos: Object.fromEntries(atributos),
    classes: CLASSES_DO_PAINEL_LATERAL.filter((classe) => doc.body.classList.contains(classe)),
  };
}

/**
 * Deixa a janela solta com a aparência da principal.
 * @param {Document} doc @param {{atributos: Record<string, string>, classes: string[]}} aparencia
 * @param {(idioma: string) => void} trocarIdioma
 */
export function aplicarAparencia(doc, {atributos, classes}, trocarIdioma) {
  const raiz = doc.documentElement;
  const atual = aparenciaDaPagina(doc).atributos;
  const {lang, ...dados} = atributos;
  for (const [nome, valor] of Object.entries(dados)) if (atual[nome] !== valor) raiz.setAttribute(nome, valor);
  for (const nome of Object.keys(atual)) if (nome !== 'lang' && !Object.hasOwn(dados, nome)) raiz.removeAttribute(nome);
  for (const classe of CLASSES_DO_PAINEL_LATERAL) doc.body.classList.toggle(classe, classes.includes(classe));
  if (lang && lang !== atual.lang) trocarIdioma(lang);
}
