// @ts-check
/* Compara a fiel 1.5.3 medida no MESMO run Linux (capturar-153-tutormesa-linux,
   Electron/Chromium sob Xvfb a DPR 2) com o porte Linux (provar-tauri-tutormesa-linux,
   WebKitGTK sob Xvfb a DPR 2). Lê só os despejos/medições já gravados em `--dir`
   (fiel-mesa-<tema>.json, porte-mesa-<tema>.json; medicao-*.json opcional):
   - lista elementos que sumiram, sobraram ou andaram > 2 px (a regra de
     tolerância da fase 1), além de texto/attrs/estilos divergentes;
   - compara a linha do yDevice=716 (yCss=358 na foto): a foto leva a faixa de
     32 px CSS no topo, então essa linha é o yCss=326 do conteúdo (onde mora a
     borda de topo do `.codeblock`/`pre`); a coordenada yCss=358 do despejo
     (que no porte coincide com o rótulo lateral 'Formulário & apoio') também
     é comparada, com o mesmo critério de ±2 px.
   Não decide aceite: só mede e sai 0 com o relatório; falha nomeado se faltar
   um despejo ou o JSON for ilegível.
   Uso: node scripts/comparar-fiel-porte-linux.mjs --dir provas-tutor-linux [--json] */
import {existsSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {compararEstruturas, expandirDespejo, normalizarColecao} from './estrutural.mjs';

export const TEMAS_FIEL_LINUX = Object.freeze(['claro', 'escuro']);
export const LIMIAR_PX = 2;
export const PAD_TITULO_CSS = 32;
export const Y_DEVICE_FIEL = 716;
export const MARGEM_FAIXA_CSS = 2;

/**
 * @typedef {{caminho: string, tag: string, texto: string, attrs: Record<string, string>, rect: number[], estilo: Record<string, string>}} LinhaExpandida
 * @typedef {{caminho: string, tag: string, texto: string, rect: number[]}} ElementoDaFaixa
 */

/**
 * Argumentos do CLI (puro; recusa nomeada).
 * @param {string[]} argv
 * @returns {{dir: string, json: boolean}}
 */
export function lerArgumentosComparador(argv) {
  let dir = 'provas-tutor-linux';
  let json = false;
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--json') { json = true; continue; }
    if (flag === '--dir') {
      const valor = argv[++i];
      if (valor === undefined || valor.startsWith('--')) {
        throw new Error(`comparar-fiel-porte-linux: --dir sem valor; esperado pasta com fiel-mesa-*.json e porte-mesa-*.json (recebido ${JSON.stringify(valor ?? null)}).`);
      }
      dir = valor;
      continue;
    }
    throw new Error(`comparar-fiel-porte-linux: flag desconhecida ${flag}; esperado --dir <pasta> e/ou --json.`);
  }
  return {dir: path.resolve(dir), json};
}

/**
 * Delta absoluto entre duas caixas [x, y, w, h] (arredondado a 4 casas).
 * @param {number[]} a @param {number[]} b
 * @returns {number[]}
 */
function deltaCaixa(a, b) {
  const n = Math.max(a.length, b.length);
  const saida = [];
  for (let i = 0; i < n; i++) {
    const da = Number(a[i] ?? 0);
    const db = Number(b[i] ?? 0);
    saida.push(Number(Math.abs(da - db).toFixed(4)));
  }
  return saida;
}

/**
 * Expande e valida um despejo compacto (o mesmo `expandirDespejo` do
 * comparador estrutural); vazio vira erro nomeado com o lado.
 * @param {any} despejo @param {string} lado
 * @returns {{locale: string, linhas: LinhaExpandida[]}}
 */
function expandirLado(despejo, lado) {
  const expandido = expandirDespejo(despejo);
  if (!expandido.linhas.length) {
    throw new Error(`comparar-fiel-porte-linux: despejo ${lado} vazio; esperado as linhas de despejarEstrutura da mesa do tutor.`);
  }
  return /** @type {{locale: string, linhas: LinhaExpandida[]}} */ (expandido);
}

