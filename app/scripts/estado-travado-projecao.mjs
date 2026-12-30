// @ts-check
/* Projeção canônica dos dados que os presets e roteiros semeiam além das
   lojas já cobertas no núcleo: study/.xopp, pdfs/PDF, exam-rounds, pending
   (caderno pós-gesto) e os binários .xopp/.pdf sob a raiz. Os dois layouts
   (fiel e porte) convergem para a mesma forma: JSON canônico é o do hash;
   binário entra por nome + sha256 dos bytes; caminho absoluto não entra. */
import {createHash} from 'node:crypto';
import {existsSync, readdirSync, readFileSync, statSync} from 'node:fs';
import path from 'node:path';

function lerJson(caminho) {
  if (!existsSync(caminho)) return null;
  try { return JSON.parse(readFileSync(caminho, 'utf8')); } catch { return {__ilegivel: true}; }
}

function sha256Bytes(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function hashArquivo(caminho) {
  try {
    if (!existsSync(caminho) || !statSync(caminho).isFile()) return null;
    return sha256Bytes(readFileSync(caminho));
  } catch { return null; }
}

/** Identidade canônica de um binário: nome do arquivo + sha256 dos bytes (null se ausente). */
function referenciaBinaria(caminho) {
  if (typeof caminho !== 'string' || caminho.trim() === '') return null;
  const limpo = caminho.trim();
  return {nome: path.basename(limpo), sha256: hashArquivo(limpo)};
}

function textoEstavel(valor) {
  if (valor === null || typeof valor !== 'object') return JSON.stringify(valor);
  if (Array.isArray(valor)) return `[${valor.map(textoEstavel).join(',')}]`;
  const chaves = Object.keys(valor).filter((chave) => valor[chave] !== undefined).sort();
  return `{${chaves.map((chave) => `${JSON.stringify(chave)}:${textoEstavel(valor[chave])}`).join(',')}}`;
}

function ordenarRegistros(registros) {
  return registros.sort((a, b) => textoEstavel(a).localeCompare(textoEstavel(b)));
}

function normalizarEstudo(study) {
  if (!study || typeof study !== 'object' || Array.isArray(study)) return null;
  const title = typeof study.title === 'string' ? study.title.trim() : '';
  const xopp = typeof study.xopp === 'string' && study.xopp.trim() !== '' ? referenciaBinaria(study.xopp) : null;
  return {title, xopp};
}

/** Fiel lê o estudo de courseStates[cid].study (desk.json); top-level é legado. */
export function projetarEstudoFiel(desk, cursoId) {
  const doCurso = normalizarEstudo(desk?.courseStates?.[cursoId]?.study);
  const daRaiz = normalizarEstudo(desk?.study);
  if (doCurso && daRaiz && textoEstavel(doCurso) !== textoEstavel(daRaiz)) return {principal: doCurso, divergente: daRaiz};
  return doCurso ?? daRaiz;
}

export function projetarEstudoPorte(estado) {
  return normalizarEstudo(estado?.study);
}

function normalizarPdfs(pdfs) {
  const lista = Array.isArray(pdfs) ? pdfs : [];
  const saida = [];
  for (const entrada of lista) {
    if (!entrada || typeof entrada !== 'object' || typeof entrada.path !== 'string' || entrada.path.trim() === '') continue;
    const numero = (valor, padrao) => (valor !== undefined && valor !== null && Number.isFinite(Number(valor)) ? Number(valor) : padrao);
    saida.push({
      arquivo: referenciaBinaria(entrada.path),
      page: numero(entrada.page, 1),
      zoom: numero(entrada.zoom, 1),
      rotation: numero(entrada.rotation, 0),
      scrollX: numero(entrada.scrollX, 0),
      scrollY: numero(entrada.scrollY, 0),
      invert: entrada.invert === true,
      minimized: entrada.minimized === true,
    });
  }
  return saida;
}

/** Fiel persiste os PDFs em courseStates[cid].pdfs; presets legados usam desk.pdfs. */
export function projetarPdfsFiel(desk, cursoId) {
  const doCurso = desk?.courseStates?.[cursoId]?.pdfs;
  if (Array.isArray(doCurso)) return normalizarPdfs(doCurso);
  return normalizarPdfs(desk?.pdfs);
}

export function projetarPdfsPorte(estado) {
  return normalizarPdfs(estado?.pdfs);
}

function registrosDeRodada(bruto) {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return [];
  if (typeof bruto.phase === 'string') return [bruto];
  return Object.entries(bruto).filter(([chave]) => chave !== '__proto__')
    .map(([, valor]) => valor).filter((valor) => valor && typeof valor === 'object' && !Array.isArray(valor));
}

/** Fiel: `exam-rounds/<sha256([curso, sessão])>.json` (um arquivo por rodada). */
export function projetarExamRoundsFiel(raiz) {
  const dir = path.join(raiz, 'exam-rounds');
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return null;
  const arquivos = readdirSync(dir, {withFileTypes: true}).filter((entrada) => entrada.isFile() && entrada.name.endsWith('.json'))
    .map((entrada) => entrada.name).sort();
  if (!arquivos.length) return null;
  const registros = arquivos.map((nome) => lerJson(path.join(dir, nome)))
    .filter((valor) => valor && typeof valor === 'object' && !Array.isArray(valor));
  if (!registros.length) return null;
  return ordenarRegistros(registros);
}

/** Porte: `estudo/exam-rounds.json` (mapa por curso/sessão ou registro único legado). */
export function projetarExamRoundsPorte(raiz) {
  const bruto = lerJson(path.join(raiz, 'estudo', 'exam-rounds.json'));
  if (bruto === null) return null;
  const registros = registrosDeRodada(bruto);
  if (!registros.length) return null;
  return ordenarRegistros(registros);
}

function normalizarNotebookPending(notebook) {
  const origem = notebook && typeof notebook === 'object' ? notebook : {};
  const caminho = typeof origem.caminho === 'string' ? origem.caminho : '';
  const saida = {
    arquivo: referenciaBinaria(caminho),
    nome: typeof origem.nome === 'string' ? origem.nome : '',
    pagina: Number.isFinite(Number(origem.pagina)) ? Number(origem.pagina) : 0,
  };
  if (typeof origem.thumb === 'string') saida.thumb = origem.thumb;
  if (origem.recorte !== undefined) saida.recorte = origem.recorte;
  return saida;
}

function normalizarPdfPending(pdf) {
  const origem = pdf && typeof pdf === 'object' ? pdf : {};
  return {
    arquivo: referenciaBinaria(typeof origem.path === 'string' ? origem.path : ''),
    nome: typeof origem.name === 'string' ? origem.name : '',
    pages: Number.isFinite(Number(origem.pages)) ? Number(origem.pages) : 0,
  };
}

function normalizarRefPending(ref) {
  const origem = ref && typeof ref === 'object' ? ref : {};
  return {
    arquivo: referenciaBinaria(typeof origem.path === 'string' ? origem.path : ''),
    page: Number.isFinite(Number(origem.page)) ? Number(origem.page) : 0,
  };
}

function normalizarItemPending(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
  const saida = {...item};
  if (Array.isArray(item.refs)) saida.refs = item.refs.map(normalizarRefPending);
  if (Array.isArray(item.pdfs)) saida.pdfs = item.pdfs.map(normalizarPdfPending);
  if (Array.isArray(item.notebooks)) saida.notebooks = item.notebooks.map(normalizarNotebookPending);
  return saida;
}

function normalizarEntradaPending(entrada) {
  const origem = entrada && typeof entrada === 'object' ? entrada : {};
  return {
    items: Array.isArray(origem.items) ? origem.items.map(normalizarItemPending) : [],
    attachments: Array.isArray(origem.attachments) ? origem.attachments : [],
    pdfs: Array.isArray(origem.pdfs) ? origem.pdfs.map(normalizarPdfPending) : [],
    notebooks: Array.isArray(origem.notebooks) ? origem.notebooks.map(normalizarNotebookPending) : [],
    held: origem.held === true,
  };
}

/** `pending.json` (raiz nos dois layouts): a chave é o caminho da sessão, então sai da projeção. */
export function projetarPending(raiz) {
  const bruto = lerJson(path.join(raiz, 'pending.json'));
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return null;
  const entradas = Object.entries(bruto).filter(([chave]) => chave !== '__proto__')
    .map(([, valor]) => normalizarEntradaPending(valor));
  if (!entradas.length) return null;
  return ordenarRegistros(entradas);
}

function listarArquivosBinarios(raiz, extensao) {
  const encontrados = [];
  const pilha = [raiz];
  while (pilha.length) {
    const atual = pilha.pop();
    let entradas = [];
    try { entradas = readdirSync(atual, {withFileTypes: true}); } catch { continue; }
    for (const entrada of entradas) {
      const abs = path.join(atual, entrada.name);
      if (entrada.isDirectory()) pilha.push(abs);
      else if (entrada.isFile() && entrada.name.toLowerCase().endsWith(extensao)) {
        encontrados.push({nome: entrada.name, sha256: hashArquivo(abs)});
      }
    }
  }
  return encontrados.sort((a, b) => a.nome.localeCompare(b.nome) || String(a.sha256).localeCompare(String(b.sha256)));
}

export function projetarArquivosXopp(raiz) {
  return listarArquivosBinarios(raiz, '.xopp');
}

export function projetarArquivosPdf(raiz) {
  return listarArquivosBinarios(raiz, '.pdf');
}

function normalizarCartao(cartao) {
  if (!cartao || typeof cartao !== 'object' || Array.isArray(cartao)) return cartao;
  const {session: _session, ...resto} = cartao;
  return resto;
}

function ordenarCartoes(cartoes) {
  return cartoes.map(normalizarCartao).sort((a, b) => textoEstavel(a).localeCompare(textoEstavel(b)));
}

function cartoesDe(bruto) {
  if (Array.isArray(bruto)) return bruto;
  if (bruto && typeof bruto === 'object' && Array.isArray(bruto.cards)) return bruto.cards;
  return [];
}

/** Fiel: um arquivo por sessão em `cards/<hash>.json` (legado: `cards.json` na raiz). */
export function projetarCardsFiel(raiz) {
  const dir = path.join(raiz, 'cards');
  let cartoes = [];
  if (existsSync(dir) && statSync(dir).isDirectory()) {
    for (const entrada of readdirSync(dir, {withFileTypes: true}).filter((e) => e.isFile() && e.name.endsWith('.json')).sort((a, b) => a.name.localeCompare(b.name))) {
      cartoes.push(...cartoesDe(lerJson(path.join(dir, entrada.name))));
    }
  } else {
    cartoes = cartoesDe(lerJson(path.join(raiz, 'cards.json')));
  }
  return cartoes.length ? ordenarCartoes(cartoes) : null;
}

/** Porte: `estudo/cards.json` com `sessions[chave].cards` (ou `cards`/array legado). */
export function projetarCardsPorte(raiz) {
  const bruto = lerJson(path.join(raiz, 'estudo', 'cards.json'));
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return null;
  let cartoes = [];
  if (bruto.sessions && typeof bruto.sessions === 'object' && !Array.isArray(bruto.sessions)) {
    for (const entrada of Object.values(bruto.sessions)) cartoes.push(...cartoesDe(entrada));
  } else {
    cartoes = cartoesDe(bruto);
  }
  return cartoes.length ? ordenarCartoes(cartoes) : null;
}

function itensChatLibrary(bruto) {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return null;
  const itens = bruto.items;
  if (!itens || typeof itens !== 'object' || Array.isArray(itens)) return null;
  const valores = Object.values(itens).map((item) => {
    const origem = item && typeof item === 'object' ? item : {};
    return {title: typeof origem.title === 'string' ? origem.title : '', topic: typeof origem.topic === 'string' ? origem.topic : '', favorite: origem.favorite === true};
  });
  return valores.length ? valores.sort((a, b) => textoEstavel(a).localeCompare(textoEstavel(b))) : null;
}

/** `chat-library.json` (raiz na fiel, `estudo/` no porte): chave é sessão, então só os rótulos canônicos entram. */
export function projetarChatLibraryFiel(raiz) {
  return itensChatLibrary(lerJson(path.join(raiz, 'chat-library.json')));
}

export function projetarChatLibraryPorte(raiz) {
  return itensChatLibrary(lerJson(path.join(raiz, 'estudo', 'chat-library.json')));
}

/** Cofre de matérias: pastas de `<vaultPath>/Courses` com `_state.md`, o mesmo
 *  critério da descoberta fiel (`desk/courses.cjs:25-52`, `isCourseFolder` +
 *  `existsSync`; symlink é seguido pelo `statSync`). Só nome relativo e sha256
 *  do `_state.md` entram — o caminho absoluto da base isolada é volátil — e
 *  a lista sai ordenada pelo nome; sem `vaultPath`/`Courses`/pastas, `null`. */
export function projetarCofreCursos(config) {
  const vaultPath = typeof config?.vaultPath === 'string' ? config.vaultPath.trim() : '';
  if (!vaultPath) return null;
  const raiz = path.join(vaultPath, 'Courses');
  let nomes = [];
  try {
    if (!existsSync(raiz) || !statSync(raiz).isDirectory()) return null;
    nomes = readdirSync(raiz).sort();
  } catch { return null; }
  const cursos = [];
  for (const nome of nomes) {
    const pasta = path.join(raiz, nome);
    try {
      if (!statSync(pasta).isDirectory()) continue;
    } catch { continue; }
    const estado = path.join(pasta, '_state.md');
    let sha = null;
    try {
      if (!statSync(estado).isFile()) continue;
      sha = hashArquivo(estado);
    } catch { continue; }
    cursos.push({id: nome, estado: {caminho: '_state.md', sha256: sha}});
  }
  return cursos.length ? cursos : null;
}

/** Campos voláteis por processo (ids/tempos/paths de layout) fora da forma canônica. */
export const CAMPOS_VOLATEIS_POR_PROCESSO = Object.freeze({
  /* fiel free-workspace-record.cjs:151-177; porte livre-metodos.mjs:32-38/52-73.
     `nativePath`/`rev`/`updatedAt` do workspace ficam em CAMPOS_DE_BOOT (boot fiel free-boot-recovery.cjs:26-27). */
  free: Object.freeze(['workspaces[].createdAt', 'workspaces[].materials[].id', 'workspaces[].materials[].addedAt',
    'workspaces[].materials[].path', 'workspaces[].promotion.token', 'workspaces[].promotion.at',
    'workspaces[].promotion.folderPath', 'workspaces[].promotion.parentDir', 'workspaces[].promotion.stagingPath',
    'workspaces[].layout.nativePath']),
  /* fiel activity-store.cjs:6-11/477-510; porte cartao-atividades-shim.mjs:259-292. */
  activities: Object.freeze(['items[].createdAt', 'items[].conversationId', 'items[].scopeRef', 'items[].courseId',
    'states.*.updatedAt', 'índice: conversationId/portableId/nome do diretório']),
  /* fiel sidechat-store.cjs:81-114/197; porte sidechat-shim.mjs:25/255-282. */
  sidechats: Object.freeze(['descriptors[].createdAt', 'descriptors[].updatedAt', 'descriptors[].delivery.id',
    'descriptors[].delivery.at', 'descriptors[].context.at', 'descriptors[].mainSession',
    'descriptors[].context.mainSession', 'descriptors[].nativePath/claude', 'descriptors[].session',
    'descriptors[].messages[].id/uuid/timestamp', 'index/mapping: chaves de sessão principal']),
  /* fiel src/agents/conversations.cjs:66-96/230-247 + conversation-turn.cjs:30/86;
     porte shim-boot.mjs:5059-5082 / apoio-shim.mjs:490-509. */
  conversations: Object.freeze(['descriptors[].id (uuid do arquivo)', 'descriptors[].nativeSessionId',
    'descriptors[].started', 'descriptors[].delivery.id', 'descriptors[].nativeTurns[].messageId',
    'descriptors[].turnMarks[].at', 'descriptors[].handoff.createdAt', 'descriptors[].origin.session (caminho)',
    'porte: session id/path/label/instruida/serverId/legadoRaiz']),
  ggb: Object.freeze([]),
  mesaBackup: Object.freeze([]),
});
const texto = (v) => (typeof v === 'string' ? v : ''), obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const lista = (v) => (Array.isArray(v) ? v : []), numero = (v, p = 0) => (v !== undefined && v !== null && Number.isFinite(Number(v)) ? Number(v) : p);
/** `ggb/<id>.b64` (fiel ggb-cache.cjs:7-35; porte estado.json `ggbBase64`). */
export function projetarGgbFiel(raiz) {
  const dir = path.join(raiz, 'ggb');
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return null;
  const achados = [];
  for (const e of readdirSync(dir, {withFileTypes: true}).filter((x) => x.isFile() && x.name.endsWith('.b64')).sort((a, b) => a.name.localeCompare(b.name))) {
    const b64 = readFileSync(path.join(dir, e.name), 'utf8').trim();
    if (b64) achados.push({id: e.name.slice(0, -4), b64});
  }
  return achados.length ? achados : null;
}
/** Porte: mesmo cache da fiel em `ggb/<id>.b64` (ggb-cache.mjs:4/97; ggb_cache.rs:14). */
export function projetarGgbPorte(raiz) {
  return projetarGgbFiel(raiz);
}
/** @param {string} raiz @param {string} [ignorar] subpasta da outra versão, que esta não olha */
function digestPastaBackup(raiz, ignorar = '') {
  if (typeof raiz !== 'string' || raiz === '' || !existsSync(raiz) || !statSync(raiz).isDirectory()) return null;
  const arquivos = [];
  const pilha = [raiz];
  while (pilha.length) {
    const atual = pilha.pop();
    let entradas = [];
    try { entradas = readdirSync(atual, {withFileTypes: true}); } catch { continue; }
    for (const entrada of entradas.sort((a, b) => a.name.localeCompare(b.name))) {
      const abs = path.join(atual, entrada.name);
      if (entrada.isDirectory()) { if (!(ignorar && atual === raiz && entrada.name === ignorar)) pilha.push(abs); }
      else if (entrada.isFile()) arquivos.push(path.relative(raiz, abs).split(path.sep).join('/'));
    }
  }
  const lista = arquivos.sort().map((rel) => ({caminho: rel, sha256: hashArquivo(path.join(raiz, ...rel.split('/')))}));
  return createHash('sha256').update(textoEstavel(lista), 'utf8').digest('hex');
}
/** Pasta do porte dentro do destino do backup (`copia.rs`, `PASTA_DA_NOVA`). */
export const PASTA_BACKUP_PORTE = 'Summa Nativo';
/** `mesa-backup.json` na raiz dos dois layouts (backup-config.cjs:12; copia.rs:861-884).
 *  O caminho absoluto do destino é volátil da base isolada: a projeção guarda só o
 *  nome da pasta (`<destino:...>`) e o sha256 canônico dos arquivos do destino
 *  (relativos + sha256), para o par conferir a semente sem caminho absoluto. O
 *  porte guarda o mesmo conteúdo na subpasta dele (`subpasta`). */
export function projetarMesaBackup(raiz, subpasta = '') {
  const bruto = lerJson(path.join(raiz, 'mesa-backup.json'));
  if (bruto === null || bruto === undefined) return null;
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return bruto;
  const destino = typeof bruto.destination === 'string' && bruto.destination ? path.resolve(bruto.destination) : '';
  if (!destino) return bruto;
  const guarda = existsSync(path.join(destino, subpasta)) ? path.join(destino, subpasta) : destino;
  return {...bruto, destination: `<destino:${path.basename(destino)}>`, destinoConteudo: digestPastaBackup(guarda, guarda === destino ? PASTA_BACKUP_PORTE : '')};
}
function normalizarOrigem(origem) {
  if (origem == null) return 'mesa';
  if (typeof origem === 'string') return origem;
  const o = obj(origem);
  return {engine: texto(o.engine), session: path.basename(texto(o.session))};
}
function normalizarConversa(bruto, turno) {
  const r = obj(bruto), t = obj(turno);
  const entregaBruta = t.delivery !== undefined ? t.delivery : r.delivery;
  const marks = lista(r.turnMarks).map((m) => ({turnKey: texto(obj(m).turnKey), state: texto(obj(m).state), text: texto(obj(m).text)}));
  const mensagens = [...lista(r.messages), ...lista(t.pendingMessages)], turns = Array.isArray(t.nativeTurns) ? t.nativeTurns : r.nativeTurns;
  return {
    engine: texto(r.engine), preview: texto(r.preview), model: texto(r.model), effort: texto(r.effort),
    nativeEstablished: typeof t.nativeEstablished === 'boolean' ? t.nativeEstablished : r.nativeEstablished === true,
    messages: mensagens.length ? mensagens : null, importedTranscript: texto(r.importedTranscript),
    importedPrefixLength: Number.isInteger(r.importedPrefixLength) ? r.importedPrefixLength : 0, origin: normalizarOrigem(r.origin),
    handoff: r.handoff && typeof r.handoff === 'object' ? {kind: texto(r.handoff.kind), bytes: numero(r.handoff.bytes)} : null,
    delivery: entregaBruta && typeof entregaBruta === 'object' ? {status: texto(entregaBruta.status)} : null,
    nativeTurns: Array.isArray(turns) && turns.length ? turns.map((item) => ({user: texto(obj(item).user)})) : null, turnMarks: marks.length ? marks : null,
  };
}
const chaveConversa = (c) => textoEstavel({...c, delivery: null, messages: null, nativeEstablished: false, nativeTurns: null});
const ordenarConversas = (conversas) => conversas.sort((a, b) => chaveConversa(a).localeCompare(chaveConversa(b)));
/** Fiel: `conversations/<engine>-<uuid>.json` + `.turn` (conversation-turn.cjs:30/86). */
export function projetarConversasFiel(raiz) {
  const dir = path.join(raiz, 'conversations');
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return null;
  const re = /^(claude|opencode)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json$/;
  const conversas = [];
  for (const e of readdirSync(dir, {withFileTypes: true}).filter((x) => x.isFile() && re.test(x.name)).sort((a, b) => a.name.localeCompare(b.name))) {
    const bruto = lerJson(path.join(dir, e.name));
    if (!bruto || bruto.__ilegivel === true || typeof bruto !== 'object') continue;
    const turno = lerJson(path.join(dir, `${e.name}.turn`));
    conversas.push(normalizarConversa(bruto, turno && turno.__ilegivel !== true ? turno : null));
  }
  return conversas.length ? ordenarConversas(conversas) : null;
}
/** Porte: mesma loja da fiel em `conversations/<engine>-<uuid>.json` + `.turn` (loja-conversa.mjs:451; turno-sidecar.mjs:169). */
export function projetarConversasPorte(raiz) {
  return projetarConversasFiel(raiz);
}
const ID_GERADO = /^(?:msg_[A-Za-z0-9_-]+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
function normalizarMensagemLateral(mensagem) {
  if (!mensagem || typeof mensagem !== 'object' || Array.isArray(mensagem)) return mensagem;
  const saida = {...mensagem};
  if (typeof saida.id === 'string' && ID_GERADO.test(saida.id)) saida.id = '<id>';
  if (typeof saida.uuid === 'string' && ID_GERADO.test(saida.uuid)) saida.uuid = '<uuid>';
  if (typeof saida.timestamp === 'number' && Number.isFinite(saida.timestamp) && saida.timestamp > 0) saida.timestamp = '<timestamp>';
  return saida;
}
function normalizarLateral(bruto, idChave) {
  const d = obj(bruto), c = d.context && typeof d.context === 'object' ? obj(d.context) : null;
  return {
    id: texto(d.id || idChave), engine: texto(d.engine), courseId: texto(d.courseId), draft: texto(d.draft),
    messages: lista(d.messages).map(normalizarMensagemLateral), delivery: d.delivery && typeof d.delivery === 'object' ? {status: texto(d.delivery.status)} : null,
    context: c ? {refs: lista(c.refs).map((ref) => ({page: numero(obj(ref).page, 1), arquivo: referenciaBinaria(texto(obj(ref).path))})),
      study: normalizarEstudo(c.study), digest: texto(c.digest), key: texto(c.key)} : null,
    contextDeliveredKey: texto(d.contextDeliveredKey),
  };
}
function indiceLateral(bruto) {
  const ids = [...new Set(Object.values(obj(obj(bruto).mapping)).filter((v) => typeof v === 'string' && v))].sort();
  return ids.length ? ids : null;
}
const montarLateral = (descritores, indice) => (descritores.length || indice ? {descritores: ordenarRegistros(descritores), indice} : null);
/** Fiel: `sidechats/index.json` + `sidechats/sc-*.json` (sidechat-store.cjs:81-114,197). */
export function projetarSidechatsFiel(raiz) {
  const dir = path.join(raiz, 'sidechats');
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return null;
  const descritores = [];
  for (const e of readdirSync(dir, {withFileTypes: true}).filter((x) => x.isFile() && /^sc-.+\.json$/.test(x.name)).sort((a, b) => a.name.localeCompare(b.name))) {
    const bruto = lerJson(path.join(dir, e.name));
    if (bruto && bruto.__ilegivel !== true && typeof bruto === 'object') descritores.push(normalizarLateral(bruto, e.name.slice(0, -5)));
  }
  return montarLateral(descritores, indiceLateral(lerJson(path.join(dir, 'index.json'))));
}
/** Porte: mesma loja da fiel em `sidechats/sc-<uuid>.json` + `sidechats/index.json` (loja-lateral.mjs:136,152; lateral.rs:14). */
export function projetarSidechatsPorte(raiz) {
  return projetarSidechatsFiel(raiz);
}
function normalizarAtividade(item, spec) {
  const o = obj(item), saida = {id: texto(o.id), version: numero(o.version, 1), hash: texto(o.hash),
    generation: Number.isInteger(o.generation) ? o.generation : 1, toolCallId: texto(o.toolCallId), spec: spec ?? null};
  if (typeof o.pieceCallId === 'string' && o.pieceCallId) saida.pieceCallId = o.pieceCallId;
  return saida;
}
function montarAtividades(items, states) {
  if (!items.length) return null;
  const estados = {};
  for (const [chave, valor] of Object.entries(states)) {
    const o = obj(valor), cru = o.state && typeof o.state === 'object' ? obj(o.state) : o;
    estados[chave] = {values: cru.values ?? {}, attempt: cru.attempt ?? null};
  }
  return {items: ordenarRegistros(items), states: estados};
}
/** Fiel: `activities/<sha>/index.json`, `docs/<id>-v<v>.json`, `state.json` (activity-store.cjs:6-11). */
export function projetarActivitiesFiel(raiz) {
  const dir = path.join(raiz, 'activities');
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return null;
  const items = [], states = {};
  for (const sub of readdirSync(dir, {withFileTypes: true}).filter((e) => e.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    const pasta = path.join(dir, sub.name);
    const indice = obj(lerJson(path.join(pasta, 'index.json'))), mapa = obj(obj(lerJson(path.join(pasta, 'state.json'))).items);
    for (const itemBruto of lista(indice.items)) {
      const item = obj(itemBruto), versao = numero(item.version, 1);
      const doc = lerJson(path.join(pasta, 'docs', `${texto(item.id)}-v${versao}.json`));
      const spec = doc && doc.__ilegivel !== true && doc.hash === item.hash ? doc.spec : null;
      items.push(normalizarAtividade(item, spec));
      const chave = `${texto(item.id)}@${versao}@${texto(item.hash)}`;
      if (Object.hasOwn(mapa, chave)) states[chave] = mapa[chave];
    }
  }
  return montarAtividades(items, states);
}
/** Porte: mesma loja da fiel em `activities/<sha256(identidade)[0:24]>/{index.json,docs,state.json}` (cartao-atividades-shim.mjs:618-626; atividade_loja.rs:1-5). */
export function projetarActivitiesPorte(raiz) {
  return projetarActivitiesFiel(raiz);
}
function normalizarWorkspaceLivre(bruto, idChave) {
  const w = obj(bruto), p = w.promotion && typeof w.promotion === 'object' && !Array.isArray(w.promotion) ? obj(w.promotion) : null;
  return {id: texto(w.id || idChave), title: texto(w.title), draft: texto(w.draft),
    materials: ordenarRegistros(lista(w.materials).map((m) => { const o = obj(m); return {name: texto(o.name), kind: texto(o.kind),
      bytes: numero(o.bytes), sha256: texto(o.sha256), arquivo: referenciaBinaria(texto(o.path))}; })),
    pdfDraft: w.pdfDraft ?? null,
    promotion: p ? {status: texto(p.status), folderName: texto(p.folderName), courseId: texto(p.courseId), courseName: texto(p.courseName),
      materials: lista(p.materials).map((m) => { const o = obj(m); return {name: texto(o.name), bytes: numero(o.bytes), sha256: texto(o.sha256)}; })} : null,
    nativePath: texto(w.nativePath), rev: numero(w.rev), updatedAt: texto(w.updatedAt)};
}
function normalizarLayoutLivre(entrada) {
  const e = obj(entrada), rotations = {};
  for (const [caminho, valor] of Object.entries(obj(e.pdfRotations))) rotations[path.basename(caminho)] = valor;
  return {engine: texto(e.engine) || 'opencode', draft: texto(e.draft), study: normalizarEstudo(e.study === undefined ? {} : e.study),
    pdfs: normalizarPdfs(e.pdfs), pdfRotations: rotations, referenceVisible: e.referenceVisible !== false,
    chatWidth: numero(e.chatWidth, 390), calcHeight: numero(e.calcHeight, 220), pdfSplit: numero(e.pdfSplit, 0.5),
    ggbBase64: texto(e.ggbBase64)};
}
function montarFree(workspacesBrutos, sessoesBrutas, activeId) {
  const workspaces = obj(workspacesBrutos), sessoes = obj(sessoesBrutas);
  const ids = [...new Set([...Object.keys(workspaces), ...Object.keys(sessoes)])].sort();
  if (!ids.length) return null;
  return {activeId: texto(activeId), workspaces: ids.map((id) => ({...normalizarWorkspaceLivre(workspaces[id], id), layout: normalizarLayoutLivre(sessoes[id])}))};
}
/** Fiel: `free/<id>/workspace.json` + `desk.json` `free` (free-workspace-record.cjs:16-18/100-105/198). */
export function projetarFreeFiel(raiz, desk) {
  const dir = path.join(raiz, 'free'), workspaces = {};
  if (existsSync(dir) && statSync(dir).isDirectory()) {
    for (const e of readdirSync(dir, {withFileTypes: true}).filter((x) => x.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
      const bruto = lerJson(path.join(dir, e.name, 'workspace.json'));
      if (bruto && bruto.__ilegivel !== true && typeof bruto === 'object') workspaces[e.name] = bruto;
    }
  }
  const free = obj(desk?.free);
  return montarFree(workspaces, free.sessions, free.activeId);
}
/** Porte: `estado.json` `free` {activeId, sessions, workspaces} (livre-metodos.mjs:32-38). */
export function projetarFreePorte(estado) {
  const free = obj(estado?.free);
  return montarFree(free.workspaces, free.sessions, free.activeId);
}
