// @ts-check
/* Módulo puro da prova ao vivo do menu Alt (B.11 N36) no CI Linux/Xvfb:
   compara as linhas visíveis capturadas da janela X11 (XGetImage por
   x11-linhas-janela.py) e decide, por pixels observáveis, se a barra do
   menu nasceu oculta, mostrou no Alt isolado (o conteúdo desce e encolhe
   pela altura da barra), escondeu de novo, não mostrou em Alt+X e
   escondeu no clique no conteúdo ou na perda de foco. Espelha o
   `autoHideMenuBar` da 1.5.3 (`desk-menu.cjs:122`, `main.cjs:181`,
   `sidechat-window-host.cjs:121,198`). Não lança o app nem toca em disco:
   a prova captura a janela e um teste Node fixa os predicados. */

/** Altura mínima/máxima da barra do menu, em px, que o deslocamento do
 * conteúdo precisa acusar (a barra GTK mede ~24–32 px; 8 px separa oculta
 * de visível sem depender do tema do runner; 80 px é o teto do overlay). */
export const ALTURA_MINIMA_BARRA = 8;
export const ALTURA_MAXIMA_BARRA = 80;

/** Fração mínima de linhas informativas (não uniformes) da oculta que
 * precisam reaparecer deslocadas na captura visível. Tolerância só para
 * cursor/piscar ou hover, nunca para conteúdo que não deslocou. */
export const TAXA_MINIMA_VISIVEL = 0.9;

/** Fração mínima de linhas informativas que precisam coincidir, na mesma
 * posição, entre a linha de base oculta e o estado atual. */
export const TAXA_MINIMA_OCULTA = 0.95;

/** Mínimo de linhas informativas para a medida ter significado (uma janela
 * em branco não prova nada). */
export const MINIMO_LINHAS_INFORMATIVAS = 5;

/** Faixa do topo (em linhas) usada na comparação: a barra entra pelo topo e
 * desloca em bloco o cabeçalho (~44 px CSS; a borda inferior do cabeçalho
 * reage ao clique/foco); o corpo abaixo pode refluir (scrollbar/rodapé
 * preso à base) quando a altura útil muda. */
export const LINHAS_TOPO_COMPARACAO = 40;

/** Os seis passos exigidos do `autoHideMenuBar` na janela provada. */
export const PASSOS_MENU_ALT = Object.freeze([
  'barra oculta ao nascer',
  'Alt solto mostra',
  'Alt de novo esconde',
  'Alt+outra tecla não mostra',
  'com a barra visível, clique no conteúdo esconde',
  'com a barra visível, perda de foco esconde',
]);

/** @typedef {{h: string, u: boolean}} LinhaCapturada */
/** @typedef {{largura: number, altura: number, bitsPorPixel?: number, bytesPorLinha?: number, linhas: LinhaCapturada[]}} CapturaJanela */
/** @typedef {{encontrado: boolean, deslocamento: number, iguais: number, total: number, taxa: number, minimo: number, maximo: number, alternativas: Array<{deslocamento: number, iguais: number, total: number, taxa: number}>}} MedidaDeslocamento */

/**
 * Normaliza um id X11 (hex `0x...` ou decimal do xdotool) para o mesmo
 * formato canônico `0x...` minúsculo, para comparar saídas das ferramentas.
 * @param {unknown} valor
 * @returns {string}
 */
export function normalizarIdX11(valor) {
  const texto = String(valor ?? '').trim().toLowerCase();
  if (!/^(0x[0-9a-f]+|\d+)$/.test(texto)) return texto;
  return `0x${BigInt(texto).toString(16)}`;
}

/**
 * Lê a saída de `xwininfo -id <janela>` (Absolute upper-left X/Y, Width,
 * Height e Map State), com erro nomeado recebido × esperado.
 * @param {string} texto
 * @param {string} [id]
 * @returns {{x: number, y: number, width: number, height: number, mapState: string}}
 */
export function interpretarGeometriaXwininfo(texto, id = '?') {
  const bruto = String(texto ?? '');
  /** @param {RegExp} re @param {string} campo @returns {number} */
  const numero = (re, campo) => {
    const achado = re.exec(bruto);
    if (!achado) {
      throw new Error(`prova-dois-monitores-linux: xwininfo -id ${id} recebido sem ${campo} (${JSON.stringify(bruto.slice(0, 200))}); esperado saída completa do xwininfo.`);
    }
    return Number(achado[1]);
  };
  return {
    x: numero(/Absolute upper-left X:\s+(-?\d+)/, 'Absolute upper-left X'),
    y: numero(/Absolute upper-left Y:\s+(-?\d+)/, 'Absolute upper-left Y'),
    width: numero(/^\s*Width:\s+(\d+)/m, 'Width'),
    height: numero(/^\s*Height:\s+(\d+)/m, 'Height'),
    mapState: /Map State:\s+(\S+)/.exec(bruto)?.[1] ?? 'desconhecido',
  };
}

