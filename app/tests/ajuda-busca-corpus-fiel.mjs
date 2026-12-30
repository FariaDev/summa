// @ts-check
/* Fixture sintética e fiação real do shim para a busca de estudos: o mesmo
   runtime temporário alimenta o shim (`invoke` fake lê/grava o disco de
   verdade) e a referência `search.cjs` da 1.5.3 usada na comparação local. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';

export const RAIZ_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const UUID_A = '11111111-1111-4111-8111-111111111111';
export const UUID_B = '22222222-2222-4222-8222-222222222222';
export const UUID_SC = '33333333-3333-4333-8333-333333333333';
export const SIDECHAT_ID = `sc-${UUID_SC}`;
export const AGORA = Date.parse('2026-12-11T12:00:00-03:00');

export function tinyPdf(pages) {
  const contents = pages.map((lines) => (Array.isArray(lines) ? lines : [lines]).map((line, index) => `BT /F1 16 Tf 72 ${720 - index * 24} Td (${line}) Tj ET`).join('\n'));
  const kids = pages.map((_, index) => `${4 + index * 2} 0 R`).join(' ');
  const objects = ['<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Kids[${kids}]/Count ${pages.length}>>`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>'];
  contents.forEach((content, index) => {
    objects.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</Font<</F1 3 0 R>>>>/Contents ${5 + index * 2} 0 R>>`);
    objects.push(`<</Length ${content.length}>>\nstream\n${content}\nendstream`);
  });
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((object, index) => { offsets.push(out.length); out += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const startxref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${startxref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

function escreverJson(file, value) {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, `${JSON.stringify(value, null, 1)}\n`);
}

export function montarFixtureBusca() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-busca-corpus-'));
  const runtime = path.join(root, 'runtime');
  fs.mkdirSync(runtime, {recursive: true});
  const courses = [
    {id: 'calculo', name: 'Cálculo I', path: path.join(root, 'Cursos', 'Calculo')},
    {id: 'fisica', name: 'Física I', path: path.join(root, 'Cursos', 'Fisica')},
  ];
  for (const curso of courses) fs.mkdirSync(curso.path, {recursive: true});

  const calcPdf = path.join(courses[0].path, 'Limites e derivadas.pdf');
  const calcLista = path.join(courses[0].path, 'Listas', 'Lista 1.pdf');
  const calcRuim = path.join(courses[0].path, 'Corrompido.pdf');
  const fisicaPdf = path.join(courses[1].path, 'Cinemática.pdf');
  fs.writeFileSync(calcPdf, tinyPdf([['Formulário: cálculo de limites no infinito'], ['A derivada da função do segundo grau', 'e o teste da segunda derivada']]));
  fs.mkdirSync(path.dirname(calcLista), {recursive: true});
  fs.writeFileSync(calcLista, tinyPdf(['Exercícios de fixação sobre limites']));
  fs.writeFileSync(calcRuim, '%PDF-1.4\nisto nao e um pdf valido\n');
  fs.writeFileSync(fisicaPdf, tinyPdf(['Cinemática vetorial e velocidade média']));

  const conversas = new Map();
  const convA = `opencode-${UUID_A}.json`;
  const convB = `claude-${UUID_B}.json`;
  const convSc = `opencode-${UUID_SC}.json`;
  const sessaoA = path.join(runtime, 'conversations', convA);
  const sessaoB = path.join(runtime, 'conversations', convB);
  conversas.set(convA, JSON.stringify({
    schemaVersion: 1, engine: 'opencode', id: UUID_A, nativeSessionId: null, nativeEstablished: false,
    courseId: 'calculo', started: 1700000003000, preview: 'Conversa sobre integrais',
    messages: [
      {role: 'user', content: [{type: 'text', text: 'Como resolvo integrais por partes?'}]},
      {role: 'assistant', content: [{type: 'text', text: 'Use a regra do produto ao contrário.'}]},
    ],
  }));
  conversas.set(convB, JSON.stringify({
    schemaVersion: 1, engine: 'claude', id: UUID_B, nativeSessionId: UUID_SC, nativeEstablished: true,
    courseId: 'fisica', started: 1700000004000, preview: 'Leis de Newton\n\n[Contexto da Mesa]\n- matéria: Física I',
    messages: [
      {role: 'user', content: [{type: 'text', text: 'Explique a Lei de Newton na rampa.'}]},
      {role: 'assistant', content: [{type: 'text', text: 'A força resultante acelera o bloco rampa abaixo.'}]},
    ],
  }));
  conversas.set(convSc, JSON.stringify({
    schemaVersion: 1, engine: 'opencode', id: UUID_SC, nativeSessionId: null, nativeEstablished: true,
    courseId: 'calculo', started: 1700000005000, preview: '',
    messages: [
      {role: 'user', content: [{type: 'text', text: 'Pergunta lateral sobre telescópios orbitais'}]},
      {role: 'assistant', content: [{type: 'text', text: 'Resposta sobre telescópios orbitais.'}]},
    ],
  }));
  for (const [nome, texto] of conversas) {
    fs.mkdirSync(path.join(runtime, 'conversations'), {recursive: true});
    fs.writeFileSync(path.join(runtime, 'conversations', nome), texto);
  }

  const laterais = new Map();
  const lateral = {
    schemaVersion: 1, id: SIDECHAT_ID, engine: 'opencode', courseId: 'calculo', mainSession: sessaoA,
    createdAt: 1700000006000, updatedAt: 1700000007000, draft: '', messages: [],
    context: {mainSession: sessaoA, refs: [{path: calcPdf, page: 1}], study: {title: '', xopp: ''}, at: 1700000006000, digest: 'd', key: 'k'},
    contextDeliveredKey: '', claude: path.join(runtime, 'conversations', convSc), delivery: null,
  };
  laterais.set(`${SIDECHAT_ID}.json`, JSON.stringify(lateral));
  fs.mkdirSync(path.join(runtime, 'sidechats'), {recursive: true});
  fs.writeFileSync(path.join(runtime, 'sidechats', `${SIDECHAT_ID}.json`), JSON.stringify(lateral));

  escreverJson(path.join(runtime, 'chat-library.json'), {version: 1, items: {
    [JSON.stringify(['calculo', path.join('conversations', convA)])]: {title: 'Integração por partes', topic: 'Cálculo integral', favorite: true},
    [JSON.stringify(['fisica', path.join('conversations', convB)])]: {title: 'Leis de Newton', topic: 'Dinâmica', favorite: false},
  }});
  escreverJson(path.join(runtime, 'review.json'), {
    calculo: [{question: 'Questão de limite no infinito', attempt: 'dividi por x', difficulty: 'travei na fatoração', ref: {name: 'Limites e derivadas.pdf', page: 2, path: calcPdf}}],
    fisica: [{question: 'Questão de cinemática vetorial', attempt: '', difficulty: '', ref: {name: 'Cinemática.pdf', page: 1, path: fisicaPdf}}],
  });
  escreverJson(path.join(runtime, 'pdf-notes.json'), {
    calculo: [{id: 'n-11111111-1111-4111-8111-111111111111', kind: 'duvida', quote: 'Formulário de cálculo de área', note: 'dúvida sobre integral', ref: {name: 'Limites e derivadas.pdf', rel: 'Limites e derivadas.pdf', path: calcPdf, page: 1}, createdAt: 1700000001000, updatedAt: 1700000002000}],
    fisica: [{id: 'n-22222222-2222-4222-8222-222222222222', kind: 'nota', quote: 'Cinemática vetorial', note: 'revisar velocidade média', ref: {name: 'Cinemática.pdf', rel: 'Cinemática.pdf', path: fisicaPdf, page: 1}, createdAt: 1700000001000, updatedAt: 1700000002000}],
  });

  const freeId = 'sess-livre';
  const freeDir = path.join(runtime, 'free', freeId);
  const freeMatDir = path.join(freeDir, 'materials');
  fs.mkdirSync(freeMatDir, {recursive: true});
  const freePdf = path.join(freeMatDir, 'limites-livre.pdf');
  fs.copyFileSync(calcPdf, freePdf);
  const freeBytes = fs.readFileSync(freePdf);
  const freeSha = crypto.createHash('sha256').update(freeBytes).digest('hex');
  const materialLivre = {id: 'm_limiteslivre', name: 'limites-livre.pdf', path: freePdf, kind: 'imported', bytes: freeBytes.length, sha256: freeSha, addedAt: '2026-01-01T00:00:00.000Z'};
  const workspace = {
    version: 2, id: freeId, title: 'Sessão Livre de Cálculo', draft: 'Rascunho sobre polinômios e limites', nativePath: '',
    materials: [materialLivre], promotion: null, rev: 1, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z',
  };
  escreverJson(path.join(freeDir, 'workspace.json'), workspace);
  const freeState = {...workspace, nativePath: `free-session:${freeId}`};
  /** Notas Markdown do curso e índices de Livros sintéticos para a conferência
      da busca: a 1.5.3 não indexa nenhum dos dois (`search-sources.cjs:384-469`). */
  const notasCurso = new Map();
  const livros = new Map();

  const config = {vaultPath: root, courses: courses.map((c) => ({id: c.id, name: c.name, path: c.path})), hiddenCourses: [], desk: {}};
  const estadoInicial = {
    courseId: 'calculo', activeCourseId: 'calculo', session: sessaoA,
    courseStates: {
      calculo: {session: sessaoA, sessions: [{path: sessaoA, started: 1700000003000, preview: 'Conversa sobre integrais'}]},
      fisica: {session: sessaoB, sessions: [{path: sessaoB, started: 1700000004000, preview: 'Leis de Newton'}]},
    },
    free: {
      activeId: '', sessions: {[freeId]: {nativePath: `free-session:${freeId}`, engine: 'opencode', draft: '', pdfs: [], pdfRotations: {}, study: {title: '', xopp: ''}, referenceVisible: true, chatWidth: 390, calcHeight: 220, pdfSplit: 0.5, ggbBase64: ''}},
      workspaces: {[freeId]: freeState},
    },
    pdfs: [], pdfRotations: {}, study: {title: '', xopp: ''}, referenceVisible: true, chatWidth: 390, calcHeight: 220, pdfSplit: 0.5, ggbBase64: '', quadro: {},
  };
  const pdfjsAssets = path.join(root, 'pdfjs-test-assets');
  fs.mkdirSync(path.join(pdfjsAssets, 'pdfjs-dist', 'build'), {recursive: true});
  fs.mkdirSync(path.join(pdfjsAssets, 'pdfjs-worker'), {recursive: true});
  fs.copyFileSync(path.join(RAIZ_TAURI, 'node_modules', 'pdfjs-dist', 'legacy', 'build', 'pdf.mjs'), path.join(pdfjsAssets, 'pdfjs-dist', 'build', 'pdf.mjs'));
  fs.copyFileSync(path.join(RAIZ_TAURI, 'node_modules', 'pdfjs-dist', 'legacy', 'build', 'pdf.worker.mjs'), path.join(pdfjsAssets, 'pdfjs-worker', 'pdf.worker.mjs'));
  return {root, runtime, courses, calcPdf, calcLista, calcRuim, fisicaPdf, conversas, laterais, sessaoA, sessaoB, freeId, freePdf, materialLivre, workspace, freeState, notasCurso, livros, config, estadoInicial, pdfjsAssets, limpar: () => fs.rmSync(root, {recursive: true, force: true})};
}