/**
 * Elementos cujo topo (rect.y) cai a até `margem` px da linha horizontal `y`.
 * @param {{linhas: LinhaExpandida[]}} expandido @param {number} y @param {number} [margem]
 * @returns {ElementoDaFaixa[]}
 */
export function elementosNaFaixa(expandido, y, margem = MARGEM_FAIXA_CSS) {
  const out = [];
  for (const linha of expandido.linhas) {
    const rect = linha.rect;
    if (!Array.isArray(rect) || rect.length < 4 || !Number.isFinite(rect[1])) continue;
    if (Math.abs(rect[1] - y) <= margem) {
      out.push({caminho: linha.caminho, tag: linha.tag, texto: linha.texto, rect: rect.slice(0, 4)});
    }
  }
  return out;
}

/**
 * Compara os elementos na faixa horizontal `y` dos dois lados (por caminho
 * DOM): mostra a caixa da fiel, a do porte e o delta quando o elemento existe
 * nos dois.
 * @param {{linhas: LinhaExpandida[]}} fiel @param {{linhas: LinhaExpandida[]}} porte
 * @param {number} y @param {number} [margem]
 * @returns {Array<{caminho: string, tag: string, texto: string, fiel: number[]|null, porte: number[]|null, delta: number[]|null}>}
 */
export function compararFaixa(fiel, porte, y, margem = MARGEM_FAIXA_CSS) {
  const mapaFiel = new Map(elementosNaFaixa(fiel, y, margem).map((e) => [e.caminho, e]));
  const mapaPorte = new Map(elementosNaFaixa(porte, y, margem).map((e) => [e.caminho, e]));
  const caminhos = [...new Set([...mapaFiel.keys(), ...mapaPorte.keys()])];
  return caminhos.map((caminho) => {
    const a = mapaFiel.get(caminho);
    const b = mapaPorte.get(caminho);
    const referencia = /** @type {ElementoDaFaixa} */ (a ?? b);
    return {
      caminho,
      tag: referencia.tag,
      texto: referencia.texto,
      fiel: a ? a.rect : null,
      porte: b ? b.rect : null,
      delta: a && b ? deltaCaixa(a.rect, b.rect) : null,
    };
  });
}

/**
 * Acha o `<pre>` e o seu pai (o `.codeblock`) num despejo expandido.
 * @param {{linhas: LinhaExpandida[]}} expandido
 * @returns {{pre: {caminho: string, rect: number[]}|null, pai: {caminho: string, rect: number[]}|null}}
 */
export function acharPreEPai(expandido) {
  const pre = expandido.linhas.find((linha) => linha.tag === 'pre');
  if (!pre) return {pre: null, pai: null};
  const caminhoPai = pre.caminho.slice(0, pre.caminho.lastIndexOf('>'));
  const pai = expandido.linhas.find((linha) => linha.caminho === caminhoPai) ?? null;
  return {
    pre: {caminho: pre.caminho, rect: pre.rect.slice(0, 4)},
    pai: pai ? {caminho: pai.caminho, rect: pai.rect.slice(0, 4)} : null,
  };
}

/**
 * @param {{linhas: LinhaExpandida[]}} fiel @param {{linhas: LinhaExpandida[]}} porte
 */
function compararPreECodeblock(fiel, porte) {
  const a = acharPreEPai(fiel);
  const b = acharPreEPai(porte);
  const delta = (/** @type {number[]|null} */ x, /** @type {number[]|null} */ y) => (x && y ? deltaCaixa(x, y) : null);
  return {
    pre: {fiel: a.pre, porte: b.pre, delta: delta(a.pre?.rect ?? null, b.pre?.rect ?? null)},
    pai: {fiel: a.pai, porte: b.pai, delta: delta(a.pai?.rect ?? null, b.pai?.rect ?? null)},
  };
}

