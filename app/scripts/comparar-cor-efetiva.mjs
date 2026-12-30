// @ts-check
/* Prova do resíduo `oklab` das capturas estruturais: converte os dois lados
   de uma falha ESTILO de cor para sRGB 8 bits com alfa pela especificação
   CSS Color 4 (matrizes de OKLab→sRGB linear e a curva sRGB), sem dependência
   nova, e classifica o par:
     (a) serializacao — mesma cor efetiva: cada canal 8 bits difere ≤ 1 e o
         alfa difere ≤ 1/255;
     (b) correcao — cor efetiva diferente (fora dessa tolerância).
   Formatos aceitos: oklab(), oklch(), color-mix(in oklab|oklch|srgb|
   srgb-linear, …), rgb()/rgba(), #hex e `transparent`. Valor fora disso
   lança erro com o recebido e o formato esperado — nunca vira "igual".
   Uso:
     node scripts/comparar-cor-efetiva.mjs                 varre capturas-*
     node scripts/comparar-cor-efetiva.mjs --json          idem, JSON
     node scripts/comparar-cor-efetiva.mjs --conta F P     mostra a conta */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const RAIZ_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const TOKEN_COR = /oklab|oklch|color-mix/i;
const FORMATO_ESPERADO = 'oklab(L a b / alfa), oklch(L C H / alfa), color-mix(in oklab|oklch|srgb|srgb-linear, …), rgb()/rgba(), #hex ou transparent';

/** @typedef {{linear: [number, number, number], alfa: number}} CorLinear */
/** @typedef {{r: number, g: number, b: number, alfa: number, alfa8: number}} CorOitoBits */
/** @typedef {{L: number, a: number, b: number}} ComponentesOklab */

/** @param {string} valor @param {string} esperado @returns {never} */
function recusarValor(valor, esperado) {
  throw new Error(`comparar-cor-efetiva: valor de cor não suportado: ${JSON.stringify(valor)}; esperado ${esperado}`);
}

/* Número CSS estrito: sinal, dígitos/frac, expoente e unidade opcionais
   colados ao número. `Number.parseFloat` aceitaria `0.16 lixo` e
   `0.64071x` só pela parte inicial; esses valores precisam lançar. */
const NUMERO_ESTRITO = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
const ANGULO_ESTRITO = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(deg|rad|grad|turn)?$/i;

/** Componente numérico (aceita `%` como fração e `none` como 0). @param {string} texto @returns {number} */
function numero(texto) {
  const limpo = texto.trim();
  if (limpo === 'none') return 0;
  const porcentagem = limpo.endsWith('%');
  const corpo = porcentagem ? limpo.slice(0, -1) : limpo;
  if (!NUMERO_ESTRITO.test(corpo)) recusarValor(texto, 'número finito (com % opcional)');
  const valor = Number(corpo);
  if (!Number.isFinite(valor)) recusarValor(texto, 'número finito');
  return porcentagem ? valor / 100 : valor;
}

/** Ângulo em radianos (deg padrão; aceita rad, grad, turn, none). @param {string} texto @returns {number} */
function anguloEmRadianos(texto) {
  const limpo = texto.trim();
  if (limpo === 'none') return 0;
  const achado = ANGULO_ESTRITO.exec(limpo);
  if (!achado) recusarValor(texto, 'ângulo finito com unidade deg, rad, grad ou turn (ou none)');
  const valor = Number(achado[1]);
  if (!Number.isFinite(valor)) recusarValor(texto, 'ângulo finito');
  if (achado[2] === 'rad') return valor;
  if (achado[2] === 'grad') return (valor * Math.PI) / 200;
  if (achado[2] === 'turn') return valor * 2 * Math.PI;
  return (valor * Math.PI) / 180;
}

