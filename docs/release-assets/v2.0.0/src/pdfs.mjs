/* Os dois PDFs das capturas (lista e regras), inventados para a imagem: nada vem de
   material de curso. São impressos pelo Chromium, com o KaTeX do próprio app. */
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';

const regras = (sen, tan) => ["(x^n)' = n\\,x^{n-1}", "(e^x)' = e^x", "(\\ln x)' = \\frac{1}{x}", `(${sen} x)' = \\cos x`, `(\\cos x)' = -${sen} x`, `(${tan} x)' = \\sec^2 x`];
const juntas = ["(f + g)' = f' + g'", "(f g)' = f' g + f g'", "\\left(\\frac{f}{g}\\right)' = \\frac{f' g - f g'}{g^2}", "\\big(f(g(x))\\big)' = f'(g(x))\\,g'(x)"];
const T = {
  pt: {
    lista: ['Lista 3: derivadas', [
      'Derive $f(x) = x^3 - 3x^2 + 4$.', 'Derive $g(x) = e^x \\cos x$ com a regra do produto.', 'Ache a reta tangente a $y = x^3$ no ponto $(2, 8)$.',
      'A posição de uma partícula é $s(t) = t^3 - 6t^2 + 9t$, em metros e segundos. Em que instantes a velocidade é zero?',
      'Derive $h(x) = (2x + 1)^5$ com a regra da cadeia.', 'Derive $y = \\ln(x^2 + 1)$.', 'Ache os pontos críticos de $p(x) = x^4 - 4x^2$.',
      'Derive $q(x) = \\dfrac{x^2 + 1}{x - 1}$ com a regra do quociente.', 'Mostre que a derivada de $\\operatorname{tg} x$ é $\\sec^2 x$.']],
    regras: ['Regras de derivação', 'As que aparecem sempre', regras('\\operatorname{sen}', '\\operatorname{tg}'), 'Para juntar funções'],
  },
  en: {
    lista: ['Problem set 3: derivatives', [
      'Differentiate $f(x) = x^3 - 3x^2 + 4$.', 'Differentiate $g(x) = e^x \\cos x$ with the product rule.', 'Find the tangent line to $y = x^3$ at $(2, 8)$.',
      'The position of a particle is $s(t) = t^3 - 6t^2 + 9t$, in meters and seconds. When is its velocity zero?',
      'Differentiate $h(x) = (2x + 1)^5$ with the chain rule.', 'Differentiate $y = \\ln(x^2 + 1)$.', 'Find the critical points of $p(x) = x^4 - 4x^2$.',
      'Differentiate $q(x) = \\dfrac{x^2 + 1}{x - 1}$ with the quotient rule.', 'Show that the derivative of $\\tan x$ is $\\sec^2 x$.']],
    regras: ['Differentiation rules', 'The ones you always need', regras('\\sin', '\\tan'), 'Combining functions'],
  },
};
const CSS = 'body{font:19pt/1.5 "STIX Two Text",serif;margin:0;color:#161616}h1{font-size:28pt;line-height:1.2;margin:0 0 22pt}h2{font-size:20pt;margin:28pt 0 12pt}li{margin:0 0 17pt;padding-left:5pt}ol{padding-left:26pt;margin:0}p{margin:0 0 12pt}.katex{font-size:1.06em}';

/**
 * Imprime a lista e a folha de regras.
 * @param {import('playwright').Browser} b
 * @param {'pt'|'en'} lang
 * @param {string} raiz a raiz do repositório
 * @param {string} app a pasta do app, com node_modules
 * @returns {Promise<{lista: Buffer, regras: Buffer}>}
 */
export async function pdfs(b, lang, raiz, app) {
  const {renderToString} = createRequire(path.join(app, 'package.json'))('katex');
  const pasta = path.join(app, 'node_modules', 'katex', 'dist');
  const dados = (arq) => `data:font/woff2;base64,${fs.readFileSync(arq).toString('base64')}`;
  const katexCss = fs.readFileSync(path.join(pasta, 'katex.min.css'), 'utf8').replace(/url\((fonts\/[^)]+\.woff2)\)/g, (_, f) => `url(${dados(path.join(pasta, f))})`);
  const tex = (s) => s.replace(/\$([^$]+)\$/g, (_, x) => renderToString(x, {output: 'html'}));
  const stix = dados(path.join(raiz, 'site', 'src', 'assets', 'fonts', 'STIXTwoText.woff2'));
  const p = await b.newPage();
  const imprime = async (corpo) => {
    await p.setContent(`<style>@font-face{font-family:"STIX Two Text";src:url(${stix});font-weight:400 700}${katexCss}${CSS}</style>${tex(corpo)}`);
    await p.evaluate(() => document.fonts.ready);
    return p.pdf({format: 'A4', margin: {top: '18mm', bottom: '16mm', left: '16mm', right: '14mm'}});
  };
  const {lista, regras: r} = T[lang];
  const linhas = (xs) => xs.map((x) => `<p>$${x}$</p>`).join('');
  const out = {
    lista: await imprime(`<h1>${lista[0]}</h1><ol>${lista[1].map((q) => `<li>${q}</li>`).join('')}</ol>`),
    regras: await imprime(`<h1>${r[0]}</h1><h2>${r[1]}</h2>${linhas(r[2])}<h2>${r[3]}</h2>${linhas(juntas)}`),
  };
  await p.close();
  return out;
}
