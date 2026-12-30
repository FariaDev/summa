// @ts-check
/* Comparação local da busca de estudos do porte com a `search.cjs` real da
 * 1.5.3 extraída de `git archive v1.5.3 desk`.
 * Uso: `node scripts/comparar-busca-153.mjs <pasta-extraida-da-1.5.3>`
 * Sai 2 se a 1.5.3 faltar; 1 se houver qualquer diferença; 0 se tudo bater.
 * Cenários: (a) sem `desk.json`; (b) com `desk.json`; (c) com `desk.json` e
 * sessão Livre com conversa nativa, conversa lateral e um `pi-*.jsonl`
 * sintético; (d) com matéria oculta e matéria de pasta ausente. Compara
 * resultados e `resolve`, inclusive `index`, menos `ms`. Nada de diferença
 * silenciosa: qualquer divergência sai no log e no código de saída. */
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {isDeepStrictEqual as eq} from 'node:util';
import {pathToFileURL, fileURLToPath} from 'node:url';

const tauri = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dir153 = process.argv[2];
if (!dir153) {
  console.error('uso: node scripts/comparar-busca-153.mjs <pasta-extraida-da-1.5.3>');
  process.exit(2);
}
const searchPath = path.join(dir153, 'desk', 'src', 'study-data', 'search.cjs');
const ptPath = path.join(dir153, 'desk', 'src', 'locales', 'pt-BR.json');
if (!fs.existsSync(searchPath) || !fs.existsSync(ptPath)) {
  console.error(`1.5.3 ausente em ${dir153}: esperado desk/src/study-data/search.cjs e desk/src/locales/pt-BR.json`);
  process.exit(2);
}
let search;
let courses153 = null;
try {
  const req = createRequire(import.meta.url);
  search = req(searchPath);
  try {
    courses153 = req(path.join(dir153, 'desk', 'courses.cjs'));
  } catch {
    courses153 = null;
  }
} catch (erro) {
  console.error(`1.5.3 ilegível em ${dir153}: ${erro instanceof Error ? erro.message : String(erro)}`);
  process.exit(2);
}
const {montarFixtureBusca, subirCascaBusca, corromperNotasPdfBusca} = await import(pathToFileURL(path.join(tauri, 'tests', 'ajuda-busca-corpus-fiel.mjs')).href);
const pt = JSON.parse(fs.readFileSync(ptPath, 'utf8'));
const pdfjs = await import(pathToFileURL(path.join(tauri, 'node_modules', 'pdfjs-dist', 'legacy', 'build', 'pdf.mjs')).href);
const pdfText = async (/** @type {string} */ f) => {
  const task = pdfjs.getDocument({data: new Uint8Array(fs.readFileSync(f)), isEvalSupported: false, useSystemFonts: true, disableFontFace: true});
  const doc = await task.promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const c = await (await doc.getPage(n)).getTextContent();
    const t = c.items.map((/** @type {any} */ i) => i.str ?? '').join(' ').replace(/\s+/g, ' ').trim();
    if (t) pages.push({page: n, text: t});
  }
  const m = await doc.getMetadata().catch(() => null);
  await task.destroy();
  return {pages, title: String(m?.info?.Title || '').trim()};
};

const consultas = ['limites', 'LIMITES', 'cálculo', 'calculo', 'a', '  ', 'integrais por partes', 'telescópios', 'telescopios orbitais', 'newton', 'rampa', 'polinômios', 'Cinemática', 'velocidade média', 'Lista', 'segunda derivada', 'ornitorrinco', 'axolote', 'zoologia', 'dividi por x', 'fatoração', '%', '"', 'não existe xyz', 'de', 'o', 'Integração por partes', 'Dinâmica'];
const escopos = [undefined, {}, {courses: ['calculo']}, {courses: ['fisica']}, {courses: []}, {courses: ['inexistente']}, {courses: ['free']}, ...['conversa', 'lateral', 'caderno', 'nota', 'livre', 'material', 'pdf', 'inventada'].map((s) => ({sources: [s]})), {sources: []}, {courses: ['calculo'], sources: ['pdf', 'nota']}];