/** Separa os argumentos internos de uma função CSS no nível 0 de parênteses. @param {string} interno @param {string} separador @returns {string[]} */
function fatiarTopo(interno, separador) {
  const partes = [];
  let nivel = 0;
  let inicio = 0;
  for (let i = 0; i < interno.length; i += 1) {
    if (interno[i] === '(') nivel += 1;
    if (interno[i] === ')') nivel -= 1;
    if (nivel === 0 && interno[i] === separador) {
      partes.push(interno.slice(inicio, i));
      inicio = i + 1;
    }
  }
  partes.push(interno.slice(inicio));
  return partes.map((parte) => parte.trim()).filter(Boolean);
}

/** Divide `L a b / alfa` em componentes e alfa. @param {string} interno @returns {{componentes: string[], alfa: number}} */
function separarAlfa(interno) {
  const [cor, ...restoAlfa] = interno.split('/');
  if (restoAlfa.length > 1) recusarValor(interno, 'no máximo uma barra /alfa');
  const componentes = cor.trim().split(/\s+/).filter(Boolean);
  const alfa = restoAlfa.length ? numero(restoAlfa[0]) : 1;
  return {componentes, alfa: Math.min(1, Math.max(0, alfa))};
}

/* Matrizes da especificação CSS Color 4 (amostra oficial OKLab). */
/** @param {number} L @param {number} a @param {number} b @returns {{l: number, m: number, s: number, l_: number, m_: number, s_: number}} */
function lmsDeOklab(L, a, b) {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  return {l: l_ ** 3, m: m_ ** 3, s: s_ ** 3, l_, m_, s_};
}

