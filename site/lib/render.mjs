// Preenche o template da página com os textos de um idioma. Chave que falta é
// erro de build, não um "{{...}}" esquecido no site publicado.

/**
 * Troca cada `{{chave}}` do template pelo valor de `strings`.
 *
 * @param {string} template
 * @param {Record<string, string>} strings
 * @returns {string}
 * @example
 * fill('<h1>{{title}}</h1>', {title: 'Summa'}) // → '<h1>Summa</h1>'
 */
export function fill(template, strings) {
  const missing = new Set();
  const out = template.replace(/\{\{([\w.-]+)\}\}/g, (_, key) => {
    if (typeof strings[key] === 'string') return strings[key];
    missing.add(key);
    return '';
  });
  if (missing.size) throw new Error(`chaves sem texto: ${[...missing].join(', ')} (esperava uma string para cada {{chave}} do template)`);
  return out;
}

/**
 * Preenche as chaves que um texto traz dentro dele, como o nome do instalador no passo 1.
 *
 * @param {Record<string, string>} strings
 * @param {Record<string, string>} values
 * @returns {Record<string, string>}
 * @example
 * fillStrings({'install.mac1': 'Baixe o {{dl.mac.file}}.'}, {'dl.mac.file': 'Summa.dmg'}) // → {'install.mac1': 'Baixe o Summa.dmg.'}
 */
export const fillStrings = (strings, values) => Object.fromEntries(Object.entries(strings).map(([key, text]) => [key, fill(text, values)]));

/**
 * Os textos `js.*`, que o script da página usa, como JSON embutido.
 *
 * @param {Record<string, string>} strings
 * @returns {{'js.json': string}}
 * @example
 * scriptStrings({'js.reveal': 'Revelar', 'nav.faq': 'Perguntas'}) // → {'js.json': '{"reveal":"Revelar"}'}
 */
export const scriptStrings = (strings) => ({'js.json': escapeJson(Object.fromEntries(Object.entries(strings).filter(([key]) => key.startsWith('js.')).map(([key, text]) => [key.slice(3), text])))});

/**
 * Os textos que dependem dos instaladores: link, nome e tamanho de cada um, ou o texto
 * de "sem instalador ainda" do idioma, e a versão mostrada no topo.
 *
 * @param {ReturnType<typeof import('./downloads.mjs').pickDownloads>} downloads
 * @param {Record<string, string>} strings os textos do idioma (usa `dl.missing.*` e `html.lang`)
 * @param {string} releasesPage
 * @returns {Record<string, string>}
 * @example
 * downloadStrings({latest: 'v1.4.0', mac: null, win: null, linux: null}, {'dl.missing.mac': 'o instalador'}, 'https://x')
 * // → {'dl.mac.href': 'https://x', 'dl.mac.file': 'o instalador', …}
 */
export function downloadStrings(downloads, strings, releasesPage) {
  const out = {'dl.json': escapeJson(downloads)};
  for (const os of ['mac', 'win', 'linux']) {
    const item = downloads[os];
    out[`dl.${os}.href`] = item ? escapeAttr(item.url) : releasesPage;
    out[`dl.${os}.file`] = item ? `<b>${escapeText(item.file)}</b>` : strings[`dl.missing.${os}`] || '';
    // Vem do próprio arquivo da Release, para nunca ficar velho; sem ele, o texto fica sem tamanho.
    const tamanho = item?.size ? megabytes(item.size, strings['html.lang']) : '';
    out[`dl.${os}.size`] = tamanho && ` (${tamanho})`;
    out[`dl.${os}.sizeToo`] = tamanho && `, ${tamanho}`;
  }
  return out;
}

/**
 * O tamanho em MB (um milhão de bytes), com uma casa só abaixo de 20.
 * @param {number} bytes @param {string} [idioma] @returns {string}
 * @example megabytes(10_480_000, 'pt-BR') // → '10,5\u00a0MB'
 */
export const megabytes = (bytes, idioma = 'en') => `${new Intl.NumberFormat(idioma, {maximumFractionDigits: bytes < 2e7 ? 1 : 0}).format(bytes / 1e6)}\u00a0MB`;

/**
 * A ficha do app para os buscadores (schema.org), com os mesmos textos da página.
 *
 * @param {Record<string, string>} strings usa `meta.description` e `html.lang`
 * @param {{url: string, image: string, releasesPage: string, version: string}} dados `version` vazia enquanto não há release
 * @returns {{'ld.json': string}}
 * @example fichaDoApp(strings, {url: 'https://x/', image: 'https://x/i.png', releasesPage: 'https://x/releases', version: 'v2.0.0'})
 */
export const fichaDoApp = (strings, {url, image, releasesPage, version}) => ({'ld.json': escapeJson({
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'Summa',
  description: strings['meta.description'],
  url,
  image,
  inLanguage: strings['html.lang'],
  applicationCategory: 'EducationalApplication',
  operatingSystem: 'macOS, Windows, Linux',
  ...(version ? {softwareVersion: version.replace(/^v/, '')} : {}),
  downloadUrl: releasesPage,
  license: 'https://www.gnu.org/licenses/gpl-3.0.html',
  isAccessibleForFree: true,
  offers: {'@type': 'Offer', price: '0', priceCurrency: 'BRL'},
})});

const escapeText = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const escapeAttr = (text) => escapeText(text).replace(/"/g, '&quot;');
// Dentro de <script type="application/json">, só "</" quebraria o bloco.
const escapeJson = (value) => JSON.stringify(value).replace(/</g, '\\u003c');
