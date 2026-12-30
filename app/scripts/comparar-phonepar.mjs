// @ts-check
/* Phone par estrutural — comparador: normaliza os 12 despejos (fiel×porte
   × {popover,pagina,seen,received,error,expired} × {claro,escuro}), recorta o
   escopo (#phone-pop nos cinco estados do popover; página inteira na
   página do telefone), apaga o conteúdo do QR (os módulos codificam a URL
   efêmera de cada boot — porta/token aleatórios por desenho; a caixa do QR
   entra no par) e a própria URL do endereço, compara com tolerância de
   1 px e grava relatórios *-estrutural.txt + resumo.json (viewports,
   linhas, falhas e CAIXA por estado×tema). Sai 1 com qualquer falha —
   residual vira DECISÃO no RESULTADO, nunca máscara aqui.
   Uso: node scripts/comparar-phonepar.mjs [popover,pagina,seen,received,error,expired] */
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {compararEstruturas, normalizarColecao} from './estrutural.mjs';
import {ESTADOS_PHONEPAR, resolverEstadosPhonepar} from './par-telas/phone-apoio.mjs';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SAIDA = path.join(RAIZ, 'capturas-phone-par-estrutural');
export const TEMAS_PHONEPAR = Object.freeze(['claro', 'escuro']);
export {ESTADOS_PHONEPAR};
const JANELA_CSS = {largura: 1191, altura: 763};

