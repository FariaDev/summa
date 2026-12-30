// @ts-check
/* Folhas locais da casca que o Vite não empacota (links com `vite-ignore`):
   o plugin de build lê a lista direto de `casca.html` (sem lista repetida à
   mão), copia cada folha para `dist/` no mesmo caminho relativo que a página
   usa e leva junto `url()`/`@import` locais das folhas alcançadas. Arquivo
   faltando derruba o build dizendo o caminho recebido e o esperado.

   Também exporta o verificador puro de referências de `dist/casca.html`
   (folhas, scripts, imagens, fontes e `url()`/`@import` das folhas
   alcançadas). A CLI `node scripts/referencias-dist.mjs [dist]` reprova dist
   ausente em vez de passar em silêncio. */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const RAIZ_PADRAO = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/** Remove comentários CSS para não confundir exemplo comentado com referência. @param {string} css @returns {string} */
function removerComentariosCss(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** Atributos de uma tag HTML (nomes minúsculos; valor vazio se booleano). @param {string} corpo @returns {Map<string, string>} */
function atributosDeTag(corpo) {
  const attrs = new Map();
  const re = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(corpo))) {
    const nome = m[1].toLowerCase();
    if (!attrs.has(nome)) attrs.set(nome, m[2] ?? m[3] ?? m[4] ?? '');
  }
  return attrs;
}

/** Tags HTML de abertura, pulando o conteúdo de `<script>`/`<style>` e comentários. @param {string} html @returns {Array<{nome: string, attrs: Map<string, string>}>} */
function tagsHtml(html) {
  const limpo = html.replace(/<!--[\s\S]*?-->/g, '');
  const tags = [];
  const re = /<([a-zA-Z][\w:-]*)\b([^>]*)>/g;
  let m;
  while ((m = re.exec(limpo))) {
    const nome = m[1].toLowerCase();
    tags.push({nome, attrs: atributosDeTag(m[2])});
    if (nome === 'script' || nome === 'style') {
      const fecha = new RegExp(`</${nome}\\s*>`, 'ig');
      fecha.lastIndex = re.lastIndex;
      const f = fecha.exec(limpo);
      if (f) re.lastIndex = f.index + f[0].length;
    }
  }
  return tags;
}

/** Resolve uma referência local relativa para caminho POSIX dentro da raiz; devolve null para externa/data/hash. @param {string} bruta @param {string} baseDir @returns {string | null} */
export function resolverCaminhoLocal(bruta, baseDir = '') {
  const texto = String(bruta ?? '').trim();
  if (!texto) return null;
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(texto)) return null;
  const semQuery = texto.split('#')[0].split('?')[0];
  if (!semQuery) return null;
  let decodificado = semQuery;
  try { decodificado = decodeURIComponent(semQuery); } catch { /* mantém cru */ }
  const absoluto = decodificado.startsWith('/');
  const juntado = absoluto
    ? path.posix.normalize(decodificado.replace(/^\/+/, ''))
    : path.posix.normalize(path.posix.join(baseDir || '', decodificado));
  if (!juntado || juntado === '.' || juntado.startsWith('../')) return null;
  return juntado;
}

/** Referências locais cruas de um CSS (`url()` e `@import`), na ordem, sem duplicar. @param {string} css @returns {string[]} */
export function extrairReferenciasCss(css) {
  const texto = removerComentariosCss(String(css ?? ''));
  const refs = [];
  const vistos = new Set();
  const adicionar = (valor) => {
    const ref = String(valor ?? '').trim();
    if (!ref || vistos.has(ref)) return;
    vistos.add(ref);
    refs.push(ref);
  };
  const urlRe = /url\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^)\s]+))\s*\)/gi;
  let m;
  while ((m = urlRe.exec(texto))) adicionar(m[1] ?? m[2] ?? m[3]);
  const importRe = /@import\s+(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')/gi;
  while ((m = importRe.exec(texto))) adicionar(m[1] ?? m[2]);
  return refs;
}

/** Links de folha de `casca.html` marcados `vite-ignore` (a lista do build sai daqui). @param {string} html @returns {string[]} */
export function extrairLinksViteIgnore(html) {
  const hrefs = [];
  for (const {nome, attrs} of tagsHtml(html)) {
    if (nome !== 'link') continue;
    if (!attrs.has('vite-ignore')) continue;
    const href = attrs.get('href');
    if (href) hrefs.push(href);
  }
  return hrefs;
}