/** @param {number} L @param {number} a @param {number} b @returns {[number, number, number]} */
function linearDeOklab(L, a, b) {
  const {l, m, s} = lmsDeOklab(L, a, b);
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** @param {[number, number, number]} linear @returns {ComponentesOklab} */
function oklabDeLinear(linear) {
  const [r, g, b] = linear;
  const l_ = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m_ = Math.cbrt(0.2119034982 * r + 0.6806115378 * g + 0.1075826693 * b);
  const s_ = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return {
    L: 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
    a: 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
    b: 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_,
  };
}

/** @param {number} linear @returns {number} */
function gammaSrgb(linear) {
  const limitado = Math.min(1, Math.max(0, linear));
  if (limitado <= 0.0031308) return 12.92 * limitado;
  return 1.055 * limitado ** (1 / 2.4) - 0.055;
}

/** @param {number} codificado @returns {number} */
function linearDeGammaSrgb(codificado) {
  const limitado = Math.min(1, Math.max(0, codificado));
  if (limitado <= 0.04045) return limitado / 12.92;
  return ((limitado + 0.055) / 1.055) ** 2.4;
}

/** @param {string} interno @returns {CorLinear} */
function corLinearDeOklab(interno) {
  const {componentes, alfa} = separarAlfa(interno);
  if (componentes.length !== 3) recusarValor(`oklab(${interno})`, 'oklab(L a b / alfa) com 3 componentes');
  return {linear: linearDeOklab(numero(componentes[0]), numero(componentes[1]), numero(componentes[2])), alfa};
}

/** @param {string} interno @returns {CorLinear} */
function corLinearDeOklch(interno) {
  const {componentes, alfa} = separarAlfa(interno);
  if (componentes.length !== 3) recusarValor(`oklch(${interno})`, 'oklch(L C H / alfa) com 3 componentes');
  const L = numero(componentes[0]);
  const C = Math.max(0, numero(componentes[1]));
  const H = anguloEmRadianos(componentes[2]);
  return {linear: linearDeOklab(L, C * Math.cos(H), C * Math.sin(H)), alfa};
}

/** Canal rgb() em fração 0–1: número 0–255 ou porcentagem. @param {string} texto @returns {number} */
function canalRgb(texto) {
  const limpo = texto.trim();
  return limpo.endsWith('%') ? numero(limpo) : numero(limpo) / 255;
}

/** Alfa numérico: fração 0–1 ou porcentagem. @param {string} texto @returns {number} */
function alfaNumerico(texto) {
  return Math.min(1, Math.max(0, numero(texto)));
}

/** @param {string} interno @returns {CorLinear} */
function corLinearDeRgb(interno) {
  if (interno.includes(',')) {
    const brutos = interno.split(',').map((v) => v.trim()).filter(Boolean);
    if (brutos.length !== 3 && brutos.length !== 4) recusarValor(`rgb(${interno})`, 'rgb(r, g, b) ou rgba(r, g, b, alfa) com 3 ou 4 argumentos');
    const alfa = brutos.length === 4 ? alfaNumerico(brutos[3]) : 1;
    return {linear: brutos.slice(0, 3).map(canalRgb).map(linearDeGammaSrgb), alfa};
  }
  const {componentes, alfa} = separarAlfa(interno);
  if (componentes.length !== 3) recusarValor(`rgb(${interno})`, 'rgb(r g b / alfa) com 3 canais');
  return {linear: componentes.map(canalRgb).map(linearDeGammaSrgb), alfa};
}

/** @param {string} valor @returns {CorLinear} */
function corLinearDeHex(valor) {
  const hex = valor.slice(1);
  if (!/^[0-9a-f]{3,8}$/i.test(hex) || ![3, 4, 6, 8].includes(hex.length)) recusarValor(valor, '#rgb, #rgba, #rrggbb ou #rrggbbaa');
  const expandido = hex.length <= 4 ? [...hex].map((c) => c + c).join('') : hex;
  const canais = [0, 2, 4].map((i) => linearDeGammaSrgb(Number.parseInt(expandido.slice(i, i + 2), 16) / 255));
  const alfa = expandido.length === 8 ? Number.parseInt(expandido.slice(6, 8), 16) / 255 : 1;
  return {linear: [canais[0], canais[1], canais[2]], alfa};
}

/** Mistura dois pesos e dois valores numéricos por canal. @param {number[]} a @param {number[]} b @param {number} pesoA @param {number} pesoB @returns {number[]} */
function misturarCanais(a, b, pesoA, pesoB) {
  return a.map((valor, i) => valor * pesoA + b[i] * pesoB);
}

/** Cor → OKLab para a interpolação `in oklab`. @param {CorLinear} cor @returns {number[]} */
function oklabEmArray(cor) {
  const {L, a, b} = oklabDeLinear(cor.linear);
  return [L, a, b];
}

/** Cor → OKLCH [L, C, H(graus)] para a interpolação `in oklch`. @param {CorLinear} cor @returns {number[]} */
function oklchEmArray(cor) {
  const {L, a, b} = oklabDeLinear(cor.linear);
  const H = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  return [L, Math.hypot(a, b), H];
}

/* A interpolação CSS pré-multiplica os canais pelo alfa (Color 4 §12.3):
   `color-mix(in srgb, rgb(255, 0, 0), transparent)` é
   `rgba(255, 0, 0, 0.5)`, não `rgba(127, 0, 0, 0.5)`. O tom do oklch não
   é pré-multiplicado; L e C são. */
/** @param {string} espaco @param {CorLinear} cor1 @param {CorLinear} cor2 @param {number} peso1 @param {number} peso2 @returns {CorLinear} */
function misturarNoEspaco(espaco, cor1, cor2, peso1, peso2) {
  const alfa = cor1.alfa * peso1 + cor2.alfa * peso2;
  const pesoAlfa1 = cor1.alfa * peso1;
  const pesoAlfa2 = cor2.alfa * peso2;
  const somaAlfa = pesoAlfa1 + pesoAlfa2;
  const [n1, n2] = somaAlfa > 0 ? [pesoAlfa1 / somaAlfa, pesoAlfa2 / somaAlfa] : [peso1, peso2];
  if (espaco === 'srgb') {
    const g1 = cor1.linear.map(gammaSrgb);
    const g2 = cor2.linear.map(gammaSrgb);
    return {linear: misturarCanais(g1, g2, n1, n2).map(linearDeGammaSrgb), alfa};
  }
  if (espaco === 'srgb-linear') return {linear: misturarCanais(cor1.linear, cor2.linear, n1, n2), alfa};
  if (espaco === 'oklab') {
    const [L, a, b] = misturarCanais(oklabEmArray(cor1), oklabEmArray(cor2), n1, n2);
    return {linear: linearDeOklab(L, a, b), alfa};
  }
  if (espaco === 'oklch') {
    const c1 = oklchEmArray(cor1);
    const c2 = oklchEmArray(cor2);
    const deltaH = ((c2[2] - c1[2] + 540) % 360) - 180;
    const H = ((c1[2] + deltaH * peso2) * Math.PI) / 180;
    const L = c1[0] * n1 + c2[0] * n2;
    const C = Math.max(0, c1[1] * n1 + c2[1] * n2);
    return {linear: linearDeOklab(L, C * Math.cos(H), C * Math.sin(H)), alfa};
  }
  return recusarValor(`in ${espaco}`, 'in oklab, in oklch, in srgb ou in srgb-linear');
}

/** @param {string} interno @returns {CorLinear} */
function corLinearDeColorMix(interno) {
  const partes = fatiarTopo(interno, ',');
  if (partes.length !== 3 || !/^in\s+/.test(partes[0])) recusarValor(`color-mix(${interno})`, 'color-mix(in espaço, cor1 [%], cor2 [%])');
  const espaco = partes[0].replace(/^in\s+/, '');
  const primeira = lerCorComPorcentagem(partes[1]);
  const segunda = lerCorComPorcentagem(partes[2]);
  const pesos = pesosDaMistura(primeira.porcentagem, segunda.porcentagem, interno);
  const soma = pesos[0] + pesos[1];
  const escalaAlfa = soma < 100 ? soma / 100 : 1;
  const mistura = misturarNoEspaco(espaco, corLinear(primeira.cor), corLinear(segunda.cor), pesos[0] / soma, pesos[1] / soma);
  return {linear: mistura.linear, alfa: mistura.alfa * escalaAlfa};
}

/** Regras de porcentagem do color-mix: padrão 50/50, ausente = 100 − outro. @param {number | null} p1 @param {number | null} p2 @param {string} interno @returns {[number, number]} */
function pesosDaMistura(p1, p2, interno) {
  if (p1 === null && p2 === null) return [50, 50];
  if (p1 === null) return [100 - /** @type {number} */ (p2), /** @type {number} */ (p2)];
  if (p2 === null) return [p1, 100 - p1];
  if (!(p1 + p2 > 0)) recusarValor(`color-mix(${interno})`, 'soma das porcentagens maior que zero');
  return [p1, p2];
}

/** Lê `cor [pct%]` de um argumento de color-mix. @param {string} parte @returns {{cor: string, porcentagem: number | null}} */
function lerCorComPorcentagem(parte) {
  const limpa = parte.trim();
  const final = /\s+([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)%$/i.exec(limpa);
  if (!final) return {cor: limpa, porcentagem: null};
  const porcentagem = Number(final[1]);
  if (!Number.isFinite(porcentagem)) recusarValor(parte, 'porcentagem finita');
  return {cor: limpa.slice(0, final.index).trim(), porcentagem};
}

/** Converte um valor CSS de cor para sRGB linear + alfa. @param {string} valor @returns {CorLinear} */
export function corLinear(valor) {
  const limpo = String(valor).trim().toLowerCase();
  if (limpo === 'transparent') return {linear: [0, 0, 0], alfa: 0};
  if (limpo.startsWith('#')) return corLinearDeHex(limpo);
  const funcao = /^([a-z-]+)\((.*)\)$/s.exec(limpo);
  if (!funcao) return recusarValor(valor, FORMATO_ESPERADO);
  const [, nome, interno] = funcao;
  if (nome === 'oklab') return corLinearDeOklab(interno);
  if (nome === 'oklch') return corLinearDeOklch(interno);
  if (nome === 'color-mix') return corLinearDeColorMix(interno);
  if (nome === 'rgb' || nome === 'rgba') return corLinearDeRgb(interno);
  return recusarValor(valor, FORMATO_ESPERADO);
}

/** @param {number} linear @returns {number} */
function canalOitoBits(linear) {
  return Math.round(gammaSrgb(linear) * 255);
}

/** Converte um valor CSS de cor para sRGB 8 bits + alfa. @param {string} valor @returns {CorOitoBits} */
export function converterCorEfetiva(valor) {
  const {linear, alfa} = corLinear(valor);
  return {r: canalOitoBits(linear[0]), g: canalOitoBits(linear[1]), b: canalOitoBits(linear[2]), alfa, alfa8: alfa * 255};
}

/** Compara dois valores de cor pela cor efetiva. @param {string} valorFiel @param {string} valorPorte @returns {{classe: 'serializacao' | 'correcao', fiel: CorOitoBits, porte: CorOitoBits, deltas: {r: number, g: number, b: number, alfa8: number}}} */
export function compararCorEfetiva(valorFiel, valorPorte) {
  const fiel = converterCorEfetiva(valorFiel);
  const porte = converterCorEfetiva(valorPorte);
  const deltas = {r: Math.abs(fiel.r - porte.r), g: Math.abs(fiel.g - porte.g), b: Math.abs(fiel.b - porte.b), alfa8: Math.abs(fiel.alfa8 - porte.alfa8)};
  const mesmaCor = deltas.r <= 1 && deltas.g <= 1 && deltas.b <= 1 && deltas.alfa8 <= 1;
  return {classe: mesmaCor ? 'serializacao' : 'correcao', fiel, porte, deltas};
}

/** Componentes OKLab de entrada de um literal oklab()/oklch() (null nos demais formatos). @param {string} valor @returns {[number, number, number] | null} */
function componentesOklabDeValor(valor) {
  const funcao = /^([a-z-]+)\((.*)\)$/s.exec(String(valor).trim().toLowerCase());
  if (!funcao) return null;
  const [, nome, interno] = funcao;
  if (nome !== 'oklab' && nome !== 'oklch') return null;
  const {componentes} = separarAlfa(interno);
  if (componentes.length !== 3) return null;
  if (nome === 'oklab') return [numero(componentes[0]), numero(componentes[1]), numero(componentes[2])];
  const C = Math.max(0, numero(componentes[1]));
  const H = anguloEmRadianos(componentes[2]);
  return [numero(componentes[0]), C * Math.cos(H), C * Math.sin(H)];
}

/** Passo a passo da conversão para explicar a conta. @param {string} valor @returns {{entrada: [number, number, number] | null, lms: {l: number, m: number, s: number, l_: number, m_: number, s_: number} | null, oklab: ComponentesOklab, linear: [number, number, number], alfa: number, oitoBits: CorOitoBits}} */
export function detalharConversaoCor(valor) {
  const {linear, alfa} = corLinear(valor);
  const entrada = componentesOklabDeValor(valor);
  const lms = entrada ? lmsDeOklab(entrada[0], entrada[1], entrada[2]) : null;
  return {entrada, lms, oklab: oklabDeLinear(linear), linear, alfa, oitoBits: converterCorEfetiva(valor)};
}

/** Extrai seletor, propriedade, fiel e porte de uma linha ESTILO de falha. @param {string} linha @returns {{seletor: string, propriedade: string, fiel: string, porte: string} | null} */
export function analisarFalhaEstilo(linha) {
  const corte = linha.lastIndexOf('ESTILO ');
  if (corte < 0) return null;
  const corpo = linha.slice(corte + 'ESTILO '.length).trim();
  const achado = /^(.+)\s+([a-z-]+|::[a-z-]+):\s*fiel=(.+?)\s+porte=(.+)$/.exec(corpo);
  if (!achado) return null;
  const porte = achado[4].replace(/["']+$/, '').trim();
  return {seletor: achado[1].trim(), propriedade: achado[2], fiel: achado[3].trim(), porte};
}

/** Junta as strings de um JSON que podem conter linhas de falha. @param {unknown} valor @param {string[]} saida @returns {string[]} */
function stringsDeJson(valor, saida) {
  if (typeof valor === 'string') { saida.push(valor); return saida; }
  if (Array.isArray(valor)) { for (const item of valor) stringsDeJson(item, saida); return saida; }
  if (valor && typeof valor === 'object') { for (const item of Object.values(valor)) stringsDeJson(item, saida); }
  return saida;
}

/** Pede as linhas de um arquivo de captura que podem conter falhas ESTILO. @param {string} arquivo @param {string} texto @returns {string[]} */
function linhasCandidatas(arquivo, texto) {
  if (!texto.includes('ESTILO') || !TOKEN_COR.test(texto)) return [];
  if (!arquivo.endsWith('.json')) return texto.split(/\r?\n/);
  try {
    return stringsDeJson(JSON.parse(texto), []);
  } catch {
    return texto.split(/\r?\n/);
  }
}

/** @typedef {{arquivo: string, seletor: string, propriedade: string, fiel: string, porte: string, classe: 'serializacao' | 'correcao' | 'inconclusivo', deltas: {r: number, g: number, b: number, alfa8: number} | null, erro: string | null}} OcorrenciaCor */

/** Varre `capturas-*` da raiz do Tauri e classifica toda falha ESTILO com cor especial. @param {string} [raizTauri] @returns {{ocorrencias: OcorrenciaCor[], truncadas: {arquivo: string, trecho: string}[]}} */
export function coletarFalhasEstiloCor(raizTauri = RAIZ_TAURI) {
  const ocorrencias = [];
  const truncadas = [];
  for (const pasta of fs.readdirSync(raizTauri).filter((nome) => nome.startsWith('capturas-')).sort()) {
    for (const arquivo of listarArquivosTexto(path.join(raizTauri, pasta), []).sort()) {
      processarArquivo(raizTauri, arquivo, ocorrencias, truncadas);
    }
  }
  return {ocorrencias, truncadas};
}

/** @param {string} pasta @param {string[]} arquivos @returns {string[]} */
function listarArquivosTexto(pasta, arquivos) {
  for (const entrada of fs.readdirSync(pasta, {withFileTypes: true})) {
    const abs = path.join(pasta, entrada.name);
    if (entrada.isDirectory()) listarArquivosTexto(abs, arquivos);
    else if (entrada.isFile() && /\.(txt|json)$/.test(entrada.name)) arquivos.push(abs);
  }
  return arquivos;
}

/** @param {string} raizTauri @param {string} arquivo @param {OcorrenciaCor[]} ocorrencias @param {{arquivo: string, trecho: string}[]} truncadas */
function processarArquivo(raizTauri, arquivo, ocorrencias, truncadas) {
  const texto = fs.readFileSync(arquivo, 'utf8');
  for (const linha of linhasCandidatas(arquivo, texto)) processarLinha(raizTauri, arquivo, linha, ocorrencias, truncadas);
}

/** @param {string} raizTauri @param {string} arquivo @param {string} linha @param {OcorrenciaCor[]} ocorrencias @param {{arquivo: string, trecho: string}[]} truncadas */
function processarLinha(raizTauri, arquivo, linha, ocorrencias, truncadas) {
  if (!linha.includes('ESTILO') || !TOKEN_COR.test(linha) || !linha.includes('fiel=')) return;
  const relativo = path.relative(raizTauri, arquivo).split(path.sep).join('/');
  const falha = analisarFalhaEstilo(linha);
  if (!falha) { truncadas.push({arquivo: relativo, trecho: linha.trim().slice(0, 200)}); return; }
  ocorrencias.push(classificarFalha(relativo, falha));
}

/** @param {string} arquivo @param {{seletor: string, propriedade: string, fiel: string, porte: string}} falha @returns {OcorrenciaCor} */
function classificarFalha(arquivo, falha) {
  try {
    const comparacao = compararCorEfetiva(falha.fiel, falha.porte);
    return {arquivo, ...falha, classe: comparacao.classe, deltas: comparacao.deltas, erro: null};
  } catch (erro) {
    return {arquivo, ...falha, classe: 'inconclusivo', deltas: null, erro: erro instanceof Error ? erro.message : String(erro)};
  }
}

/** @param {string} valor @returns {string} */
function formatarConta(valor) {
  const passos = detalharConversaoCor(valor);
  const [r, g, b] = passos.linear.map((canal) => canal.toFixed(6));
  const {L, a, b: bb} = passos.oklab;
  const oito = passos.oitoBits;
  const trilhaOklab = passos.entrada
    ? `  entrada OKLab: L=${passos.entrada[0]} a=${passos.entrada[1]} b=${passos.entrada[2]}`
      + `\n  LMS (Color 4): l'=${passos.lms?.l_.toFixed(6)} m'=${passos.lms?.m_.toFixed(6)} s'=${passos.lms?.s_.toFixed(6)} → cubos l=${passos.lms?.l.toFixed(6)} m=${passos.lms?.m.toFixed(6)} s=${passos.lms?.s.toFixed(6)}`
    : `  entrada sem trilha OKLab (cor já em sRGB); OKLab de conferência: L=${L.toFixed(6)} a=${a.toFixed(6)} b=${bb.toFixed(6)}`;
  return [
    `valor: ${valor}`,
    trilhaOklab,
    `  sRGB linear: r=${r} g=${g} b=${b} alfa=${passos.alfa.toFixed(4)}`,
    `  sRGB 8 bits: rgb(${oito.r}, ${oito.g}, ${oito.b}) alfa=${oito.alfa8.toFixed(2)}/255`,
  ].join('\n');
}

/** @param {string} valorFiel @param {string} valorPorte @returns {string} */
function textoDaConta(valorFiel, valorPorte) {
  const comparacao = compararCorEfetiva(valorFiel, valorPorte);
  return [
    formatarConta(valorFiel),
    formatarConta(valorPorte),
    `  diferença: r=${comparacao.deltas.r} g=${comparacao.deltas.g} b=${comparacao.deltas.b} alfa=${comparacao.deltas.alfa8.toFixed(2)}/255`,
    `  classe: ${comparacao.classe}`,
  ].join('\n');
}

/** @param {{ocorrencias: OcorrenciaCor[], truncadas: {arquivo: string, trecho: string}[]}} inventario @returns {string} */
function textoDoInventario(inventario) {
  const linhas = inventario.ocorrencias.map((o) => [o.arquivo, o.seletor, o.propriedade, o.fiel, o.porte, o.classe].join(' | '));
  const contagem = contarClasses(inventario.ocorrencias);
  return [
    ...linhas,
    `total=${inventario.ocorrencias.length} serializacao=${contagem.serializacao} correcao=${contagem.correcao} inconclusivo=${contagem.inconclusivo} truncadas=${inventario.truncadas.length}`,
  ].join('\n');
}

/** @param {OcorrenciaCor[]} ocorrencias @returns {{serializacao: number, correcao: number, inconclusivo: number}} */
function contarClasses(ocorrencias) {
  const contagem = {serializacao: 0, correcao: 0, inconclusivo: 0};
  for (const o of ocorrencias) contagem[o.classe] += 1;
  return contagem;
}

/** @param {string[]} args */
function rodarCli(args) {
  if (args[0] === '--conta' && args.length === 3) { console.log(textoDaConta(args[1], args[2])); return; }
  if (args.length && args[0] !== '--json') {
    console.error('comparar-cor-efetiva: argumentos esperados: nenhum, --json, ou --conta "<fiel>" "<porte>"');
    process.exitCode = 2;
    return;
  }
  const inventario = coletarFalhasEstiloCor();
  console.log(args[0] === '--json' ? JSON.stringify(inventario, null, 2) : textoDoInventario(inventario));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) rodarCli(process.argv.slice(2));
