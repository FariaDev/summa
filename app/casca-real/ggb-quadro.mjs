// @ts-check
/* GeoGebra da casca (Etapa B.4): o iframe do applet sobre o DOM e os
   métodos `desk.ggb*` que o `ggb.mjs` copiado espera — o lugar da
   WebContentsView do Electron (geogebra-host.cjs) no porte. A página é a
   mesma `ggb.html`, sempre fora da autoridade da casca em
   `mesa-ggb://app/` (online ou offline); o pai fala com ela pela ponte de `ggb-shim.mjs`. O retângulo vem do
   renderer (`sendGgbRect`): o iframe é `position:fixed` nele e segue o
   `covered` que o renderer manda (carregando, diálogo aberto, aba fora).
   Sem DOM (teste em Node), os métodos respondem os formatos vazios do host
   sem tocar a tela. */
import {
  criarPonteQuadro, criarQuadroGuardado, notaDoQuadro, textoRedeRecusadaGgb,
} from './ggb-shim.mjs';
import {criarCapturasGgb} from './ggb-capturas.mjs';
import {origemDeUrlTexto, origemMesaGgb, origemPostMessageAceita, urlMesaGgb} from './protocolo-custom.mjs';
import {criarRestauroPorEpoca} from './ggb-restauro-epoca.mjs';

/** A chave que valia para todas as matérias; o arquivo dela ainda é lido. */
export const CHAVE_GGB_ANTIGA = 'curso-b1';
/** Prazo de carga do applet (`OPEN_DEADLINE_MS` do host Electron). */
export const GGB_PRAZO_CARGA_MS = 25000;
/** Tempo com a aba do GeoGebra escondida antes de fechar o iframe e liberar
 *  memória. O desenho volta igual, mas o Ctrl+Z do applet não: o prazo é longo
 *  para não atingir quem só foi ler o PDF e volta. */
export const GGB_PRAZO_OCIOSO_MS = 600000;

/**
 * @typedef {{offline: boolean, comando: string | null}} ConfigGgb
 * @typedef {{visible?: boolean, covered?: boolean, rect?: RectDoRenderer | number[] | null}} PedidoDeQuadro
 * @typedef {{x: number, y: number, width: number, height: number}} RectDoRenderer
 * @typedef {{objects: string, count: number}} ResumoDoTutor
 * @typedef {{saved: boolean, reason?: string, size?: number}} ResultadoSnapshot
 */

/**
 * O retângulo do `sendGgbRect` (`ggb.mjs` copiado) é um objeto
 * `{x, y, width, height}`; a lista `[x, y, largura, altura]` também é
 * aceita (testes e chamadas antigas). Forma errada vira ausente.
 * @param {unknown} rect
 * @returns {number[] | null}
 */
function retanguloNormalizado(rect) {
  if (Array.isArray(rect)) {
    const numeros = rect.map(Number);
    return numeros.every(Number.isFinite) && numeros.length >= 4 ? numeros.slice(0, 4) : null;
  }
  if (rect && typeof rect === 'object') {
    const {x, y, width, height} = /** @type {RectDoRenderer} */ (rect);
    const numeros = [Number(x), Number(y), Number(width), Number(height)];
    return numeros.every(Number.isFinite) ? numeros : null;
  }
  return null;
}

/**
 * Cria o quadro e os métodos `desk.ggb*`. Dependências por parâmetro, como
 * no tutor da B.3: o log nomeado, o disparo aos ouvintes registrados, a
 * configuração do Rust, o snapshot persistido no estado e a loja das
 * guardadas (comandos `casca_ggb_*`).
 * @param {{registrarReal: (metodo: string, detalhe?: unknown) => void,
 *   registrarLogFiel?: (area: string, level: string, mensagem: string, campos?: Record<string, unknown>) => void,
 *   disparar: (canal: string, dado: unknown) => void,
 *   configGgb: () => ConfigGgb,
 *   snapshotPersistido: () => string,
 *   alvoSnapshot: () => {chave: string, salvar: (b64: string) => Promise<boolean> | boolean},
 *   chaveGuardadas: () => string,
 *   lerGuardadas: (chave: string) => Promise<any[]>,
 *   gravarGuardadas: (chave: string, itens: any[]) => Promise<void>,
 *   capturarVista?: ((rect: RectDoRenderer) => Promise<string>) | null,
 *   aoLinkDoAplet?: (url: string) => void, agora?: () => number,
 *   prazoOciosoMs?: number, emTrocaDeMateria?: () => boolean,
 *   naSessaoLivre?: () => boolean}} deps
 *   `aoLinkDoAplet` é o clique de link externo do applet (R7/#81): a página
 *   pede pela ponte e o boot confirma no diálogo da Mesa antes de abrir.
 */