/** Lista as referências locais de um HTML (folhas, scripts, imagens e mídia). @param {string} html @returns {Array<{bruta: string, tipo: string}>} */
function referenciasHtml(html) {
  const refs = [];
  const adicionar = (bruta, tipo) => {
    if (bruta && resolverCaminhoLocal(bruta, '')) refs.push({bruta, tipo});
  };
  const adicionarSrcset = (valor) => {
    for (const parte of String(valor || '').split(',')) adicionar(parte.trim().split(/\s+/)[0], 'srcset');
  };
  for (const {nome, attrs} of tagsHtml(html)) {
    if (nome === 'link') adicionar(attrs.get('href'), attrs.get('rel') || 'link');
    else if (nome === 'script') adicionar(attrs.get('src'), 'script');
    else if (nome === 'img') {
      adicionar(attrs.get('src'), 'img');
      adicionarSrcset(attrs.get('srcset'));
    } else if (nome === 'source') {
      adicionar(attrs.get('src'), 'source');
      adicionarSrcset(attrs.get('srcset'));
    } else if (nome === 'video' || nome === 'audio') {
      adicionar(attrs.get('src'), nome);
      adicionar(attrs.get('poster'), 'poster');
    } else if (nome === 'input' || nome === 'embed' || nome === 'track') adicionar(attrs.get('src'), nome);
    else if (nome === 'object') adicionar(attrs.get('data'), 'object');
  }
  return refs;
}

/** @param {Map<string, any> | Record<string, any>} arquivos */
function comoMapa(arquivos) {
  if (arquivos instanceof Map) return arquivos;
  return new Map(Object.entries(arquivos || {}));
}

/** @param {any} conteudo @returns {string} */
function comoTexto(conteudo) {
  if (typeof conteudo === 'string') return conteudo;
  if (Buffer.isBuffer(conteudo)) return conteudo.toString('utf8');
  if (conteudo instanceof Uint8Array) return Buffer.from(conteudo).toString('utf8');
  return String(conteudo ?? '');
}

/**
 * Verificador puro: recebe o mapa `caminho relativo POSIX -> conteúdo` de um
 * dist e confere toda referência local de `casca.html` (folhas, scripts,
 * imagens, mídia) e todo `url()`/`@import` local das folhas alcançadas.
 * Dist sem `casca.html` reprova (nunca passa em silêncio).
 * @param {Map<string, any> | Record<string, any>} arquivos
 * @param {string} [pontoEntrada]
 * @returns {{ok: boolean, faltando: Array<{origem: string, referencia: string, esperado: string, tipo: string}>, verificadas: string[]}}
 */
export function verificarReferenciasDist(arquivos, pontoEntrada = 'casca.html') {
  const mapa = comoMapa(arquivos);
  /** @type {Array<{origem: string, referencia: string, esperado: string, tipo: string}>} */
  const faltando = [];
  const verificadas = new Set();
  if (!mapa.has(pontoEntrada)) {
    faltando.push({origem: 'dist', referencia: pontoEntrada, esperado: `${pontoEntrada} em dist`, tipo: 'entrada'});
    return {ok: false, faltando, verificadas: []};
  }
  const filaCss = [];
  const visitar = (origem, bruta, baseDir, tipo) => {
    const rel = resolverCaminhoLocal(bruta, baseDir);
    if (!rel) return;
    verificadas.add(rel);
    if (!mapa.has(rel)) {
      faltando.push({origem, referencia: bruta, esperado: rel, tipo});
      return;
    }
    if (rel.toLowerCase().endsWith('.css')) filaCss.push(rel);
  };
  for (const {bruta, tipo} of referenciasHtml(comoTexto(mapa.get(pontoEntrada)))) {
    visitar(pontoEntrada, bruta, '', tipo);
  }
  const cssVisitados = new Set();
  while (filaCss.length) {
    const cssRel = /** @type {string} */ (filaCss.shift());
    if (cssVisitados.has(cssRel)) continue;
    cssVisitados.add(cssRel);
    const css = comoTexto(mapa.get(cssRel));
    for (const bruta of extrairReferenciasCss(css)) {
      visitar(cssRel, bruta, path.posix.dirname(cssRel), 'css');
    }
  }
  return {ok: faltando.length === 0, faltando, verificadas: [...verificadas].sort()};
}