/**
 * Resumo da medição pré-mono (frações de px que o despejo arredondado não
 * guarda): `pre`, `codePre`, `constSpan`, linhas do `pre` e blocos KaTeX.
 * @param {any} medicao
 * @returns {{pre: {rect: number[]|null, lineHeight: string|null, padding: string[]|null}|null,
 *            codePre: {rect: number[]|null, lineHeight: string|null, padding: string[]|null}|null,
 *            constSpan: {rect: number[]|null, lineHeight: string|null, padding: string[]|null}|null,
 *            linhasPre: number|null, katex: number|null}|null}
 */
export function resumoMedicao(medicao) {
  if (!medicao || typeof medicao !== 'object') return null;
  const dom = medicao.dom && typeof medicao.dom === 'object' ? medicao.dom : {};
  /** @param {any} valor */
  const bloco = (valor) => (valor && typeof valor === 'object'
    ? {
      rect: Array.isArray(valor.rect) ? valor.rect.map(Number) : null,
      lineHeight: typeof valor.lineHeight === 'string' ? valor.lineHeight : null,
      padding: Array.isArray(valor.padding) ? valor.padding.map(String) : null,
    }
    : null);
  return {
    pre: bloco(dom.pre),
    codePre: bloco(dom.codePre),
    constSpan: bloco(dom.constSpan),
    linhasPre: Array.isArray(dom.preTexto) ? dom.preTexto.length : null,
    katex: Array.isArray(medicao.katex) ? medicao.katex.length : null,
  };
}

/**
 * @param {any} medicaoFiel @param {any} medicaoPorte
 */
function compararMedicao(medicaoFiel, medicaoPorte) {
  const fiel = resumoMedicao(medicaoFiel);
  const porte = resumoMedicao(medicaoPorte);
  if (!fiel && !porte) return null;
  /** @param {'pre'|'codePre'|'constSpan'} campo */
  const deltaDe = (campo) => {
    const a = fiel?.[campo]?.rect ?? null;
    const b = porte?.[campo]?.rect ?? null;
    return a && b && a.length === b.length ? deltaCaixa(a, b) : null;
  };
  return {fiel, porte, deltaPre: deltaDe('pre'), deltaCodePre: deltaDe('codePre'), deltaConst: deltaDe('constSpan')};
}

/* Dossiê scrollbar clássica Linux: o bloco `b4` do relatório é o 5º
   wrapper `.katex` (índice 4), o único de largura de coluna (356×366 no
   par c30c013d +10 px); os outros são fórmulas inline de largura própria. */
export const INDICE_B4_KATEX = 4;

/**
 * @param {any} linha
 * @returns {number[]|null}
 */
function rectDaCaixa(linha) {
  const rect = linha && linha.rect;
  return Array.isArray(rect) && rect.length >= 4
    ? rect.slice(0, 4).map(Number) : null;
}

/**
 * Container de rolagem do Tutor (`#messages`) e o artigo da resposta
 * (ancestral do `pre`) dentro de um despejo expandido.
 * @param {{linhas: LinhaExpandida[]}} expandido
 * @param {{caminho: string}|null} pre
 * @returns {{mensagens: LinhaExpandida|null, artigo: LinhaExpandida|null}}
 */
function caixaDaRolagem(expandido, pre) {
  const mensagens = expandido.linhas.find((linha) => linha.tag === 'div'
    && linha.attrs && linha.attrs.id === 'messages') ?? null;
  /** @type {LinhaExpandida|null} */
  let artigo = null;
  if (pre && typeof pre.caminho === 'string') {
    const partes = pre.caminho.split('>');
    for (let k = partes.length - 1; k >= 1 && !artigo; k--) {
      const prefixo = partes.slice(0, k).join('>');
      const linha = expandido.linhas.find((l) => l.caminho === prefixo);
      if (linha && linha.tag === 'article') artigo = linha;
    }
  }
  return {mensagens, artigo};
}