export function criarMetodosGgbQuadro(deps) {
  const {registrarReal, disparar, configGgb, capturarVista = null, aoLinkDoAplet = () => {}} = deps;
  const registrarLogFiel = typeof deps.registrarLogFiel === 'function' ? deps.registrarLogFiel : () => {};
  const agora = typeof deps.agora === 'function' ? deps.agora : () => Date.now();
  const prazoOciosoMs = Number.isFinite(Number(deps.prazoOciosoMs)) && Number(deps.prazoOciosoMs) > 0
    ? Number(deps.prazoOciosoMs) : GGB_PRAZO_OCIOSO_MS;
  const emTrocaDeMateria = typeof deps.emTrocaDeMateria === 'function' ? deps.emTrocaDeMateria : () => false;
  const naSessaoLivre = typeof deps.naSessaoLivre === 'function' ? deps.naSessaoLivre : () => false;
  /** @type {HTMLIFrameElement | null} */
  let quadroEl = null;
  /** @type {ReturnType<typeof criarPonteQuadro> | null} */
  let ponte = null;
  /** @type {((evento: MessageEvent) => void) | null} */
  let ouvinteMensagem = null;
  let pronto = false;
  let ativo = false;
  let fechadoPorOciosidade = false;
  let fechandoOcioso = false;
  let geracaoOcioso = 0;
  let pedidosTutorAtivos = 0;
  let comandoDeProvaFeito = false;
  /** @type {number[] | null} */
  let ultimoRetangulo = null;
  /** @type {number[] | null} */
  let ultimoRetanguloConhecido = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let prazoCarga = null;
  /** @type {ReturnType<typeof setInterval> | null} */
  let sondaPronto = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let timerOcioso = null;
  /** @type {Array<{resolve: () => void, reject: (erro: Error) => void}>} */
  let esperasDePronto = [];
  /* Recusas de rede logadas neste documento do applet (GGB-05): o host fiel
     loga só as 5 primeiras (`if (blocked++ < 5)` no geogebra-host.cjs) e o
     contador recomeça com a view nova; aqui, a cada documento carregado. */
  let redeRecusadasNoDocumento = 0;

  /* Um pedido do tutor por vez: o quadro decide limpar pelo que viu. */
  /** @type {Promise<unknown>} */
  let filaDoTutor = Promise.resolve();
  /** @template T @param {() => Promise<T>} trabalho @returns {Promise<T>} */
  function umPorVez(trabalho) {
    pedidosTutorAtivos += 1;
    cancelarFechamentoOcioso();
    const vez = filaDoTutor.then(trabalho);
    filaDoTutor = vez.catch(() => {});
    return vez.finally(() => {
      pedidosTutorAtivos = Math.max(0, pedidosTutorAtivos - 1);
      if (pedidosTutorAtivos === 0 && !ativo && quadroEl && !timerOcioso) agendarFechamentoOcioso();
    });
  }

  function cancelarFechamentoOcioso() {
    geracaoOcioso += 1;
    if (timerOcioso) { clearTimeout(timerOcioso); timerOcioso = null; }
  }

  function podeFecharOcioso() {
    if (!quadroEl || !ponte || !pronto) return false;
    if (ativo) return false;
    if (pedidosTutorAtivos > 0) return false;
    if (capturas.suspenso()) return false;
    if (restauro.pendente()) return false;
    if (emTrocaDeMateria() || naSessaoLivre()) return false;
    return true;
  }

  function fecharQuadro() {
    if (timerOcioso) { clearTimeout(timerOcioso); timerOcioso = null; }
    if (prazoCarga) { clearTimeout(prazoCarga); prazoCarga = null; }
    if (sondaPronto) { clearInterval(sondaPronto); sondaPronto = null; }
    if (ouvinteMensagem && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('message', ouvinteMensagem);
    }
    ouvinteMensagem = null;
    const ponteAntiga = ponte;
    ponte = null;
    const erroFechado = new Error('quadro do GeoGebra fechado por ociosidade');
    ponteAntiga?.rejeitarTodas(erroFechado);
    const esperas = esperasDePronto;
    esperasDePronto = [];
    for (const espera of esperas) espera.reject(erroFechado);
    const el = quadroEl;
    quadroEl = null;
    if (el) {
      el.removeEventListener?.('load', aoCarregarDocumento);
      try { el.src = 'about:blank'; } catch {}
      if (typeof el.remove === 'function') el.remove();
      else el.parentNode?.removeChild?.(el);
    }
    pronto = false;
    comandoDeProvaFeito = false;
    ultimoRetangulo = null;
    redeRecusadasNoDocumento = 0;
    fechadoPorOciosidade = true;
    restauro.reiniciarParaReabertura();
    registrarReal('ggbOcioso', 'iframe fechado após ociosidade com desenho salvo');
  }

  /** @param {number} geracaoEsperada @returns {Promise<boolean>} */
  async function tentarFecharOcioso(geracaoEsperada) {
    timerOcioso = null;
    if (fechandoOcioso) return false;
    if (geracaoEsperada !== geracaoOcioso || !podeFecharOcioso()) return false;
    const epocaAntes = restauro.epocaAtual();
    fechandoOcioso = true;
    try {
      const resultado = await capturas.capturarSnapshot().catch(() => ({saved: false, reason: 'unavailable'}));
      if (!resultado || resultado.saved !== true || !(Number(resultado.size) > 0)) {
        registrarReal('ggbOcioso', `fechamento cancelado: snapshot não salvo (${resultado?.reason || 'vazio'})`);
        return false;
      }
      if (geracaoEsperada !== geracaoOcioso || !podeFecharOcioso() || restauro.epocaAtual() !== epocaAntes) {
        registrarReal('ggbOcioso', 'fechamento cancelado: quadro voltou a ficar ativo ou mudou');
        return false;
      }
      fecharQuadro();
      return true;
    } finally {
      fechandoOcioso = false;
    }
  }

  function agendarFechamentoOcioso() {
    if (ativo || !quadroEl || timerOcioso || fechandoOcioso) return;
    const geracao = ++geracaoOcioso;
    timerOcioso = setTimeout(() => { void tentarFecharOcioso(geracao); }, prazoOciosoMs);
    /** @type {any} */ (timerOcioso)?.unref?.();
  }

  /** @returns {string} a URL do documento do applet no modo corrente */
  function urlDoQuadro() {
    return urlMesaGgb('/ggb.html');
  }

  /** @returns {Promise<ResumoDoTutor>} */
  async function resumoDoAplet() {
    if (!ponte) throw new Error(notaDoQuadro('ggb.err.openFirst'));
    const resumo = await ponte.chamar('resumo', {}, 10000);
    /* Uma linha por objeto, `nome: comando = valor`, como o `ggbSummary`
       (`geogebra-host.cjs:276-278`): é o texto que o tutor lê. */
    const linhas = (Array.isArray(resumo?.objects) ? resumo.objects : []).map((/** @type {any} */ objeto) => {
      const definicao = objeto?.command || objeto?.definition;
      return `${objeto?.name}${definicao ? `: ${definicao}` : ''}${objeto?.value ? ` = ${objeto.value}` : ''}`;
    });
    return {objects: linhas.join('\n'), count: Number(resumo?.count || 0)};
  }

  /** O applet do quadro guardado sobre a ponte (a loja entra abaixo). */
  const appletDoQuadro = {
    resumo: resumoDoAplet,
    /** @returns {Promise<string>} */
    async capturar() {
      if (!ponte) return '';
      const resposta = await ponte.chamar('base64', {}, 15000);
      return typeof resposta?.data === 'string' ? resposta.data : '';
    },
    /** @param {string} b64 */
    async carregar(b64) {
      if (!ponte) throw new Error(notaDoQuadro('ggb.err.openFirst'));
      await ponte.chamar('restaurar', {b64}, 15000);
    },
    async limpar() {
      if (!ponte) throw new Error(notaDoQuadro('ggb.err.openFirst'));
      await ponte.chamar('limpar', {}, 10000);
    },
  };

  /** A loja das guardadas sobre os comandos Rust; gravar recusa vira log (a do host não lança). */
  const lojaDoQuadro = {
    /** @param {string} chave @returns {Promise<any[]>} */
    async ler(chave) {
      const itens = await deps.lerGuardadas(chave).catch(() => []);
      return Array.isArray(itens) ? itens : [];
    },
    /** @param {string} chave @param {any[]} itens */
    async gravar(chave, itens) {
      try {
        await deps.gravarGuardadas(chave, itens);
      } catch (erro) {
        const mensagem = erro instanceof Error ? erro.message : String(erro);
        registrarReal('ggbGuardadas', `gravar recusado: ${mensagem}`);
        /* ggb-board.cjs:134 (geogebra-host.cjs:294): falha ao guardar a construção. */
        registrarLogFiel('ggb', 'info', `construções guardadas sem gravar (${String(chave)}): ${mensagem}`);
      }
    },
  };

  const quadroGuardado = criarQuadroGuardado({
    applet: appletDoQuadro,
    loja: lojaDoQuadro,
    chave: () => deps.chaveGuardadas() || 'default',
    aoMudar: (estado) => disparar('onGgbBoard', estado),
    agora,
  });

  const capturas = criarCapturasGgb({
    registrarReal,
    registrarLogFiel,
    alvoSnapshot: () => deps.alvoSnapshot(),
    snapshotPersistido: () => deps.snapshotPersistido(),
    epocaAtual: () => restauro.epocaAtual(),
    quadroPronto: () => !!quadroEl && pronto,
    ponteAtual: () => ponte,
  });
  const restauro = criarRestauroPorEpoca({
    registrarReal,
    snapshotParaRestaurar: () => capturas.snapshotParaRestaurar(),
    quadroPronto: () => !!quadroEl && pronto,
    ponteAtual: () => ponte,
  });

  /** O comando de prova da casca (config `ggbComando`), depois do restauro do documento. */
  async function executarComandoDeProva() {
    const comando = configGgb().comando;
    if (!comando || comandoDeProvaFeito || !ponte) return;
    comandoDeProvaFeito = true;
    try {
      let algumOk = false;
      for (const passo of comando.split(';').map((p) => p.trim()).filter(Boolean)) {
        const resposta = await ponte.chamar('comando', {comando: passo}, 10000).catch((erro) => ({ok: false, erro: erro.message}));
        algumOk = algumOk || resposta?.ok === true;
        registrarReal('ggbComandoProva', `comando ${JSON.stringify(passo)} -> ok=${resposta?.ok === true}`);
      }
      const resumo = await resumoDoAplet().catch(() => null);
      registrarReal('ggbComandoProva', `objetos=${resumo?.count ?? '?'} após os comandos`);
      if (algumOk) await capturas.capturarSnapshot();
    } catch (erro) {
      registrarReal('ggbRestoreSnapshot', `falha ao restaurar: ${erro instanceof Error ? erro.message : String(erro)}`);
    }
  }

  /** O aviso de pronto (página ou sonda): uma vez por documento. */
  function aoPronto() {
    if (pronto) return;
    pronto = true;
    if (prazoCarga) { clearTimeout(prazoCarga); prazoCarga = null; }
    if (sondaPronto) { clearInterval(sondaPronto); sondaPronto = null; }
    registrarReal('ggbPronto', `applet pronto (época ${restauro.epocaAtual()}, modo ${configGgb().offline ? 'offline mesa-ggb://' : 'web'})`);
    disparar('onGgbReady', {ok: true});
    const restauroEmCurso = restauro.restaurarConstrucao();
    const esperas = esperasDePronto;
    esperasDePronto = [];
    for (const espera of esperas) espera.resolve();
    void restauroEmCurso.then(() => executarComandoDeProva()).finally(() => {
      if (!ativo && quadroEl && !timerOcioso && pedidosTutorAtivos === 0) agendarFechamentoOcioso();
    });
  }

  /** O documento (re)carregou: época nova, comandos pendentes caem, o prazo de carga recomeça. */
  function aoCarregarDocumento() {
    restauro.reiniciarNoDocumento();
    redeRecusadasNoDocumento = 0;
    pronto = false;
    comandoDeProvaFeito = false;
    ponte?.rejeitarTodas(new Error('o documento do applet recarregou'));
    if (ativo) disparar('onGgbLoading', undefined);
    if (prazoCarga) clearTimeout(prazoCarga);
    prazoCarga = setTimeout(() => {
      if (!pronto) {
        registrarReal('ggbPronto', `sem pronto em ${GGB_PRAZO_CARGA_MS} ms (época ${restauro.epocaAtual()})`);
        disparar('onGgbReady', {ok: false});
        /* Sem internet o applet não vem: continua à espera, só que devagar. */
        sondarPronto(10_000);
      }
    }, GGB_PRAZO_CARGA_MS);
    sondarPronto(700);
  }

  /** @param {number} intervalo ms entre as perguntas ao applet */
  function sondarPronto(intervalo) {
    if (sondaPronto) clearInterval(sondaPronto);
    sondaPronto = setInterval(() => {
      if (!ponte || pronto) return;
      void ponte.chamar('estado', {}, 1500).then((resposta) => {
        if (resposta?.pronto === true) aoPronto();
      }).catch(() => {});
    }, intervalo);
  }

  /** @returns {HTMLIFrameElement | null} o iframe criado (ou null sem DOM) */
  function garantirQuadro() {
    if (quadroEl) return quadroEl;
    if (typeof document === 'undefined') return null;
    fechadoPorOciosidade = false;
    quadroEl = document.createElement('iframe');
    quadroEl.id = 'casca-ggb-quadro';
    quadroEl.title = 'GeoGebra';
    /* A autoridade do applet fica separada da casca. `allow-same-origin` é
       necessário para a ponte ter uma origem endereçável no protocolo próprio;
       mesmo assim o documento segue cross-origin do parent. Medir no spike da
       child webview se dá para remover esta permissão; se a origem ficar opaca,
       a ponte estrita para de aceitar mensagens até o isolamento definitivo. */
    quadroEl.sandbox = 'allow-scripts allow-same-origin';
    quadroEl.style.cssText = 'position:fixed;z-index:4;border:0;background:#fff;visibility:hidden';
    if (ultimoRetanguloConhecido) aplicarRetangulo(ultimoRetanguloConhecido);
    ponte = criarPonteQuadro({
      // Origem-alvo explícita: a do src do próprio iframe na plataforma real
      // (`mesa-ggb://app` ou `http(s)://mesa-ggb.app`), nunca '*'.
      enviar: (mensagem) => {
        const destino = quadroEl?.contentWindow;
        if (!destino) return;
        const origemAlvo = origemDeUrlTexto(quadroEl?.src || '') || origemMesaGgb();
        destino.postMessage(mensagem, origemAlvo);
      },
      aoPronto,
      aoQuaseSaindo: (b64) => capturas.guardarAoQuaseSaindo(b64),
      aoLinkDoAplet,
      /* GGB-05: a recusa já aconteceu na página; o log é o texto fiel do
         host (`appendLog('ggb', …)`), com o teto de 5 por documento. */
      aoRedeRecusada: (url, offline) => {
        if (redeRecusadasNoDocumento++ >= 5) return;
        const texto = textoRedeRecusadaGgb(url, offline);
        registrarReal('ggbRedeRecusada', texto);
        /* geogebra-host.cjs:149,154: recusa de rede no log fiel (ggb/info). */
        registrarLogFiel('ggb', 'info', texto);
      },
    });
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      if (ouvinteMensagem && typeof window.removeEventListener === 'function') {
        window.removeEventListener('message', ouvinteMensagem);
      }
      ouvinteMensagem = (evento) => {
        if (!quadroEl || evento.source !== quadroEl.contentWindow) return;
        const esperada = origemDeUrlTexto(quadroEl?.src || '') || origemMesaGgb();
        if (!origemPostMessageAceita(evento.origin, esperada)) return;
        ponte?.receber(evento.data);
      };
      window.addEventListener('message', ouvinteMensagem);
    }
    quadroEl.addEventListener('load', aoCarregarDocumento);
    (document.body || document.documentElement).appendChild(quadroEl);
    registrarReal('ggbQuadro', `iframe criado: ${urlDoQuadro()}`);
    quadroEl.src = urlDoQuadro();
    return quadroEl;
  }

  /**
   * Espera o pronto até o prazo e a construção da matéria aberta (o
   * `ensureReady` do host). Com o applet já pronto o restauro também vem antes:
   * depois de uma troca, a página ainda tem o desenho da matéria anterior.
   * @returns {Promise<void>}
   */
  async function esperarPronto() {
    cancelarFechamentoOcioso();
    if (!pronto) garantirQuadro();
    if (!pronto) {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(notaDoQuadro(configGgb().offline ? 'ggb.err.appletTimeoutOffline' : 'ggb.err.appletTimeout'))), GGB_PRAZO_CARGA_MS);
        esperasDePronto.push({
          resolve: () => { clearTimeout(timer); resolve(undefined); },
          reject: (erro) => { clearTimeout(timer); reject(erro); },
        });
      });
    }
    await restauro.restaurarConstrucao();
  }

  /**
   * Aplica o retângulo do renderer ao iframe (pixels da janela, como os
   * limites da WebContentsView no host).
   * @param {number[]} rect [x, y, largura, altura]
   */
  function aplicarRetangulo(rect) {
    if (!quadroEl) return;
    const [x, y, largura, altura] = rect;
    quadroEl.style.left = `${Math.round(x)}px`;
    quadroEl.style.top = `${Math.round(y)}px`;
    quadroEl.style.width = `${Math.round(largura)}px`;
    quadroEl.style.height = `${Math.round(altura)}px`;
  }

  return {
    /**
     * Mostra/esconde o quadro no retângulo do renderer (`ggbShow` do host):
     * mudança de tamanho com o applet pronto captura o desenho antes — a
     * página recarrega o applet ao redimensionar e perderia a construção.
     * @param {PedidoDeQuadro} [pedido]
     */
    ggbShow: async (pedido = {}) => {
      const visivel = pedido?.visible !== false;
      const coberto = pedido?.covered === true;
      const rect = retanguloNormalizado(pedido?.rect);
      registrarReal('ggbShow', `visible=${visivel} covered=${coberto} rect=${rect ? rect.join(',') : '-'}`);
      const estavaAtivo = ativo;
      ativo = visivel;
      if (!visivel) {
        if (quadroEl) quadroEl.style.visibility = 'hidden';
        ultimoRetangulo = null;
        agendarFechamentoOcioso();
        return;
      }
      cancelarFechamentoOcioso();
      const elemento = garantirQuadro();
      if (!elemento) return;
      if (pronto) {
        await restauro.restaurarConstrucao();
        if (!estavaAtivo) disparar('onGgbReady', {ok: true});
      }
      const mudouTamanho = !!rect && !!ultimoRetangulo
        && (rect[2] !== ultimoRetangulo[2] || rect[3] !== ultimoRetangulo[3]);
      if (mudouTamanho && pronto) await capturas.capturarSnapshot().catch(() => ({saved: false, reason: 'unavailable'}));
      if (rect) {
        aplicarRetangulo(rect);
        ultimoRetanguloConhecido = [...rect];
      }
      ultimoRetangulo = rect ? [...rect] : ultimoRetangulo;
      elemento.style.visibility = coberto ? 'hidden' : 'visible';
    },

    /** O snapshot ao sair da aba (`ggbSnapshot` do host). @returns {Promise<ResultadoSnapshot>} */
    ggbSnapshot: async () => capturas.capturarSnapshot(),

    /** A construção na hora de fechar o app. Fora da aba ela já foi guardada ao
     *  sair; antes do restauro o quadro ainda está em branco e não pode ir por cima.
     *  @returns {Promise<void>} */
    ggbAoFechar: async () => {
      if ((ativo || pedidosTutorAtivos > 0) && !restauro.pendente()) await capturas.capturarSnapshot();
    },

    /** O portão do restauro de backup (`withoutSnapshots` fiel, `geogebra-host.cjs:253-259`). */
    withoutSnapshots: (restaurar) => {
      cancelarFechamentoOcioso();
      return capturas.withoutSnapshots(restaurar);
    },

    /** Estado do quadro guardado (o botão "Voltar" do renderer). */
    ggbBoard: async () => {
      const estado = await quadroGuardado.estado();
      registrarReal('ggbBoard', `guardadas=${estado.kept} voltar=${estado.canGoBack}`);
      return estado;
    },

    /**
     * O `run` do tutor (`service.run`, `geogebra-host.cjs:376-383`): abre a aba
     * (`onGgbOpen`), espera o applet, limpa o quadro se a resposta começou agora
     * e roda o comando inteiro. Comando recusado é resposta, não erro.
     * @param {{command?: string, continuar?: boolean}} pedido
     * @returns {Promise<{ok: boolean, error?: string, state: ResumoDoTutor | null, board: {cleared: boolean, origin?: string}}>}
     */
    ggbTutorRun: (pedido = {}) => umPorVez(async () => {
      disparar('onGgbOpen', undefined);
      registrarReal('ggbTutorRun', 'tutor abriu o GeoGebra (onGgbOpen disparado)');
      await esperarPronto();
      if (!ponte) throw new Error(notaDoQuadro('ggb.err.openFirst'));
      const comando = typeof pedido.command === 'string' ? pedido.command.trim() : '';
      const board = await quadroGuardado.antesDeUsar({kind: 'run', continua: pedido.continuar === true});
      const resposta = await ponte.chamar('comando', {comando}, 10000)
        .catch((/** @type {any} */ erro) => ({ok: false, erro: erro?.motivo || erro?.message || String(erro)}));
      const ok = resposta?.ok === true;
      const state = await resumoDoAplet().catch(() => null);
      if (state) quadroGuardado.depoisDeExecutar(state);
      registrarReal('ggbTutorRun', `comando ${ok ? 'aceito' : 'recusado'}; objetos=${state?.count ?? '?'}`);
      void capturas.capturarSnapshot().catch(() => {});
      return {ok, ...(!ok && resposta?.erro ? {error: String(resposta.erro)} : {}), state, board};
    }),

    /**
     * O `state` do tutor: abre a aba e resume os objetos, sem mexer no quadro.
     * @returns {Promise<{ok: boolean, state: ResumoDoTutor}>}
     */
    ggbTutorState: () => umPorVez(async () => {
      disparar('onGgbOpen', undefined);
      await esperarPronto();
      return {ok: true, state: await resumoDoAplet()};
    }),

    /**
     * "Voltar à construção anterior" (`ggbRestore` do host): garante o
     * quadro aberto, volta, e captura o resultado como snapshot. Na fila dos
     * pedidos do tutor, como o `serial` do host: os dois ao mesmo tempo leem e
     * regravam as mesmas guardadas, e um apagaria a construção do outro.
     */
    ggbRestore: () => umPorVez(async () => {
      registrarReal('ggbRestore', 'início');
      await esperarPronto();
      const resultado = await quadroGuardado.voltar();
      registrarReal('ggbRestore', `restaurado=${resultado.restored} guardadas=${resultado.kept}`);
      await capturas.capturarSnapshot().catch(() => ({saved: false, reason: 'unavailable'}));
      return resultado;
    }),

    /** Recarrega o documento do applet (o "Recarregar" do estado de falha). */
    ggbRetry: async () => {
      cancelarFechamentoOcioso();
      const elemento = garantirQuadro();
      if (!elemento) return {ok: false};
      registrarReal('ggbRetry', `recarregando ${urlDoQuadro()}`);
      elemento.src = urlDoQuadro();
      return {ok: true};
    },

    /**
     * Congelar para o arrasto do divisor: no embed DOM o iframe segue o
     * retângulo a cada quadro e a página só recarrega 200 ms após o último
     * resize, então não há o que congelar — a captura volta vazia, como o
     * renderer espera (sem imagem de congelamento).
     */
    ggbFreeze: async () => {
      registrarReal('ggbFreeze', 'sem captura no embed DOM (o retângulo segue o arrasto)');
      return {dataUrl: ''};
    },

    /**
     * Captura do quadro para o tutor (`ggbShot`): a vista inteira do
     * applet, como o `capturePage` do host fiel — snapshot da própria
     * webview no retângulo do iframe (painel Álgebra incluído, mesmo
     * enquadramento e eixo x da 1.5.3), sem permissão de Gravação de
     * Tela e em toda plataforma (GGB-03). Só se a captura da vista
     * falhar por inteiro é que cai no maior canvas do applet, o
     * caminho anterior.
     */
    ggbShot: async () => {
      if (!quadroEl && fechadoPorOciosidade) {
        await esperarPronto();
      }
      if (!quadroEl || !ponte) throw new Error(notaDoQuadro('ggb.err.openFirst'));
      if (!pronto) throw new Error(notaDoQuadro('ggb.err.loading'));
      cancelarFechamentoOcioso();
      try {
        if (capturarVista) {
          const ret = quadroEl.getBoundingClientRect();
          if (ret.width > 0 && ret.height > 0) {
            try {
              const dataUrl = await capturarVista({x: ret.x, y: ret.y, width: ret.width, height: ret.height, viewportHeight: window.innerHeight, viewportWidth: window.innerWidth});
              if (typeof dataUrl === 'string' && dataUrl) {
                registrarReal('ggbShot-vista',
                  `vista inteira de ${Math.round(dataUrl.length / 1024)} KB rect=${Math.round(ret.width)}x${Math.round(ret.height)}`);
                return {dataUrl};
              }
              registrarReal('ggbShot-vista-falhou', 'resposta vazia da captura da vista; usando o canvas');
            } catch (erro) {
              registrarReal('ggbShot-vista-falhou',
                `${String(erro).slice(0, 160)}; usando o canvas`);
            }
          }
        }
        const resposta = await ponte.chamar('captura', {}, 10000);
        const dataUrl = resposta?.dataUrl;
        if (typeof dataUrl !== 'string' || !dataUrl) throw new Error(notaDoQuadro('ggb.err.shotEmpty'));
        registrarReal('ggbShot', `captura de ${Math.round(dataUrl.length / 1024)} KB`);
        return {dataUrl};
      } finally {
        if (!ativo && quadroEl && !timerOcioso && pedidosTutorAtivos === 0) agendarFechamentoOcioso();
      }
    },

    /** O quadro guardado (a etapa do tutor usa `antesDeUsar`/`depoisDeExecutar`). */
    quadroGuardado,

    /**
     * O `resetRestored` do host fiel (`geogebra-host.cjs:493`): a matéria ou
     * sessão Livre mudou (restauro/promoção), então a próxima abertura do
     * quadro reaplica o snapshot da matéria nova em vez de pular pela época
     * já restaurada; o snapshot vivo de outra matéria e os marcadores do
     * quadro guardado caem junto (`liveSnapshot=null`, `board.reset()`).
     */
    resetRestored() {
      cancelarFechamentoOcioso();
      capturas.limparSnapshotVivo();
      quadroGuardado.resetar();
      const epoca = restauro.reiniciarEpoca();
      /* A guardada é por matéria: o botão "Voltar" conta as da que abriu. */
      void quadroGuardado.emitir();
      registrarReal('ggbResetRestored', `época ${epoca}`);
    },
  };
}