/** @param {string} valor @returns {string} URL do QR vira <URL-QR> (porta/token efêmeros por boot). */
export function apagarUrlQr(valor) {
  return valor.replace(/http:\/\/[^\s"']+/g, '<URL-QR>');
}

/** @param {Array<Record<string, unknown>>} linhas @returns {Array<Record<string, unknown>>} */
export function apagarUrlELimparQr(linhas) {
  return linhas.map((l) => {
    const attrs = /** @type {Record<string, string>} */ (l.attrs || {});
    for (const nome of Object.keys(attrs)) attrs[nome] = apagarUrlQr(String(attrs[nome]));
    l.texto = apagarUrlQr(String(l.texto || ''));
    l.attrs = attrs;
    return l;
  });
}

/**
 * Caminho da subárvore pelo id despejado (a sonda captura `id`).
 * @param {Array<Record<string, unknown>>} linhas @param {string} id @returns {string}
 */
export function caminhoPorId(linhas, id) {
  const achada = linhas.find((l) => /** @type {Record<string, string>} */ (l.attrs || {}).id === id);
  if (!achada) throw new Error(`id ${JSON.stringify(id)} ausente no despejo (recebido: sem o elemento; esperado: elemento com id=${id})`);
  return String(achada.caminho);
}

/**
 * Recorta o escopo do popover pela subárvore do #phone-pop e tira os
 * descendentes do <svg> do QR (módulos da URL efêmera); o contêiner do
 * popover e o svg ficam (caixa no par).
 * @param {Array<Record<string, unknown>>} linhas @param {string} estado @returns {Array<Record<string, unknown>>}
 */
export function recortar(linhas, estado) {
  if (estado === 'pagina') return linhas;
  const caminhoPop = caminhoPorId(linhas, 'phone-pop');
  const prefixoPop = `${caminhoPop}>`;
  const svg = linhas.find((l) => String(l.caminho).startsWith(prefixoPop) && l.tag === 'svg');
  const prefixoSvg = svg ? `${String(svg.caminho)}>` : null;
  return linhas.filter((l) => {
    const c = String(l.caminho);
    if (c !== caminhoPop && !c.startsWith(prefixoPop)) return false;
    /* Descendentes do svg do QR codificam a URL efêmera de cada boot. */
    return !prefixoSvg || !c.startsWith(prefixoSvg);
  });
}

/** Normaliza, recorta o escopo do estado e apaga URL/QR efêmeros. @param {object|Array<object>} despejo @param {string} estado */
export function prepararEscopoPhonepar(despejo, estado) {
  return apagarUrlELimparQr(recortar(normalizarColecao(despejo, []), estado));
}

/** Compara um par fiel×porte do estado no escopo (tolerância CAIXA 1 px). @param {object|Array<object>} despejoFiel @param {object|Array<object>} despejoPorte @param {string} estado */
export function compararParPhonepar(despejoFiel, despejoPorte, estado) {
  return compararEstruturas(prepararEscopoPhonepar(despejoFiel, estado), prepararEscopoPhonepar(despejoPorte, estado));
}

/** @param {string} lado @param {string} tema @param {string} estado @returns {{locale: string, linhas: Array<Record<string, unknown>>}} */
function lerDespejo(lado, tema, estado) {
  const caminho = path.join(SAIDA, `${lado}-${tema}-${estado}.json`);
  if (!existsSync(caminho)) throw new Error(`despejo ausente: ${caminho} esperado; recebido: sem o arquivo (rode o harness do lado)`);
  return JSON.parse(readFileSync(caminho, 'utf8'));
}

/** @param {string} caminho @returns {{largura: number|null, altura: number|null}} */
function dimensoesPng(caminho) {
  if (!existsSync(caminho)) return {largura: null, altura: null};
  const buf = readFileSync(caminho);
  if (buf.length < 24 || buf.toString('ascii', 1, 4) !== 'PNG') return {largura: null, altura: null};
  return {largura: buf.readUInt32BE(16), altura: buf.readUInt32BE(20)};
}

async function principal() {
  const estados = resolverEstadosPhonepar(process.argv[2]);
  const resumo = {viewportCss: JANELA_CSS, pares: []};
  let totalFalhas = 0;
  for (const tema of TEMAS_PHONEPAR) {
    for (const estado of estados) {
      const fiel = lerDespejo('fiel', tema, estado);
      const porte = lerDespejo('porte', tema, estado);
      const fielNorm = prepararEscopoPhonepar(fiel, estado);
      const porteNorm = prepararEscopoPhonepar(porte, estado);
      const resultado = compararEstruturas(fielNorm, porteNorm);
      const caixas = resultado.falhas.filter((f) => f.startsWith('CAIXA ')).length;
      totalFalhas += resultado.falhas.length;
      const relatorio = path.join(SAIDA, `${tema}-${estado}-estrutural.txt`);
      writeFileSync(relatorio, [
        `par: ${estado} × ${tema} (viewport CSS ${JANELA_CSS.largura}×${JANELA_CSS.altura}; tolerância CAIXA 1 px)`,
        `fiel: locale ${fiel.locale}, ${fiel.linhas.length} linhas (escopo ${fielNorm.length})`,
        `porte: locale ${porte.locale}, ${porte.linhas.length} linhas (escopo ${porteNorm.length})`,
        `falhas: ${resultado.falhas.length} (CAIXA>1px: ${caixas})`,
        ...resultado.falhas,
        `avisos de métrica: ${resultado.avisos.length}`,
        ...resultado.avisos,
        '',
      ].join('\n'));
      console.log(`${estado}×${tema}: linhas fiel=${fielNorm.length} porte=${porteNorm.length} falhas=${resultado.falhas.length} CAIXA=${caixas} -> ${relatorio}`);
      resumo.pares.push({
        estado, tema,
        viewportCss: JANELA_CSS,
        pngFiel: dimensoesPng(path.join(SAIDA, `fiel-${tema}-${estado}.png`)),
        pngPorte: dimensoesPng(path.join(SAIDA, `porte-${tema}-${estado}.png`)),
        localeFiel: fiel.locale, localePorte: porte.locale,
        linhasFiel: fiel.linhas.length, linhasPorte: porte.linhas.length,
        linhasEscopoFiel: fielNorm.length, linhasEscopoPorte: porteNorm.length,
        falhas: resultado.falhas.length, caixaMaior1px: caixas,
        avisos: resultado.avisos.length,
        relatorio: `${tema}-${estado}-estrutural.txt`,
      });
    }
  }
  resumo.totais = {
    pares: resumo.pares.length,
    falhas: totalFalhas,
    caixaMaior1px: resumo.pares.reduce((soma, par) => soma + par.caixaMaior1px, 0),
  };
  writeFileSync(path.join(SAIDA, 'resumo.json'), `${JSON.stringify(resumo, null, 2)}\n`);
  console.log(`resumo: falhas=${totalFalhas} CAIXA>1px=${resumo.totais.caixaMaior1px} -> capturas-phone-par-estrutural/resumo.json`);
  if (totalFalhas) process.exitCode = 1;
}

const ehPrincipal = !!process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (ehPrincipal) {
  principal().catch((erro) => {
    console.error(`ERRO comparar-phonepar: ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exitCode = 1;
  });
}