/**
 * Resumo do dossiê scrollbar clássica: geometria de `#messages` e do
 * artigo da resposta, barra de rolagem derivada (`#messages` − padding
 * horizontal simétrico − artigo; CSS `#messages{padding:var(--space-4)
 * var(--space-5)}`, 12 px laterais, conferido pelo offset esquerdo) e
 * larguras de `.codeblock`, `pre` e `b4` (`medicao.katex[4]`).
 * @param {{linhas: LinhaExpandida[]}} fiel
 * @param {{linhas: LinhaExpandida[]}} porte
 * @param {any} [medicaoFiel]
 * @param {any} [medicaoPorte]
 * @returns {{
 *   fiel: {mensagens: number[]|null, article: number[]|null, paddingH: number|null,
 *          barra: number|null, codeblock: number[]|null, pre: number[]|null, b4: number[]|null},
 *   porte: {mensagens: number[]|null, article: number[]|null, paddingH: number|null,
 *           barra: number|null, codeblock: number[]|null, pre: number[]|null, b4: number[]|null},
 *   delta: {barra: number|null, codeblock: number|null, pre: number|null, b4: number|null}}}
 */
export function resumirRolagem(fiel, porte, medicaoFiel, medicaoPorte) {
  /** @param {{linhas: LinhaExpandida[]}} expandido @param {any} medicao */
  const lado = (expandido, medicao) => {
    const preECodeblock = acharPreEPai(expandido);
    const {mensagens, artigo} = caixaDaRolagem(expandido, preECodeblock.pre);
    const rectMensagens = rectDaCaixa(mensagens);
    const rectArtigo = rectDaCaixa(artigo);
    const paddingH = rectMensagens && rectArtigo
      ? Number((rectArtigo[0] - rectMensagens[0]).toFixed(4)) : null;
    const barra = rectMensagens && rectArtigo && paddingH !== null
      ? Number((rectMensagens[2] - 2 * paddingH - rectArtigo[2]).toFixed(4)) : null;
    const katex = Array.isArray(medicao?.katex) ? medicao.katex : [];
    return {
      mensagens: rectMensagens,
      article: rectArtigo,
      paddingH,
      barra,
      codeblock: rectDaCaixa(preECodeblock.pai),
      pre: rectDaCaixa(preECodeblock.pre),
      b4: rectDaCaixa(katex[INDICE_B4_KATEX]),
    };
  };
  const a = lado(fiel, medicaoFiel);
  const b = lado(porte, medicaoPorte);
  /** @param {number[]|null} x @param {number[]|null} y */
  const deltaLargura = (x, y) => (x && y && Number.isFinite(x[2]) && Number.isFinite(y[2])
    ? Number(Math.abs(x[2] - y[2]).toFixed(4)) : null);
  return {
    fiel: a,
    porte: b,
    delta: {
      barra: a.barra !== null && b.barra !== null
        ? Number(Math.abs(a.barra - b.barra).toFixed(4)) : null,
      codeblock: deltaLargura(a.codeblock, b.codeblock),
      pre: deltaLargura(a.pre, b.pre),
      b4: deltaLargura(a.b4, b.b4),
    },
  };
}

/**
 * Estado SEM overflow da condição 1 da Opção A no Linux: o `#messages` medido
 * antes do turno entrega a largura da fiel sem a reserva de 10px (390 − 12 −
 * 12 = 366, barra 0, inline do shim vazio). Compara fiel 1.5.3 × porte.
 * @param {any} medicaoFiel
 * @param {any} medicaoPorte
 * @returns {{fiel: any, porte: any, delta: {barra: number|null, larguraUtil: number|null,
 *   clientWidth: number|null, paddingRight: number|null}}|null}
 */
