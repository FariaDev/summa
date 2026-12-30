// @ts-check
/* Medição de prévia de atividade na janela (B.8, o `publishPreview` do host
   real): o documento montado roda num iframe oculto pelo protocolo
   `mesa-activity:` (a figura medida roda estática por `srcdoc`, ver
   `medirDocumento`), os
   `notifications/message` de erro/exceção e o aviso de pronto do runtime
   (`activity-page-script.mjs`) viram `{height, errors}` para a ferramenta
   `previsualizar_atividade` do MCP mesa. Sem janela (teste Node), a medição
   devolve o erro nomeado em vez de fingir altura. */

import {origemSandboxPostMessageAceita, urlMesaActivity} from './protocolo-custom.mjs';

/* O mapa de níveis do `consoleOf` fiel (`activity-preview.cjs`): o log do
   runtime chega como `notifications/message` com `logger: 'console.…'` e o
   nível sai como o host expõe à ferramenta. */
const NIVEIS_CONSOLE = {'console.log': 'log', 'console.debug': 'log', 'console.info': 'info', 'console.warn': 'warning', 'console.error': 'error', exception: 'error'};
const QUIET_MS = 300;
const SETTLE_MAX_MS = 3000;
const MAX_CONSOLE = 200;
const MAX_TEXTO_CONSOLE = 2000;
/* Larguras do núcleo (`measureWidths` fiel, `desk/src/activity-view.mjs:43`
   → `activityview.core.js:221-223`), usadas pela publicação (`measure`). */
const LARGURAS_QUADRO = [320, 375, 430, 520, 640, 728, 860, 1000, 1144];

/** @param {number} ms @returns {Promise<void>} */
const esperarAssentar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * @param {{montarDocumento: (spec: any, tema?: string) => string,
 *   montarDocumentoEstatico?: (spec: any, tema?: string) => string,
 *   gravarDocumento?: (id: string, versao: number, html: string) => Promise<void>,
 *   registrarReal: (nome: string, detalhe: unknown) => void,
 *   prazoMs?: number}} deps a fiação do shim
 * @returns {{medir: (spec: any, tema?: string, largura?: number) => Promise<{previaId: string, height: number, errors: string[], consoleMessages: {level: string, text: string}[]}>,
 *   medirDocumento: (documentoHtml: string, opcoes?: {largura?: number, sobreposicoes?: (svg: any) => string[]}) => Promise<{height: number, rootHeight: number, plots: number, svgs: number, plotWarnings: string[], overlaps: string[], errors: string[]}>,
 *   montarDocumento: (spec: any, tema?: string) => string,
 *   montarDocumentoEstatico: (spec: any, tema?: string) => string}} o medidor já montado
 *   (os rascunhos de prévia vivem no cartão: `activity-preview-drafts.cjs`).
 */