function listarRecursivo(base, filtro, prefixo = '') {
  const out = [];
  if (!fs.existsSync(base)) return out;
  for (const nome of fs.readdirSync(base).sort()) {
    const completo = path.join(base, nome);
    let st; try { st = fs.lstatSync(completo); } catch { continue; }
    if (st.isSymbolicLink()) continue;
    const rel = prefixo ? `${prefixo}/${nome}` : nome;
    if (st.isDirectory()) out.push(...listarRecursivo(completo, filtro, rel));
    else if (st.isFile() && filtro(nome, completo)) out.push({rel, completo});
  }
  return out;
}

export async function subirCascaBusca(fx, sufixo, {tutorFake = false, semDesk = false} = {}) {
  const estadoInicial = JSON.parse(JSON.stringify(fx.estadoInicial));
  /* Sem `desk.json` na 1.5.3 (cenário a): o porte guarda o `free` no próprio
     estado, então o equivalente é o estado sem `session`/`courseStates` (o
     `workspace.json` sintético continua no disco para as duas pontas). */
  if (semDesk) {
    delete estadoInicial.session;
    delete estadoInicial.courseStates;
  }
  let estadoJson = JSON.stringify(estadoInicial);
  let configAtual = JSON.parse(JSON.stringify(fx.config));
  const eventos = new Map();
  const chamadas = [];
  const chamadasComArgs = [];
  globalThis.__summaB7 = {nucleos, ajudantes};
  globalThis.window = globalThis;
  globalThis.location = /** @type {any} */ (new URL('http://tauri.localhost/?lang=pt-BR'));
  globalThis.__TAURI__ = {event: {listen: async (/** @type {string} */ canal, /** @type {(carga: any) => void} */ fn) => { eventos.set(canal, fn); }}};
  const doc = {
    baseURI: pathToFileURL(fx.pdfjsAssets + path.sep).href,
    title: '', head: null, body: null,
    querySelector: () => null, querySelectorAll: () => [], getElementById: () => null,
    createElement: () => ({style: {}}), addEventListener: () => {},
  };
  globalThis.document = /** @type {any} */ (doc);
  const invoke = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    chamadas.push(comando);
    chamadasComArgs.push({comando, args});
    if (comando === 'casca_config') {
      return {dir: fx.runtime, platform: 'darwin', estadoJson, medir: false, pdf: null, livre: false, tutorFake, tutorReal: false, tutorBinario: '', capturarDisponivel: false, systemLocale: 'pt-BR'};
    }
    if (comando === 'casca_config_ler') {
      const cursos = Array.isArray(configAtual?.courses) ? configAtual.courses : [];
      const caminhos_cursos_existentes = cursos
        .map((/** @type {any} */ c) => (typeof c?.path === 'string' ? c.path.trim() : ''))
        .filter((/** @type {string} */ p) => p && fs.existsSync(p));
      return {existe: true, config: JSON.parse(JSON.stringify(configAtual)), vault_existe: true, caminhos_cursos_existentes};
    }
    if (comando === 'casca_config_gravar') { configAtual = JSON.parse(args.configJson); return {ok: true}; }
    if (comando === 'casca_gravar_estado') { estadoJson = args.estadoJson; return null; }
    if (comando === 'casca_estudo_ler') {
      const file = path.join(fx.runtime, String(args.nome || ''));
      try { return fs.readFileSync(file, 'utf8'); } catch { return null; }
    }
    if (comando === 'casca_estudo_gravar') {
      const file = path.join(fx.runtime, String(args.nome || ''));
      fs.mkdirSync(path.dirname(file), {recursive: true}); fs.writeFileSync(file, String(args.texto ?? '')); return null;
    }
    if (comando === 'casca_estudo_quarentenar') return null;
    if (comando === 'casca_conversa_ler') {
      const file = path.join(fx.runtime, 'conversations', String(args.nome || ''));
      try { return fs.readFileSync(file, 'utf8'); } catch { return null; }
    }
    if (comando === 'casca_conversa_gravar') {
      const file = path.join(fx.runtime, 'conversations', String(args.nome || ''));
      fs.mkdirSync(path.dirname(file), {recursive: true}); fs.writeFileSync(file, String(args.texto ?? '')); return file;
    }
    if (comando === 'casca_legado_listar') {
      const pasta = String(args.pasta || '');
      if (!['conversations', 'sidechats', 'activities'].includes(pasta)) {
        throw new Error(`casca_legado: recebido pasta ${JSON.stringify(pasta)}; esperado uma de [conversations, sidechats, activities].`);
      }
      const base = path.join(fx.runtime, pasta);
      return listarRecursivo(base, () => true).map((item) => `${pasta}/${item.rel}`).sort();
    }
    if (comando === 'casca_legado_ler') {
      const rel = String(args.relativo || '');
      const partes = rel.split('/');
      const valido = rel === 'estado.json'
        || (['conversations', 'sidechats', 'activities'].includes(partes[0]) && partes.every((p) => p && p !== '.' && p !== '..' && !p.includes(':')));
      if (!valido) throw new Error(`casca_legado: recebido relativo ${JSON.stringify(rel)}; esperado pasta legada ou estado.json.`);
      try { return fs.readFileSync(path.join(fx.runtime, rel), 'utf8'); } catch { return null; }
    }
    if (comando === 'casca_lateral_listar') {
      const dir = path.join(fx.runtime, 'sidechats');
      return fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => fs.statSync(path.join(dir, n)).isFile()).sort() : [];
    }
    if (comando === 'casca_lateral_ler') {
      const file = path.join(fx.runtime, 'sidechats', String(args.nome || ''));
      try { return fs.readFileSync(file, 'utf8'); } catch { return null; }
    }
    if (comando === 'casca_lateral_antiga_ler') return null;
    if (comando === 'casca_listar_pdfs') {
      const dir = String(args.dir || '');
      return listarRecursivo(dir, (nome) => /\.pdf$/i.test(nome)).map(({rel, completo}) => ({name: path.basename(completo), path: completo, folder: rel.split('/').slice(0, -1).join('/')})).sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path));
    }
    if (comando === 'casca_curso_pdfs_listar') return [];
    if (comando === 'casca_curso_notas_listar') {
      const courseId = String(args.courseId || '');
      return [...fx.notasCurso.entries()]
        .filter(([, nota]) => !nota.courseId || nota.courseId === courseId)
        .map(([rel, nota]) => ({rel, title: nota.title || rel.split('/').pop()?.replace(/\.md$/i, '') || rel, mtime: nota.mtime ?? 1}));
    }
    if (comando === 'casca_curso_notas_ler') {
      const rel = String(args.rel || '');
      const nota = fx.notasCurso.get(rel);
      if (!nota) throw new Error(`NOTA_CAMINHO ${rel}`);
      return {
        title: nota.title || rel.split('/').pop()?.replace(/\.md$/i, '') || rel, rel,
        path: `/isolado/${rel}`, displayPath: rel, content: nota.content,
        mtime: nota.mtime ?? 1, revision: nota.revision ?? 1,
      };
    }
    if (comando === 'casca_livros_listar') {
      return [...new Set([...fx.livros.keys()].map((key) => key.slice(0, key.indexOf('/'))).filter((id) => /^[a-f0-9]{64}$/.test(id)))];
    }
    if (comando === 'casca_livro_ler') return fx.livros.get(`${String(args.id || '')}/${String(args.nome || '')}`) ?? null;
    if (comando === 'casca_livro_referencia_existe') return false;
    if (comando === 'casca_stat_simples') {
      try { const st = fs.statSync(String(args.caminho || '')); return {tamanho: st.size, mtimeMs: st.mtimeMs, ehArquivo: st.isFile()}; } catch { return null; }
    }
    if (comando === 'casca_caminho_real') { try { return fs.realpathSync(String(args.caminho || '')); } catch { return args.caminho || null; } }
    if (comando === 'ler_pdf') { return fs.readFileSync(String(args.caminho || '')).toString('base64'); }
    if (comando === 'casca_xopp_canonico') return null;
    if (comando === 'casca_retomada_ler') return null;
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_ggb_cache_ler') return '';
    if (comando === 'casca_ggb_cache_gravar') return null;
    if (comando === 'casca_ggb_guardados_ler') return [];
    if (comando === 'casca_ggb_guardados_gravar') return null;
    if (comando === 'casca_atividade_doc_gravar') return null;
    if (comando === 'casca_barra_modo') return 'system';
    if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
    if (comando === 'casca_tutor_sse_abrir') return null;
    if (comando === 'casca_tutor_parar') return null;
    if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
    if (comando === 'casca_tutor_pasta_conversa') return path.join(fx.runtime, 'tutor', String(args.id || ''));
    if (comando === 'casca_zen_ao_vivo') return [];
    if (comando === 'casca_tutor_http') {
      const {metodo, rota} = args;
      if (metodo === 'POST' && rota === '/api/session') return {status: 200, payload: {data: {id: (args.corpo ? JSON.parse(args.corpo).id : '') || 'ses_busca'}}};
      if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: {data: [{id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek', capabilities: {input: ['text']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 200000}}]}};
      if (metodo === 'GET' && rota === '/api/model/default') return {status: 200, payload: {data: {providerID: 'opencode', id: 'deepseek-v4.1-flash-free'}}};
      if (metodo === 'GET' && String(rota).includes('/message')) return {status: 200, payload: {data: []}};
      if (metodo === 'POST' && String(rota).endsWith('/prompt')) return {status: 200, payload: {data: {type: 'user', id: 'msg_busca'}}};
      if (metodo === 'POST' && (String(rota).endsWith('/model') || String(rota).includes('/interrupt') || String(rota).endsWith('/compact'))) return {status: 200, payload: {data: null}};
      if (metodo === 'GET' && String(rota).startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
      if (['PUT', 'DELETE'].includes(metodo) && String(rota).startsWith('/api/experimental/')) return {status: 204, payload: null};
      return {status: 404, payload: null};
    }
    if (comando === 'registrar_log') return null;
    return undefined;
  };
  globalThis.__TAURI_INTERNALS__ = {invoke};
  await import(`../casca-real/shim-boot.mjs?busca-corpus-${sufixo}`);
  const desk = /** @type {any} */ (globalThis.window).desk;
  return {desk, estadoAtual: () => (estadoJson === null ? null : JSON.parse(estadoJson)), comandos: chamadas, chamadasComArgs};
}

export function pdfFake(file) {
  return tinyPdf([['texto de ' + path.basename(file)]]);
}

export function corromperNotasPdfBusca(fx) {
  fs.writeFileSync(path.join(fx.runtime, 'pdf-notes.json'), '{quebrado');
}