export function resumirSemRolagem(medicaoFiel, medicaoPorte) {
  /** @param {any} m */
  const lado = (m) => {
    if (!m || typeof m !== 'object') return null;
    /** @param {any} v @returns {number|null} */
    const n = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
    return {
      transborda: m.transborda === true,
      barra: n(m.barra),
      larguraUtil: n(m.larguraUtil),
      clientWidth: n(m.clientWidth),
      offsetWidth: n(m.offsetWidth),
      paddingLeft: n(m.paddingLeft),
      paddingRight: n(m.paddingRight),
      inlinePaddingRight: String(m.inlinePaddingRight ?? ''),
      scrollHeight: n(m.scrollHeight),
      clientHeight: n(m.clientHeight),
      filhos: n(m.filhos),
    };
  };
  const a = lado(medicaoFiel);
  const b = lado(medicaoPorte);
  if (!a && !b) return null;
  /** @param {'barra'|'larguraUtil'|'clientWidth'|'paddingRight'} campo @returns {number|null} */
  const delta = (campo) => (a && b && a[campo] !== null && b[campo] !== null
    ? Number(Math.abs(a[campo] - b[campo]).toFixed(4)) : null);
  return {
    fiel: a,
    porte: b,
    delta: {
      barra: delta('barra'),
      larguraUtil: delta('larguraUtil'),
      clientWidth: delta('clientWidth'),
      paddingRight: delta('paddingRight'),
    },
  };
}

/**
 * Valida a medição do estado sem overflow (o harness do porte e a fiel a
 * exigem): campos numéricos e `transborda === false` — o estado só vale como
 * "sem rolagem" se o rolador não transbordou.
 * @param {any} medida
 * @param {string} lado
 * @returns {true}
 */
export function validarMedicaoSemRolagem(medida, lado) {
  const campos = ['scrollHeight', 'clientHeight', 'offsetWidth', 'clientWidth',
    'paddingLeft', 'paddingRight', 'bordas', 'barra', 'larguraUtil'];
  const faltando = campos.filter((campo) => medida?.[campo] === null || medida?.[campo] === undefined
    || !Number.isFinite(Number(medida[campo])));
  if (faltando.length || typeof medida?.transborda !== 'boolean') {
    throw new Error(`comparar-fiel-porte-linux: medição sem rolagem do ${lado} sem os campos esperados (${faltando.join(', ') || 'transborda'}; recebido ${JSON.stringify(medida ?? null)}); esperado o objeto de medirLarguraMensagensSemRolagem.`);
  }
  if (medida.transborda) {
    throw new Error(`comparar-fiel-porte-linux: medição sem rolagem do ${lado} com transborda=true (scrollHeight=${medida.scrollHeight} clientHeight=${medida.clientHeight}); esperado o estado SEM overflow (#messages antes do turno).`);
  }
  return true;
}

/**
 * @typedef {{fielLinhas: number, porteLinhas: number, fielLocale: string, porteLocale: string,
 *   y: {yDevice: number, padTituloCss: number, yImagemCss: number, yConteudoCss: number,
 *       linhaDaFoto: ReturnType<typeof compararFaixa>, linhaDoDespejo: ReturnType<typeof compararFaixa>,
 *       preECodeblock: ReturnType<typeof compararPreECodeblock>},
 *   medicao: ReturnType<typeof compararMedicao>,
 *   rolagem: ReturnType<typeof resumirRolagem>,
 *   semRolagem: ReturnType<typeof resumirSemRolagem>,
 *   grupos: {sumindo: string[], sobrando: string[], andouMaisDe2px: string[], textoDiferente: string[],
 *            attrsDiferentes: string[], estilosDiferentes: string[], erroVisivel: string[], outros: string[]},
 *   avisos: string[], totalFalhas: number}} ResultadoTema
 */

/**
 * Compara os despejos (compactos do `despejarEstrutura`) dos dois lados num
 * tema, mais a linha do yDevice da foto e as medições quando presentes.
 * @param {any} fielDespejo @param {any} porteDespejo
 * @param {{medicaoFiel?: any, medicaoPorte?: any, semRolagemFiel?: any, semRolagemPorte?: any, yDevice?: number}} [opcoes]
 * @returns {ResultadoTema}
 */