const limpo = (/** @type {any} */ r) => { const {ms, ...x} = r; return x; };
const erro = (/** @type {any} */ r) => {
  if (r.ok !== false) return r;
  let e = r.error;
  for (const k of Object.keys(pt)) if (e === pt[k] || e.includes(k)) { e = pt[k]; break; }
  return {...r, error: e};
};

function prepararComuns(fx) {
  fx.notasCurso.set('Notas/Ornitorrinco.md', {title: 'Ornitorrinco', content: 'ornitorrinco azulado e cálculo de limites'});
  fs.writeFileSync(path.join(fx.courses[0].path, 'Ornitorrinco.md'), 'ornitorrinco azulado e cálculo de limites');
  const livro = 'a'.repeat(64);
  for (const nome of ['indice.json', 'index.json', 'livro.json']) {
    fx.livros.set(`${livro}/${nome}`, JSON.stringify({id: livro, titulo: 'Zoologia do axolote', secoes: [{titulo: 'Axolote', pagina: 1}], blocos: [{pagina: 1, passo: 1, texto: 'axolote e limites'}]}));
  }
}

/** @param {'a' | 'b' | 'c' | 'd'} cenario */
function montarCenario(cenario) {
  const fx = montarFixtureBusca();
  prepararComuns(fx);
  let semDesk = false;
  /** @type {Array<{id: string, name: string, path: string}>} */
  let cursosHost = [...fx.courses];
  if (cenario === 'a') {
    semDesk = true;
    /* Sem desk.json na 1.5.3; o porte guarda o free no estado, então o
       equivalente é estado sem session/courseStates (o workspace.json segue
       no disco para a 1.5.3). */
  } else {
    if (cenario === 'c') {
      const uuidLivre = '44444444-4444-4444-8444-444444444444';
      const sessaoLivre = path.join(fx.runtime, 'conversations', `opencode-${uuidLivre}.json`);
      fs.writeFileSync(sessaoLivre, JSON.stringify({
        schemaVersion: 1, engine: 'opencode', id: uuidLivre, nativeSessionId: null, nativeEstablished: false,
        courseId: 'mesa-free', started: 1700000008000, preview: 'Conversa Livre nativa',
        messages: [
          {role: 'user', content: [{type: 'text', text: 'Dúvida livre sobre matrizes'}]},
          {role: 'assistant', content: [{type: 'text', text: 'Matrizes resolvem sistemas.'}]},
        ],
      }));
      const wsFile = path.join(fx.runtime, 'free', fx.freeId, 'workspace.json');
      const ws = JSON.parse(fs.readFileSync(wsFile, 'utf8'));
      ws.nativePath = sessaoLivre;
      fs.writeFileSync(wsFile, JSON.stringify(ws));
      fx.estadoInicial.free.workspaces[fx.freeId].nativePath = sessaoLivre;
      const piFile = path.join(fx.runtime, 'conversations', 'pi-1700000099999.jsonl');
      fs.writeFileSync(piFile, [
        JSON.stringify({type: 'session', id: 's1'}),
        JSON.stringify({type: 'message', message: {role: 'user', content: [{type: 'text', text: 'Pergunta sobre orbitais sintéticos'}], timestamp: 1700000010000}}),
        JSON.stringify({type: 'message', message: {role: 'assistant', content: [{type: 'text', text: 'Resposta sobre orbitais sintéticos'}], timestamp: 1700000011000}}),
      ].join('\n') + '\n');
      /* Segunda sessão Livre: a conversa nativa dela é o pi-*.jsonl sintético. */
      const livrePiId = 'sess-livre-pi';
      const wsPi = {
        version: 2, id: livrePiId, title: 'Sessão Livre Pi', draft: 'Rascunho da Livre Pi',
        nativePath: piFile, materials: [], promotion: null, rev: 1,
        createdAt: '2026-01-03T00:00:00.000Z', updatedAt: '2026-01-04T00:00:00.000Z',
      };
      const wsPiDir = path.join(fx.runtime, 'free', livrePiId);
      fs.mkdirSync(wsPiDir, {recursive: true});
      fs.writeFileSync(path.join(wsPiDir, 'workspace.json'), JSON.stringify(wsPi));
      fx.estadoInicial.free.workspaces[livrePiId] = {...wsPi};
    }
    if (cenario === 'd') {
      const ocultaDir = path.join(fx.root, 'Courses', 'oculta');
      fs.mkdirSync(ocultaDir, {recursive: true});
      fs.writeFileSync(path.join(ocultaDir, '_state.md'), '');
      fx.config.hiddenCourses = [{id: 'oculta', path: ocultaDir}];
      fx.config.courses.push({id: 'ausente', name: 'Matéria Ausente', path: path.join(fx.root, 'Cursos', 'Ausente')});
      if (courses153 && typeof courses153.mergeCourses === 'function') {
        cursosHost = courses153.mergeCourses(fx.config).map((/** @type {any} */ c) => ({id: String(c.id), name: String(c.name || c.id), path: String(c.path || '')}));
      } else {
        const ocultas = new Set(fx.config.hiddenCourses.flatMap((/** @type {any} */ h) => [h.id, h.path]));
        cursosHost = fx.config.courses
          .filter((/** @type {any} */ c) => c && c.path && fs.existsSync(c.path) && !ocultas.has(c.id) && !ocultas.has(c.path))
          .map((/** @type {any} */ c) => ({id: String(c.id), name: String(c.name || c.id), path: String(c.path)}));
      }
    }
    fs.writeFileSync(path.join(fx.runtime, 'desk.json'), JSON.stringify(fx.estadoInicial));
  }
  const opts = {courses: [{id: 'mesa-free', name: 'Livre'}, ...cursosHost]};
  return {fx, opts, semDesk};
}