/**
 * Conta as linhas informativas (não uniformes) da captura.
 * @param {CapturaJanela} captura
 * @returns {number}
 */
export function contarLinhasInformativas(captura) {
  return (captura?.linhas || []).filter((linha) => !linha.u).length;
}

/**
 * Procura o deslocamento vertical do conteúdo entre a captura oculta
 * (linha de base) e a visível: para cada candidato d em [minimo, maximo],
 * compara as linhas informativas da oculta com a linha y+d da visível (o
 * conteúdo visível começa em y=d, pois a barra ocupa o topo). Devolve o
 * melhor candidato e as alternativas no topo para diagnóstico.
 * @param {CapturaJanela} oculta
 * @param {CapturaJanela} visivel
 * @param {{minimo?: number, maximo?: number}} [opcoes]
 * @returns {MedidaDeslocamento}
 */
export function encontrarDeslocamentoConteudo(oculta, visivel, opcoes = {}) {
  const minimo = opcoes.minimo ?? ALTURA_MINIMA_BARRA;
  const maximo = opcoes.maximo ?? ALTURA_MAXIMA_BARRA;
  /** @type {MedidaDeslocamento} */
  const vazio = {encontrado: false, deslocamento: 0, iguais: 0, total: 0, taxa: 0, minimo, maximo, alternativas: []};
  if (!oculta || !visivel || !Array.isArray(oculta.linhas) || !Array.isArray(visivel.linhas)) return vazio;
  if (oculta.linhas.length !== visivel.linhas.length) return vazio;
  const altura = oculta.linhas.length;
  const topo = Math.min(altura, LINHAS_TOPO_COMPARACAO);
  /** @type {number[]} */
  const informativasOcultas = [];
  for (let y = 0; y < topo; y++) {
    if (!oculta.linhas[y].u) informativasOcultas.push(y);
  }
  if (informativasOcultas.length < MINIMO_LINHAS_INFORMATIVAS) return vazio;
  /** @type {Array<{deslocamento: number, iguais: number, total: number, taxa: number}>} */
  const medidas = [];
  for (let d = minimo; d <= maximo; d++) {
    let iguais = 0;
    let total = 0;
    for (const y of informativasOcultas) {
      const destino = y + d;
      if (destino >= altura) continue;
      total += 1;
      if (!visivel.linhas[destino].u && visivel.linhas[destino].h === oculta.linhas[y].h) iguais += 1;
    }
    if (total < MINIMO_LINHAS_INFORMATIVAS) continue;
    medidas.push({deslocamento: d, iguais, total, taxa: iguais / total});
  }
  if (!medidas.length) return vazio;
  medidas.sort((a, b) => (b.taxa - a.taxa) || (a.deslocamento - b.deslocamento));
  const melhor = medidas[0];
  return {
    encontrado: melhor.taxa >= TAXA_MINIMA_VISIVEL,
    deslocamento: melhor.deslocamento,
    iguais: melhor.iguais,
    total: melhor.total,
    taxa: melhor.taxa,
    minimo,
    maximo,
    alternativas: medidas.slice(1, 4),
  };
}

/**
 * Valida que a captura atual mostra a barra (o conteúdo da linha de base
 * oculta aparece deslocado para baixo pela altura da barra, sem conteúdo
 * informativo no topo no lugar do conteúdo). Reprova nomeando recebido ×
 * esperado.
 * @param {CapturaJanela} oculta
 * @param {CapturaJanela} visivel
 * @param {string} [passo]
 * @returns {{deslocamento: number, iguais: number, total: number, taxa: number}}
 */
export function validarBarraVisivel(oculta, visivel, passo = 'Alt solto mostra') {
  if (!oculta || !visivel || oculta.largura !== visivel.largura || oculta.altura !== visivel.altura) {
    throw new Error(`prova-dois-monitores-linux: menu Alt (${passo}) recebido oculta=${JSON.stringify({w: oculta?.largura, h: oculta?.altura})} visivel=${JSON.stringify({w: visivel?.largura, h: visivel?.altura})}; esperado mesma janela nas duas capturas.`);
  }
  const medida = encontrarDeslocamentoConteudo(oculta, visivel);
  const informativasOcultas = contarLinhasInformativas(oculta);
  if (informativasOcultas < MINIMO_LINHAS_INFORMATIVAS) {
    throw new Error(`prova-dois-monitores-linux: menu Alt (${passo}) recebido ${informativasOcultas} linha(s) informativa(s) na captura oculta; esperado >= ${MINIMO_LINHAS_INFORMATIVAS} (janela em branco não mede o deslocamento do conteúdo).`);
  }
  if (!medida.encontrado || medida.taxa < TAXA_MINIMA_VISIVEL) {
    throw new Error(`prova-dois-monitores-linux: menu Alt (${passo}) recebido ${JSON.stringify(medida)} ocultaInformativas=${informativasOcultas}; esperado o conteúdo deslocado para baixo entre ${ALTURA_MINIMA_BARRA} e ${ALTURA_MAXIMA_BARRA} px com ao menos ${Math.round(TAXA_MINIMA_VISIVEL * 100)}% das linhas informativas coincidindo.`);
  }
  return {deslocamento: medida.deslocamento, iguais: medida.iguais, total: medida.total, taxa: medida.taxa};
}