export function compararTema(fielDespejo, porteDespejo, opcoes = {}) {
  const fiel = expandirLado(fielDespejo, 'fiel');
  const porte = expandirLado(porteDespejo, 'porte');
  const comparacao = compararEstruturas(
    normalizarColecao(fielDespejo, []),
    normalizarColecao(porteDespejo, []),
    {toleranciaPx: LIMIAR_PX},
  );
  /** @type {ResultadoTema['grupos']} */
  const grupos = {
    sumindo: [], sobrando: [], andouMaisDe2px: [], textoDiferente: [],
    attrsDiferentes: [], estilosDiferentes: [], erroVisivel: [], outros: [],
  };
  for (const linha of comparacao.falhas) {
    if (linha.startsWith('FALTA-NO-PORTE ')) grupos.sumindo.push(linha);
    else if (linha.startsWith('SOBRA-NO-PORTE ')) grupos.sobrando.push(linha);
    else if (linha.startsWith('CAIXA ')) grupos.andouMaisDe2px.push(linha);
    else if (linha.startsWith('TEXTO ')) grupos.textoDiferente.push(linha);
    else if (linha.startsWith('ATTR ')) grupos.attrsDiferentes.push(linha);
    else if (linha.startsWith('ESTILO ')) grupos.estilosDiferentes.push(linha);
    else if (linha.startsWith('ERROVISIVEL ')) grupos.erroVisivel.push(linha);
    else grupos.outros.push(linha);
  }
  const yDevice = Number.isFinite(opcoes.yDevice) ? Number(opcoes.yDevice) : Y_DEVICE_FIEL;
  const yImagemCss = yDevice / 2;
  const yConteudoCss = yImagemCss - PAD_TITULO_CSS;
  return {
    fielLinhas: fiel.linhas.length,
    porteLinhas: porte.linhas.length,
    fielLocale: fiel.locale,
    porteLocale: porte.locale,
    y: {
      yDevice,
      padTituloCss: PAD_TITULO_CSS,
      yImagemCss,
      yConteudoCss,
      linhaDaFoto: compararFaixa(fiel, porte, yConteudoCss),
      linhaDoDespejo: compararFaixa(fiel, porte, yImagemCss),
      preECodeblock: compararPreECodeblock(fiel, porte),
    },
    medicao: compararMedicao(opcoes.medicaoFiel, opcoes.medicaoPorte),
    rolagem: resumirRolagem(fiel, porte, opcoes.medicaoFiel, opcoes.medicaoPorte),
    semRolagem: resumirSemRolagem(opcoes.semRolagemFiel, opcoes.semRolagemPorte),
    grupos,
    avisos: comparacao.avisos,
    totalFalhas: comparacao.falhas.length,
  };
}

/**
 * Lê os arquivos de um tema em `dir` e devolve o resultado da comparação.
 * @param {string} dir @param {'claro'|'escuro'} tema @param {number} [yDevice]
 * @returns {ResultadoTema}
 */
export function carregarTema(dir, tema, yDevice = Y_DEVICE_FIEL) {
  /** @param {string} nome */
  const ler = (nome) => {
    const caminho = path.join(dir, nome);
    if (!existsSync(caminho)) {
      throw new Error(`comparar-fiel-porte-linux: ${caminho} ausente; esperado o despejo ${nome} do mesmo run (fiel e porte, claro e escuro).`);
    }
    try {
      return JSON.parse(readFileSync(caminho, 'utf8'));
    } catch (erro) {
      throw new Error(`comparar-fiel-porte-linux: ${caminho} não é JSON legível (${/** @type {Error} */ (erro).message}); esperado o despejo compacto de despejarEstrutura.`);
    }
  };
  /** @param {string} nome */
  const lerOpcional = (nome) => (existsSync(path.join(dir, nome)) ? ler(nome) : null);
  return compararTema(ler(`fiel-mesa-${tema}.json`), ler(`porte-mesa-${tema}.json`), {
    medicaoFiel: lerOpcional(`medicao-fiel-${tema}.json`),
    medicaoPorte: lerOpcional(`medicao-porte-${tema}.json`),
    semRolagemFiel: lerOpcional(`sem-rolagem-fiel-${tema}.json`),
    semRolagemPorte: lerOpcional(`sem-rolagem-porte-${tema}.json`),
    yDevice,
  });
}