export function criarMedidorDePrevia({montarDocumento, montarDocumentoEstatico, gravarDocumento, registrarReal, prazoMs = 6000}) {
  /**
   * A prévia viva monta pelo protocolo `mesa-activity:` (grava o documento
   * e aponta o iframe para ele), como os cartões e a 1.5.3: sob `srcdoc` o
   * WebKit herda o CSP da casca e não executa script inline nenhum do
   * filho — sem runtime, sem ready, sem console (medido na sonda da fatia
   * 11). A medição da prévia só escuta mensagens do runtime, nunca o DOM.
   * @param {string} idDoc @param {number} versao @param {string} documentoHtml
   * @returns {Promise<string>} a URL do protocolo para o iframe
   */
  async function urlDoProtocolo(idDoc, versao, documentoHtml) {
    if (typeof gravarDocumento !== 'function') {
      throw new Error(`gravarDocumento indisponível para ${idDoc}; esperado a fiação de casca_atividade_doc_gravar.`);
    }
    await gravarDocumento(idDoc, versao, documentoHtml);
    return urlMesaActivity(idDoc, versao, '/index.html');
  }

  let contador = 0;

  /**
   * Monta o documento de medição NA LARGURA do pedido (B5: medir a 760 px
   * fixos e imprimir noutra disfarçava quebra de linha e altura), escuta o
   * runtime até o pronto, espera a altura assentar em silêncio (B6, o
   * `settle` fiel: sem `size-changed` novo por 300 ms, teto 3.000 ms) e
   * devolve altura, erros e o console completo (B7, `consoleOf` fiel —
   * todos os níveis, 200 entradas de 2.000 caracteres).
   * @param {any} spec o spec cru da ferramenta
   * @param {string} [tema] `dark`/`light` do pedido (o padrão segue `system`)
   * @param {number} [largura] largura útil do pedido já limpa pelo executor
   */
  async function medir(spec, tema, largura) {
    contador += 1;
    const sufixo = `${Date.now().toString(36)}${(contador % 46656).toString(36).padStart(3, '0')}`.slice(-16);
    const previaId = `prv-${sufixo.padStart(8, '0')}`;
    if (typeof document === 'undefined' || typeof window === 'undefined') {
      return {previaId, height: 0, errors: ['medição de prévia indisponível sem janela (ambiente de teste)'], consoleMessages: []};
    }
    const larguraLimpa = Math.max(240, Math.min(1600, Math.round(Number(largura) || 360)));
    const documento = montarDocumento(spec, tema);
    const quadro = document.createElement('iframe');
    quadro.style.cssText = `position:fixed;left:-10000px;top:0;width:${larguraLimpa}px;height:900px;visibility:hidden;border:0`;
    quadro.title = 'Prévia de atividade';
    quadro.sandbox = 'allow-scripts';
    quadro.referrerPolicy = 'no-referrer';
    /** @type {string[]} */
    const erros = [];
    /** @type {{level: string, text: string}[]} */
    const consoleMessages = [];
    let altura = 0;
    let pronto = false;
    let tamanhos = 0;
    /** @param {MessageEvent} evento */
    const aoReceber = (evento) => {
      if (evento.source !== quadro.contentWindow) return;
      if (!origemSandboxPostMessageAceita(evento.origin)) return;
      const dados = evento.data;
      if (!dados || typeof dados !== 'object') return;
      if (dados.v === 1 && dados.type === 'ready' && dados.payload && typeof dados.payload.height === 'number') {
        altura = dados.payload.height;
        pronto = true;
      } else if (dados.v === 1 && dados.type === 'error') {
        const mensagem = String(dados.payload?.message || 'erro no artefato').slice(0, 400);
        if (!erros.includes(mensagem)) erros.push(mensagem);
      } else if (dados.jsonrpc === '2.0' && dados.method === 'notifications/message' && dados.params) {
        const nivel = NIVEIS_CONSOLE[String(dados.params.logger || '')]
          || (dados.params.level === 'error' ? 'error' : dados.params.level === 'warning' ? 'warning' : 'info');
        if (consoleMessages.length < MAX_CONSOLE) {
          consoleMessages.push({level: nivel, text: String(dados.params.data || '').slice(0, MAX_TEXTO_CONSOLE)});
        }
      } else if (dados.jsonrpc === '2.0' && dados.method === 'ui/notifications/size-changed' && typeof dados.params?.height === 'number') {
        altura = dados.params.height;
        tamanhos += 1;
      }
    };
    window.addEventListener('message', aoReceber);
    (document.body || document.documentElement).appendChild(quadro);
    /* Prévia viva pelo protocolo (ver urlDoProtocolo): sem gravar, não há
       runtime do outro lado para responder ready/console. */
    try {
      quadro.src = await urlDoProtocolo(`act-med-${previaId}`, 1, documento);
    } catch (erroGravar) {
      erros.push(`gravar o documento da prévia falhou: ${erroGravar instanceof Error ? erroGravar.message : String(erroGravar)}`);
      window.removeEventListener('message', aoReceber);
      quadro.remove();
      registrarReal('atividadePrevia', `previaId=${previaId} altura=0 erros=${erros.length}`);
      return {previaId, height: 0, errors: [...erros].slice(0, 12), consoleMessages};
    }
    const inicio = Date.now();
    while (!pronto && Date.now() - inicio < prazoMs) {
      await esperarAssentar(100);
    }
    if (!pronto) {
      erros.push(`a prévia não ficou pronta em ${prazoMs} ms`);
    } else {
      /* B6: o settle fiel — espera o quadro parar de mudar de tamanho. */
      const inicioSettle = Date.now();
      let ultimoConhecido = tamanhos;
      let ultimaMudanca = Date.now();
      while (Date.now() - inicioSettle < SETTLE_MAX_MS) {
        await esperarAssentar(40);
        if (tamanhos !== ultimoConhecido) {
          ultimoConhecido = tamanhos;
          ultimaMudanca = Date.now();
        } else if (Date.now() - ultimaMudanca >= QUIET_MS) {
          break;
        }
      }
    }
    window.removeEventListener('message', aoReceber);
    quadro.remove();
    const errosConsole = consoleMessages.filter((m) => m.level === 'error').map((m) => m.text);
    registrarReal('atividadePrevia', `previaId=${previaId} altura=${altura} erros=${erros.length + errosConsole.length}`);
    return {previaId, height: Math.round(altura), errors: [...erros, ...errosConsole].slice(0, 12), consoleMessages};
  }

  /**
   * Mede um documento já montado (a figura do executor): monta no iframe,
   * espera o pronto e lê do DOM o que a página fiel lia — quantos plots e
   * SVGs saíram, os avisos da cerca e as sobreposições por SVG. A altura
   * devolvida é a do conteúdo (`rootHeight` + o respiro de 12 px de cada
   * lado da página fiel), não a da janela.
   * @param {string} documentoHtml
   * @param {{largura?: number, sobreposicoes?: (svg: any) => string[]}} [opcoes]
   */
  async function medirDocumento(documentoHtml, opcoes = {}) {
    const vazio = {height: 0, rootHeight: 0, plots: 0, svgs: 0, plotWarnings: [], overlaps: [], errors: []};
    if (typeof document === 'undefined' || typeof window === 'undefined') {
      return {...vazio, errors: ['medição de documento indisponível sem janela (ambiente de teste)']};
    }
    const largura = Math.max(240, Math.round(Number(opcoes.largura) || 560));
    const quadro = document.createElement('iframe');
    quadro.style.cssText = `position:fixed;left:-10000px;top:0;width:${largura}px;height:720px;visibility:hidden;border:0`;
    quadro.title = 'Figura do tutor';
    /* A figura é a variante estática (`js: ''`): `allow-same-origin` sem
       `allow-scripts` mantém o DOM legível para medir e bloqueia qualquer
       script embutido no HTML recebido. */
    quadro.sandbox = 'allow-same-origin';
    quadro.referrerPolicy = 'no-referrer';
    (document.body || document.documentElement).appendChild(quadro);
    try {
      /* O documento da figura é a variante ESTÁTICA (HTML inline na raiz,
         montada pelo executor): a medição só lê o DOM e o sandbox acima
         bloqueia script embutido. O `readyState 'complete'` sozinho lê o
         documento em branco inicial do iframe antes do srcdoc montar
         (medido: altura 0, plots 0) — espera o evento `load` (registrado
         antes do srcdoc) e a raiz ganhar altura estável, como o settle
         da prévia (B6). */
      const carregou = new Promise((resolve) => {
        quadro.addEventListener('load', () => resolve(true), {once: true});
      });
      quadro.srcdoc = documentoHtml;
      const carregouPeloEvento = await Promise.race([
        carregou.then(() => true),
        new Promise((resolve) => setTimeout(() => resolve(false), prazoMs)),
      ]);
      if (!carregouPeloEvento) {
        return {...vazio, errors: [`a figura não ficou pronta em ${prazoMs} ms`]};
      }
      /** @type {Element | null} */
      let raiz = null;
      let alturaLeitura = 0;
      const inicioSettle = Date.now();
      let ultimaAltura = -1;
      let ultimaMudanca = Date.now();
      while (Date.now() - inicioSettle < prazoMs) {
        const filhoAtual = quadro.contentDocument;
        raiz = filhoAtual?.getElementById('mesa-activity-root') || filhoAtual?.body || null;
        if (raiz) {
          alturaLeitura = Math.ceil(raiz.getBoundingClientRect().height);
          if (alturaLeitura !== ultimaAltura) {
            ultimaAltura = alturaLeitura;
            ultimaMudanca = Date.now();
          } else if (alturaLeitura > 0 && Date.now() - ultimaMudanca >= 120) {
            break;
          }
        }
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
      if (!raiz) return {...vazio, errors: ['figura sem raiz no documento montado']};
      if (alturaLeitura === 0) {
        return {...vazio, errors: ['a figura não ganhou altura no documento montado']};
      }
      const plots = raiz.querySelectorAll('.plot-figure svg').length;
      const svgs = raiz.querySelectorAll('svg').length - plots;
      /** @param {Element} no @returns {string} */
      const textoAviso = (no) => [...no.children].map((filhoAviso) => (filhoAviso.textContent || '').trim()).filter(Boolean).join(' · ');
      const plotWarnings = [...raiz.querySelectorAll('.plot-warning')].map(textoAviso);
      /** @type {string[]} */
      const overlaps = [];
      if (typeof opcoes.sobreposicoes === 'function') {
        for (const svg of raiz.querySelectorAll('svg')) {
          try { overlaps.push(...(opcoes.sobreposicoes(svg) || [])); } catch { /* SVG sem caixa não avisa */ }
        }
      }
      const rootHeight = Math.ceil(raiz.getBoundingClientRect().height);
      registrarReal('atividadeFigura', `largura=${largura} plots=${plots} svgs=${svgs} altura=${rootHeight}`);
      return {height: rootHeight + 24, rootHeight, plots, svgs, plotWarnings, overlaps, errors: []};
    } finally {
      quadro.remove();
    }
  }

  /**
   * Mede o spec nas larguras do núcleo (`measureWidths` fiel) num só iframe,
   * como o `measure` de `desk/activity-preview.cjs:283-306`: devolve os pares
   * largura→altura e o console da medição (erro de console recusa a publicação
   * no host; falha da medição em si vai como `heights: undefined`).
   * @param {any} spec
   * @returns {Promise<{heights?: number[][], consoleMessages: {level: string, text: string}[]}>}
   */
  async function medirAlturas(spec) {
    /** @type {{level: string, text: string}[]} */
    const consoleMessages = [];
    if (typeof document === 'undefined' || typeof window === 'undefined') {
      return {heights: undefined, consoleMessages};
    }
    const quadro = document.createElement('iframe');
    quadro.style.cssText = `position:fixed;left:-10000px;top:0;width:${LARGURAS_QUADRO[0]}px;height:900px;visibility:hidden;border:0`;
    quadro.title = 'Medição da atividade';
    quadro.sandbox = 'allow-scripts';
    quadro.referrerPolicy = 'no-referrer';
    let altura = 0;
    let pronto = false;
    let tamanhos = 0;
    /** @param {MessageEvent} evento */
    const aoReceber = (evento) => {
      if (evento.source !== quadro.contentWindow) return;
      if (!origemSandboxPostMessageAceita(evento.origin)) return;
      const dados = evento.data;
      if (!dados || typeof dados !== 'object') return;
      if (dados.v === 1 && dados.type === 'ready' && dados.payload && typeof dados.payload.height === 'number') {
        altura = dados.payload.height;
        pronto = true;
      } else if (dados.jsonrpc === '2.0' && dados.method === 'notifications/message' && dados.params) {
        const nivel = NIVEIS_CONSOLE[String(dados.params.logger || '')]
          || (dados.params.level === 'error' ? 'error' : dados.params.level === 'warning' ? 'warning' : 'info');
        if (consoleMessages.length < MAX_CONSOLE) {
          consoleMessages.push({level: nivel, text: String(dados.params.data || '').slice(0, MAX_TEXTO_CONSOLE)});
        }
      } else if (dados.jsonrpc === '2.0' && dados.method === 'ui/notifications/size-changed' && typeof dados.params?.height === 'number') {
        altura = dados.params.height;
        tamanhos += 1;
      }
    };
    window.addEventListener('message', aoReceber);
    /** @type {number[][]} */
    let pares = [];
    try {
      (document.body || document.documentElement).appendChild(quadro);
      const documento = montarDocumento(spec, 'light');
      contador += 1;
      quadro.src = await urlDoProtocolo(`act-med-alt-${contador}`, 1, documento);
      const inicio = Date.now();
      while (!pronto && Date.now() - inicio < prazoMs) {
        await esperarAssentar(100);
      }
      if (pronto) {
        for (const largura of LARGURAS_QUADRO) {
          quadro.style.width = `${largura}px`;
          let ultimoConhecido = tamanhos;
          let ultimaMudanca = Date.now();
          const inicioSettle = Date.now();
          while (Date.now() - inicioSettle < SETTLE_MAX_MS) {
            await esperarAssentar(40);
            if (tamanhos !== ultimoConhecido) {
              ultimoConhecido = tamanhos;
              ultimaMudanca = Date.now();
            } else if (Date.now() - ultimaMudanca >= QUIET_MS) {
              break;
            }
          }
          if (!(Number(altura) > 0)) {
            pares = [];
            break;
          }
          pares.push([largura, Math.round(Number(altura))]);
        }
        if (pares.length !== LARGURAS_QUADRO.length) pares = [];
      }
    } catch {
      pares = [];
    } finally {
      window.removeEventListener('message', aoReceber);
      quadro.remove();
    }
    return {heights: pares.length ? pares : undefined, consoleMessages};
  }

  return {
    medir,
    medirAlturas,
    medirDocumento,
    /** O documento que `medir` montaria (a impressão relê os mesmos bytes). @param {any} spec @param {string} [tema] @returns {string} */
    montarDocumento: (spec, tema) => montarDocumento(spec, tema),
    /** A variante estática para impressão sob srcdoc (sem script de inserção). @param {any} spec @param {string} [tema] @returns {string} */
    montarDocumentoEstatico: (spec, tema) => (montarDocumentoEstatico || montarDocumento)(spec, tema),
  };
}
