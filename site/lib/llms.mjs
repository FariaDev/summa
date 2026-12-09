// O llms.txt do site (padrão llmstxt.org): um mapa markdown para agentes, com o
// resumo e os links que importam. Tudo sai das mesmas fontes da página — os textos
// de src/strings/<idioma>.json e os instaladores de pickDownloads — para o arquivo
// não envelhecer quando a página muda. O que não está nessas fontes não entra.

const SISTEMAS = ['mac', 'win', 'linux'];
// O segundo passo de cada sistema, como descrição do link do instalador.
const PASSO_DO_SISTEMA = {mac: 'install.mac2', win: 'install.win2', linux: 'install.linux2'};

/** Tira as tags e junta o whitespace: o texto da página vira uma linha de markdown. @param {string} html */
const textoPlano = (html) => String(html || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

/** Uma linha da lista: `[título](url)` e, havendo texto-fonte, `: descrição`. */
const linha = (titulo, url, nota = '') => `- [${titulo}](${url})${nota ? `: ${nota}` : ''}`;

/**
 * Os pares título/texto de um prefixo das strings (features.*Text, faq.*Text):
 * cada chave nova nesse formato ganha uma linha, sem tocar neste arquivo.
 * @param {Record<string, string>} strings @param {string} prefixo
 * @returns {[string, string][]}
 * @example pares({'faq.custo': 'Quanto custa?', 'faq.custoText': 'Nada.'}, 'faq') // → [['Quanto custa?', 'Nada.']]
 */
function pares(strings, prefixo) {
  return Object.keys(strings)
    .filter((chave) => chave.startsWith(`${prefixo}.`) && chave.endsWith('Text'))
    .map((chave) => [chave.slice(prefixo.length + 1, -4), textoPlano(strings[chave])])
    .map(([id, texto]) => [textoPlano(strings[`${prefixo}.${id}`]), texto])
    .filter(([titulo]) => titulo);
}

/** Os links de download: o instalador da Release quando há um, a página de Releases quando não há. */
function linhasDeDownload(strings, downloads, releasesPage) {
  return SISTEMAS.map((os) => {
    const item = downloads[os];
    if (item) return linha(item.file, item.url, textoPlano(strings[PASSO_DO_SISTEMA[os]]));
    return linha(textoPlano(strings[`dl.missing.${os}`]) || os, releasesPage);
  });
}

/**
 * Monta o llms.txt de um idioma.
 *
 * @param {{strings: Record<string, string>, downloads: ReturnType<typeof import('./downloads.mjs').pickDownloads>, baseUrl: string, readme: string, releasesPage: string}} args
 *   `baseUrl` é a URL pública da página do idioma, com barra final; `readme` é o
 *   arquivo do repositório no idioma (README.md, README.en.md).
 * @returns {string}
 * @example
 * llmsTxt({strings: {'meta.description': 'Resumo', 'install.title': 'Instalar'}, downloads: {latest: '', mac: null, win: null, linux: null}, baseUrl: 'https://x/', readme: 'README.md', releasesPage: 'https://x/releases'})
 * // → '# Summa\n\n> Resumo\n\nBase URL: https://x/\n\n…'
 */
export function llmsTxt({strings, downloads, baseUrl, readme, releasesPage}) {
  const repo = releasesPage.replace(/\/releases\/latest$/, '');
  const secao = (titulo, linhas) => [`## ${titulo}`, '', ...linhas, ''];
  const linhas = [
    '# Summa',
    '',
    `> ${textoPlano(strings['meta.description'])}`,
    '',
    `Base URL: ${baseUrl}`,
    '',
    ...secao(textoPlano(strings['install.title']), linhasDeDownload(strings, downloads, releasesPage)),
    // Âncoras absolutas contra a Base URL: quem lê o arquivo solto não resolve relativo.
    ...secao(textoPlano(strings['connect.title']), [
      linha(textoPlano(strings['connect.title']), `${baseUrl}#conectar`, textoPlano(strings['connect.lead'])),
    ]),
    ...secao(textoPlano(strings['features.title']), pares(strings, 'features').map(([titulo, texto]) => linha(titulo, `${baseUrl}#recursos`, texto))),
    ...secao(textoPlano(strings['faq.title']), pares(strings, 'faq').map(([titulo, texto]) => linha(titulo, `${baseUrl}#perguntas`, texto))),
    ...secao(textoPlano(strings['footer.label']), [
      linha('GitHub', repo),
      linha('Releases', releasesPage),
      linha('README', `${repo}/blob/main/${readme}`),
      linha('CHANGELOG', `${repo}/blob/main/CHANGELOG.md`),
      linha(textoPlano(strings['footer.license']), `${repo}/blob/main/LICENSE`),
    ]),
  ];
  return linhas.join('\n');
}