/**
 * @param {number[]|null} rect @returns {string}
 */
function rectTexto(rect) {
  return rect ? JSON.stringify(rect) : '—';
}

/**
 * @param {Array<{caminho: string, tag: string, texto: string, fiel: number[]|null, porte: number[]|null, delta: number[]|null}>} faixa
 * @param {string[]} linhas
 */
function imprimirFaixa(faixa, linhas) {
  if (!faixa.length) {
    linhas.push('  (nenhum elemento com topo a ±2 px da linha)');
    return;
  }
  for (const item of faixa) {
    const delta = item.delta ? ` delta=${JSON.stringify(item.delta)}` : '';
    const texto = item.texto ? ` "${item.texto.slice(0, 60)}"` : '';
    linhas.push(`  ${item.tag}${texto} fiel=${rectTexto(item.fiel)} porte=${rectTexto(item.porte)}${delta} (${item.caminho})`);
  }
}

/**
 * @param {string} titulo @param {string[]} itens @param {string[]} linhas
 */
function imprimirLista(titulo, itens, linhas) {
  linhas.push(`${titulo} (${itens.length}):`);
  if (!itens.length) {
    linhas.push('  (nenhum)');
    return;
  }
  for (const item of itens) linhas.push(`  ${item}`);
}

/**
 * Relatório textual legível (o mesmo conteúdo do `--json`, em seções).
 * @param {Record<string, ResultadoTema>} temas
 * @returns {string}
 */