/** Lê um dist do disco para o mapa do verificador puro. @param {string} dir @returns {Map<string, Buffer>} */
export function lerDistComoMapa(dir) {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    throw new Error(`referencias-dist: dist ausente (recebido ${dir}; esperado diretório de build com casca.html)`);
  }
  const mapa = new Map();
  const pilha = [dir];
  while (pilha.length) {
    const atual = /** @type {string} */ (pilha.pop());
    for (const entrada of fs.readdirSync(atual, {withFileTypes: true})) {
      const abs = path.join(atual, entrada.name);
      if (entrada.isDirectory()) pilha.push(abs);
      else if (entrada.isFile() || entrada.isSymbolicLink()) {
        const rel = path.relative(dir, abs).split(path.sep).join('/');
        mapa.set(rel, fs.readFileSync(abs));
      }
    }
  }
  return mapa;
}

/** Confere um dist no disco. @param {string} dir */
export function verificarDist(dir) {
  const resultado = verificarReferenciasDist(lerDistComoMapa(dir));
  return {...resultado, dist: dir};
}

/**
 * Coleta os arquivos a copiar a partir dos links `vite-ignore` de
 * `casca.html`, seguindo `url()`/`@import` locais das folhas alcançadas.
 * @param {string} raiz
 * @returns {Array<{relativo: string, conteudo: Buffer}>}
 */
export function coletarFolhasViteIgnore(raiz) {
  const origemHtml = path.join(raiz, 'casca.html');
  if (!fs.existsSync(origemHtml)) {
    throw new Error(`referencias-dist: casca.html ausente (recebido ${origemHtml}; esperado a página gerada na raiz do porte)`);
  }
  const links = extrairLinksViteIgnore(fs.readFileSync(origemHtml, 'utf8'));
  if (!links.length) {
    throw new Error(`referencias-dist: nenhum link vite-ignore em ${origemHtml}; esperado ao menos uma folha local marcada vite-ignore`);
  }
  const arquivos = new Map();
  const fila = links.map((href) => ({href, origem: 'casca.html', baseDir: ''}));
  while (fila.length) {
    const item = /** @type {{href: string, origem: string, baseDir: string}} */ (fila.shift());
    const rel = resolverCaminhoLocal(item.href, item.baseDir);
    if (!rel) continue;
    if (arquivos.has(rel)) continue;
    const esperado = path.join(raiz, ...rel.split('/'));
    if (!fs.existsSync(esperado) || !fs.statSync(esperado).isFile()) {
      throw new Error(`referencias-dist: arquivo não encontrado — recebido "${item.href}" (em ${item.origem}); esperado ${esperado}`);
    }
    const conteudo = fs.readFileSync(esperado);
    arquivos.set(rel, conteudo);
    if (rel.toLowerCase().endsWith('.css')) {
      for (const ref of extrairReferenciasCss(conteudo.toString('utf8'))) {
        fila.push({href: ref, origem: rel, baseDir: path.posix.dirname(rel)});
      }
    }
  }
  return [...arquivos].map(([relativo, conteudo]) => ({relativo, conteudo}));
}

/**
 * Plugin Vite do build: valida e emite as folhas `vite-ignore` no mesmo
 * caminho relativo usado pelos links de `casca.html`.
 * @param {string} [raiz]
 * @returns {import('vite').Plugin}
 */
export function pluginFolhasViteIgnore(raiz = RAIZ_PADRAO) {
  /** @type {Array<{relativo: string, conteudo: Buffer}>} */
  let arquivos = [];
  return {
    name: 'summa-nativo-folhas-vite-ignore',
    apply: 'build',
    buildStart() {
      arquivos = coletarFolhasViteIgnore(raiz);
    },
    generateBundle() {
      for (const {relativo, conteudo} of arquivos) {
        this.emitFile({type: 'asset', fileName: relativo, source: conteudo});
      }
    },
  };
}

/** CLI do verificador. @param {string} dir */
export function executarCli(dir) {
  let resultado;
  try {
    resultado = verificarDist(dir);
  } catch (error) {
    console.error(String(/** @type {Error} */ (error).message || error));
    process.exitCode = 1;
    return;
  }
  if (!resultado.ok) {
    console.error(`referencias-dist: ${resultado.faltando.length} referência(s) local(is) faltando em ${dir}:`);
    for (const falha of resultado.faltando) {
      console.error(`  ${falha.origem} -> ${falha.referencia} (esperado ${falha.esperado}; tipo ${falha.tipo})`);
    }
    process.exitCode = 1;
    return;
  }
  console.log(`referencias-dist: ok — ${resultado.verificadas.length} referência(s) local(is) de casca.html e folhas alcançadas existem em ${dir}.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const alvo = process.argv[2] ? path.resolve(process.argv[2]) : path.join(RAIZ_PADRAO, 'dist');
  executarCli(alvo);
}