/** @param {'a' | 'b' | 'c' | 'd'} cenario */
async function rodarCenario(cenario) {
  const {fx, opts, semDesk} = montarCenario(cenario);
  let diferencas = 0;
  let comparacoes = 0;
  let resolves = 0;
  let comHits = 0;
  let resultadosDif = 0;
  let indexDif = 0;
  let resolvesDif = 0;
  let catalogoDif = 0;
  let outrosDif = 0;
  const ids = new Set();
  let mostrados = 0;
  const avisar = (/** @type {string} */ texto, /** @type {any} */ detalhe, /** @type {'catalogo' | 'outro'} */ tipo = 'outro') => {
    diferencas++;
    if (tipo === 'catalogo') catalogoDif++; else outrosDif++;
    if (mostrados < 5) {
      mostrados++;
      console.log(texto, JSON.stringify(detalhe));
    }
  };
  try {
    const {desk} = await subirCascaBusca(fx, `orq5-${cenario}`, {semDesk});
    const convDir = path.join(fx.runtime, 'conversations');
    const convAntes = semDesk ? new Set(fs.readdirSync(convDir)) : new Set();
    await desk.init();
    /* No cenário (a) o boot do porte cria uma sessão/descritor novos para a
       matéria (o `sincronizarSessaoDoBoot`); a 1.5.3 sem desk.json não tem
       essa sessão no estado. Remove só o descritor criado pelo boot para a
       busca comparar o mesmo corpus sem estado salvo. */
    if (semDesk) {
      for (const nome of fs.readdirSync(convDir)) {
        if (!convAntes.has(nome)) fs.rmSync(path.join(convDir, nome), {force: true});
      }
    }
    const comparar = async (/** @type {string} */ rotulo) => {
      for (const scope of escopos) for (const query of consultas) for (const limit of [undefined, 2]) {
        const p = {query, ...(scope ? {scope} : {}), ...(limit ? {limit} : {})};
        const a = limpo(await search.search(fx.runtime, {...p, ...opts, courses: opts.courses, fresh: false, pdfText}));
        const b = limpo(await desk.studySearch(p));
        comparacoes++;
        if (a.hits.length) comHits++;
        for (const h of a.hits) ids.add(h.id);
        if (!eq(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)))) {
          diferencas++;
          const aSemIndex = {...a};
          const bSemIndex = {...b};
          delete aSemIndex.index;
          delete bSemIndex.index;
          if (eq(JSON.parse(JSON.stringify(aSemIndex)), JSON.parse(JSON.stringify(bSemIndex)))) indexDif++;
          else resultadosDif++;
          if (mostrados < 5) {
            mostrados++;
            console.log(`DIFERE [${cenario}] ${rotulo}`, JSON.stringify(p));
            for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
              if (!eq(JSON.parse(JSON.stringify(a[k] ?? null)), JSON.parse(JSON.stringify(b[k] ?? null)))) {
                if (k !== 'hits') console.log('  ', k, JSON.stringify(a[k]), '≠', JSON.stringify(b[k]));
                else {
                  const sa = a.hits.map((/** @type {any} */ h) => JSON.stringify(h));
                  const sb = b.hits.map((/** @type {any} */ h) => JSON.stringify(h));
                  console.log('   ordem 153', a.hits.map((/** @type {any} */ h) => h.id).join(' '), '\n   ordem port', b.hits.map((/** @type {any} */ h) => h.id).join(' '));
                  sa.filter((/** @type {string} */ x) => !sb.includes(x)).slice(0, 3).forEach((/** @type {string} */ x) => console.log('   só 153 ', x));
                  sb.filter((/** @type {string} */ x) => !sa.includes(x)).slice(0, 3).forEach((/** @type {string} */ x) => console.log('   só port', x));
                }
              }
            }
          }
        }
      }
    };
    const resolver = async (/** @type {string} */ rotulo) => {
      for (const id of [...ids, 'nt:x', 'zz', 'cv:deadbeef:0', 'nc:calculo:Ornitorrinco.md', 'md:x:1', '']) {
        const a = erro(search.resolve(fx.runtime, id, opts));
        const b = erro(await desk.studySearchResolve({id}));
        resolves++;
        if (!eq(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)))) {
          diferencas++;
          resolvesDif++;
          if (mostrados < 5) {
            mostrados++;
            console.log(`RESOLVE DIFERE [${cenario}] ${rotulo}`, id, JSON.stringify(a), JSON.stringify(b));
          }
        }
      }
    };
    await comparar('inicial');
    await resolver('inicial');
    const catalogo153 = search.catalog(fx.runtime, opts);
    const catalogoPort = await desk.studySearchCatalog();
    if (!eq(JSON.parse(JSON.stringify(catalogo153)), JSON.parse(JSON.stringify(catalogoPort)))) {
      avisar(`CATALOGO DIFERE [${cenario}]`, {um: catalogo153, outro: catalogoPort}, 'catalogo');
    }
    for (const q of ['ornitorrinco', 'axolote']) {
      const a = (await search.search(fx.runtime, {query: q, ...opts, courses: opts.courses, fresh: false, pdfText})).hits.length;
      const b = (await desk.studySearch({query: q})).hits.length;
      console.log(`[${cenario}] ${q}: 1.5.3=${a} porte=${b}`);
      if (a !== 0 || b !== 0) avisar(`FONTE FORA DA 1.5.3 [${cenario}] ${q}`, {um: a, outro: b}, 'outro');
    }
    /* Disco muda entre buscas (arquivo editado/apagado e JSON corrompido). */
    const rv = path.join(fx.runtime, 'review.json');
    const r = JSON.parse(fs.readFileSync(rv, 'utf8'));
    r.calculo[0].difficulty = 'travei nos ornitorrincos';
    fs.writeFileSync(rv, JSON.stringify(r));
    fs.rmSync(fx.calcLista);
    fs.rmSync(fx.sessaoB);
    corromperNotasPdfBusca(fx);
    await comparar('mudou');
    await resolver('mudou');
    console.log(`cenário (${cenario}): comparações=${comparacoes} comHits=${comHits} resolves=${resolves} ids=${ids.size} resultadosDiferentes=${resultadosDif} indexDiferente=${indexDif} resolveDiferente=${resolvesDif} catalogoDiferente=${catalogoDif} outros=${outrosDif} diferenças=${diferencas}`);
    return diferencas;
  } finally {
    fx.limpar();
  }
}

let total = 0;
for (const cenario of /** @type {const} */ (['a', 'b', 'c', 'd'])) {
  try {
    total += await rodarCenario(cenario);
  } catch (erro) {
    total++;
    console.log(`ERRO no cenário (${cenario}):`, erro instanceof Error ? erro.stack : erro);
  }
}
console.log(total === 0 ? 'comparação 1.5.3: 0 diferenças' : `comparação 1.5.3: ${total} diferença(s)`);
process.exit(total === 0 ? 0 : 1);