/**
 * Valida que a captura atual voltou à geometria da linha de base oculta:
 * mesmas dimensões e as linhas informativas (união das duas capturas)
 * coincidindo na mesma posição.
 * @param {CapturaJanela} referencia
 * @param {CapturaJanela} atual
 * @param {string} [passo]
 * @returns {{iguais: number, total: number, taxa: number}}
 */
export function validarBarraOculta(referencia, atual, passo = 'barra oculta') {
  if (!referencia || !atual || referencia.largura !== atual.largura || referencia.altura !== atual.altura) {
    throw new Error(`prova-dois-monitores-linux: menu Alt (${passo}) recebido referencia=${JSON.stringify({w: referencia?.largura, h: referencia?.altura})} atual=${JSON.stringify({w: atual?.largura, h: atual?.altura})}; esperado mesma janela nas duas capturas.`);
  }
  const altura = referencia.linhas.length;
  const topo = Math.min(altura, LINHAS_TOPO_COMPARACAO);
  let iguais = 0;
  let total = 0;
  const divergentes = [];
  for (let y = 0; y < topo; y++) {
    const a = referencia.linhas[y];
    const b = atual.linhas[y];
    if (a.u && b.u) continue;
    total += 1;
    if (a.h === b.h && a.u === b.u) iguais += 1;
    else if (divergentes.length < 8) divergentes.push(y);
  }
  const informativas = total || contarLinhasInformativas(referencia);
  if (informativas < MINIMO_LINHAS_INFORMATIVAS) {
    throw new Error(`prova-dois-monitores-linux: menu Alt (${passo}) recebido ${informativas} linha(s) informativa(s); esperado >= ${MINIMO_LINHAS_INFORMATIVAS} para medir a barra oculta.`);
  }
  const taxa = total > 0 ? iguais / total : 0;
  if (taxa < TAXA_MINIMA_OCULTA) {
    throw new Error(`prova-dois-monitores-linux: menu Alt (${passo}) recebido iguais=${iguais}/${total} taxa=${taxa.toFixed(3)} linhasDivergentes=${JSON.stringify(divergentes)}; esperado >= ${TAXA_MINIMA_OCULTA} das linhas informativas coincidindo com a linha de base oculta na mesma posição (barra escondida).`);
  }
  return {iguais, total, taxa};
}

/**
 * Ponto de clique no meio do conteúdo visível, relativo à toplevel (o que
 * o `xdotool mousemove --window` usa): abaixo da barra de altura
 * `deslocamento` e dentro da janela.
 * @param {number} largura
 * @param {number} altura
 * @param {number} deslocamento
 * @returns {{x: number, y: number}}
 */
export function coordenadaCliqueConteudo(largura, altura, deslocamento) {
  if (!Number.isFinite(largura) || !Number.isFinite(altura) || largura <= 0 || altura <= 0
    || !Number.isFinite(deslocamento) || deslocamento < ALTURA_MINIMA_BARRA || deslocamento >= altura) {
    throw new Error(`prova-dois-monitores-linux: menu Alt: clique no conteúdo recebido largura=${largura} altura=${altura} deslocamento=${deslocamento}; esperado janela positiva com barra entre ${ALTURA_MINIMA_BARRA} px e a altura.`);
  }
  const x = Math.round(largura / 2);
  const y = Math.round(deslocamento + (altura - deslocamento) / 2);
  if (x < 0 || y < deslocamento || y >= altura) {
    throw new Error(`prova-dois-monitores-linux: menu Alt: clique no conteúdo recebido ponto=(${x},${y}); esperado dentro do conteúdo (y entre ${deslocamento} e ${altura}).`);
  }
  return {x, y};
}

/**
 * Descreve uma captura em uma linha de log da prova.
 * @param {CapturaJanela} captura
 * @returns {string}
 */
export function descreverCaptura(captura) {
  return `linhas=${captura.altura || captura.linhas?.length || 0} informativas=${contarLinhasInformativas(captura)} tamanho=${captura.largura}x${captura.altura}`;
}