export function formatarTexto(temas) {
  const linhas = [];
  for (const tema of TEMAS_FIEL_LINUX) {
    const r = temas[tema];
    if (!r) continue;
    linhas.push(`=== ${tema} ===`);
    linhas.push(`fiel: ${r.fielLinhas} linhas (locale ${r.fielLocale}) × porte: ${r.porteLinhas} linhas (locale ${r.porteLocale})`);
    if (r.medicao) {
      const mf = r.medicao.fiel?.pre ?? null;
      const mp = r.medicao.porte?.pre ?? null;
      linhas.push(`medicao pre: fiel=${rectTexto(mf?.rect ?? null)} (linha ${mf?.lineHeight ?? '—'}) × porte=${rectTexto(mp?.rect ?? null)} (linha ${mp?.lineHeight ?? '—'})`
        + ` delta=${JSON.stringify(r.medicao.deltaPre)} codePre=${JSON.stringify(r.medicao.deltaCodePre)} const=${JSON.stringify(r.medicao.deltaConst)}`);
    }
    linhas.push(`yDevice=${r.y.yDevice} (yCss da foto=${r.y.yImagemCss}; a foto leva a faixa de ${r.y.padTituloCss} px CSS no topo, então a linha do conteúdo é yCss=${r.y.yConteudoCss}):`);
    linhas.push(`  faixa yCss=${r.y.yConteudoCss} no conteúdo (±${MARGEM_FAIXA_CSS} px no topo):`);
    imprimirFaixa(r.y.linhaDaFoto, linhas);
    const pc = r.y.preECodeblock;
    linhas.push(`  pre: fiel=${rectTexto(pc.pre.fiel?.rect ?? null)} porte=${rectTexto(pc.pre.porte?.rect ?? null)} delta=${JSON.stringify(pc.pre.delta)}`);
    linhas.push(`  pai do pre (codeblock): fiel=${rectTexto(pc.pai.fiel?.rect ?? null)} porte=${rectTexto(pc.pai.porte?.rect ?? null)} delta=${JSON.stringify(pc.pai.delta)}`);
    if (r.rolagem) {
      const ro = r.rolagem;
      const larguraDe = (/** @type {number[]|null} */ rect) => (rect ? String(rect[2]) : '—');
      linhas.push(`  rolagem (#messages): fiel=${rectTexto(ro.fiel.mensagens)} porte=${rectTexto(ro.porte.mensagens)} paddingH fiel=${ro.fiel.paddingH ?? '—'} porte=${ro.porte.paddingH ?? '—'} barra fiel=${ro.fiel.barra ?? '—'} porte=${ro.porte.barra ?? '—'} delta=${ro.delta.barra ?? '—'}`);
      linhas.push(`  larguras: codeblock fiel=${larguraDe(ro.fiel.codeblock)} porte=${larguraDe(ro.porte.codeblock)} delta=${ro.delta.codeblock ?? '—'}; pre fiel=${larguraDe(ro.fiel.pre)} porte=${larguraDe(ro.porte.pre)} delta=${ro.delta.pre ?? '—'}; b4 (katex[4]) fiel=${larguraDe(ro.fiel.b4)} porte=${larguraDe(ro.porte.b4)} delta=${ro.delta.b4 ?? '—'}`);
    }
    if (r.semRolagem) {
      const sr = r.semRolagem;
      const num = (/** @type {number|null|undefined} */ v) => (v === null || v === undefined ? '—' : String(v));
      linhas.push(`  sem rolagem (#messages, antes do turno): transborda fiel=${sr.fiel?.transborda ?? '—'} porte=${sr.porte?.transborda ?? '—'}; barra fiel=${num(sr.fiel?.barra)} porte=${num(sr.porte?.barra)} delta=${sr.delta.barra ?? '—'}; larguraUtil fiel=${num(sr.fiel?.larguraUtil)} porte=${num(sr.porte?.larguraUtil)} delta=${sr.delta.larguraUtil ?? '—'}; paddingRight fiel=${num(sr.fiel?.paddingRight)} porte=${num(sr.porte?.paddingRight)} inline porte=${JSON.stringify(sr.porte?.inlinePaddingRight ?? '')}`);
    }
    linhas.push(`  faixa yCss=${r.y.yImagemCss} no despejo (coordenada do conteúdo, sem a faixa; ±${MARGEM_FAIXA_CSS} px no topo):`);
    imprimirFaixa(r.y.linhaDoDespejo, linhas);
    imprimirLista('sumindo (fiel sem porte)', r.grupos.sumindo, linhas);
    imprimirLista('sobrando (porte sem fiel)', r.grupos.sobrando, linhas);
    imprimirLista(`andou mais de ${LIMIAR_PX} px (CAIXA)`, r.grupos.andouMaisDe2px, linhas);
    imprimirLista('texto diferente', r.grupos.textoDiferente, linhas);
    imprimirLista('attrs diferentes', r.grupos.attrsDiferentes, linhas);
    imprimirLista('estilos diferentes', r.grupos.estilosDiferentes, linhas);
    imprimirLista('erro visível', r.grupos.erroVisivel, linhas);
    imprimirLista('outras falhas', r.grupos.outros, linhas);
    imprimirLista('avisos', r.avisos, linhas);
    linhas.push('');
  }
  return linhas.join('\n');
}

function principal() {
  const {dir, json} = lerArgumentosComparador(process.argv.slice(2));
  /** @type {Record<string, ResultadoTema>} */
  const temas = {};
  for (const tema of TEMAS_FIEL_LINUX) temas[tema] = carregarTema(dir, tema);
  console.log(json ? JSON.stringify({temas}, null, 2) : formatarTexto(temas));
}

const executadoDireto = Boolean(process.argv[1])
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (executadoDireto) {
  try {
    principal();
  } catch (erro) {
    console.error(`comparar-fiel-porte-linux ERRO ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exitCode = 1;
  }
}
