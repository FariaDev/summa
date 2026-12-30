// @ts-check
/* Aba Livre do porte Tauri (B.11 fatia 19): espelho em JS dos hosts fiéis
   `free-workspaces.cjs` + `free-workspace-record.cjs` + `free-workspace-store.cjs`
   + `free-workspace-materials.cjs` + `free-session-host.cjs` + parte de
   `free-host.cjs` da 1.5.3, no padrão dos outros shims irmãos (passividade,
   livros): funções puras exportadas para os testes de Node e a fábrica
   `criarLivre(deps)` com I/O injetado. Embutido no bloco clássico da casca
   por `scripts/gerar-shim-casca.mjs`; nunca toca `casca-real/src/`.
   Transplante fiel ≠ transplante de disco: na 1.5.3 cada sessão livre tem
   `<runtime>/free/<id>/workspace.json` + `materials/*.pdf`; no porte os
   registros moram no `free` do `estado.json` isolado (mesma escrita única
   do shim) e os bytes dos materiais vão para o MESMO desenho
   `<casca>/free/<id>/materials/` pelos comandos Rust `casca_free_material_*`
   (DECISÃO B.11-f19-D1 no RESULTADO da fatia). Os tetos e a sequência de
   nomes vêm do núcleo Bend `freeworkspaces` publicado em
   `globalThis.__summaB7.nucleos` (o mesmo artefato do host fiel), com
   espelho literal como fallback pré-publicação — o padrão de passividade. */
import {draftModel} from './src/materials/model.mjs';

const ID_LIVRE = 'mesa-free';
const PREFIXO_TOKEN_LIVRE = 'free-session:';
const MAX_BYTES_MATERIAL_LIVRE = 64 * 1024 * 1024;
const MAX_TENTATIVAS_NOME_LIVRE = 500;
const VERSAO_REGISTRO_LIVRE = 2;
const RE_SHA256_LIVRE = /^[a-f0-9]{64}$/i;
const RE_NOME_RESERVADO_LIVRE = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/* Espelho literal dos tetos do núcleo (prova: tests/casca-b11-fatia19.test.mjs
   compara contra o artefato gerado de verdade). */
const ESPELHO_LIVRE = {
  maxTitle: 120, maxName: 240, maxDraftChars: 262144, maxMaterials: 200, maxSlug: 60,
  freeCourseId: ID_LIVRE, freeCourseName: 'Livre', defaultTitle: 'Sessão livre',
};

/** Erro com o código estável do host fiel (`FreeWorkspaceError.code`). */
class ErroLivre extends Error {
  /**
   * @param {string} codigo @param {string} mensagem
   */
  constructor(codigo, mensagem) {
    super(mensagem);
    this.name = 'ErroLivre';
    this.code = codigo;
  }
}

/**
 * Mensagem-cabo de uma chave `err.freews.*`, como o `message()` da 1.5.3
 * (`desk/src/i18n.mjs:103-132`): U+E000 + chave, traduzida na tela por `text()`.
 * Numa linha de log com prefixo a chave fica crua, como na 1.5.3.
 * @param {string} chave @returns {string}
 */
function mensagemLivre(chave) {
  return `\uE000${chave}`;
}

/**
 * O núcleo Bend publicado pelo renderer, ou o espelho literal antes dele
 * (o shim clássico roda antes dos módulos; o padrão é o de passividade).
 * @returns {any}
 */
function nucleoLivre() {
  const publicado = globalThis.__summaB7?.nucleos?.freeworkspaces;
  return publicado && typeof publicado.candidateName === 'function' ? publicado : ESPELHO_LIVRE;
}

/** @param {(n: any) => number} fn @returns {number} */
function tetoDoNucleo(fn) {
  return Number(fn());
}

/** Teto corrente do núcleo (ou do espelho): título do workspace. @returns {number} */
function tetoTituloLivre() {
  const nucleo = nucleoLivre();
  return typeof nucleo.maxTitle === 'function' ? tetoDoNucleo(nucleo.maxTitle) : ESPELHO_LIVRE.maxTitle;
}

/** Teto corrente do núcleo (ou do espelho): nome de material/pasta. @returns {number} */
function tetoNomeLivre() {
  const nucleo = nucleoLivre();
  return typeof nucleo.maxName === 'function' ? tetoDoNucleo(nucleo.maxName) : ESPELHO_LIVRE.maxName;
}

/** Teto corrente do núcleo (ou do espelho): rascunho. @returns {number} */
function tetoRascunhoLivre() {
  const nucleo = nucleoLivre();
  return typeof nucleo.maxDraftChars === 'function' ? tetoDoNucleo(nucleo.maxDraftChars) : ESPELHO_LIVRE.maxDraftChars;
}

/** Teto corrente do núcleo (ou do espelho): materiais por sessão. @returns {number} */
function tetoMateriaisLivre() {
  const nucleo = nucleoLivre();
  return typeof nucleo.maxMaterials === 'function' ? tetoDoNucleo(nucleo.maxMaterials) : ESPELHO_LIVRE.maxMaterials;
}

/** Teto corrente do núcleo (ou do espelho): slug de pasta. @returns {number} */
function tetoSlugLivre() {
  const nucleo = nucleoLivre();
  return typeof nucleo.maxSlug === 'function' ? tetoDoNucleo(nucleo.maxSlug) : ESPELHO_LIVRE.maxSlug;
}

/** O título padrão da sessão livre nova (`defaultTitle` do núcleo). @returns {string} */
function tituloPadraoLivre() {
  const nucleo = nucleoLivre();
  return typeof nucleo.defaultTitle === 'function' ? String(nucleo.defaultTitle()) : ESPELHO_LIVRE.defaultTitle;
}

/**
 * Espelho do `cutDraft` fiel (record.cjs:70): o teto é do núcleo, o corte é
 * do host (`String.take` da Base estoura a pilha em ~10k chars).
 * @param {unknown} texto @returns {string}
 */
function recortarRascunhoLivre(texto) {
  const valor = typeof texto === 'string' ? texto : '';
  const limite = tetoRascunhoLivre();
  return valor.length <= limite ? valor : valor.slice(0, limite);
}

/**
 * Espelho do `fitTitleOr` do núcleo: apara, corta no teto e, vazio, cai no
 * título padrão. O fallback literal repete a mesma regra dos tetos espelho.
 * @param {unknown} bruto @returns {string}
 */
function ajustarTituloLivre(bruto) {
  const nucleo = nucleoLivre();
  if (typeof nucleo.fitTitleOr === 'function') return String(nucleo.fitTitleOr(typeof bruto === 'string' ? bruto : ''));
  const texto = (typeof bruto === 'string' ? bruto : '').trim();
  if (!texto) return tituloPadraoLivre();
  const limite = tetoTituloLivre();
  return texto.length <= limite ? texto : texto.slice(0, limite);
}

/**
 * Nome candidato da sequência fiel (`candidateName(stem, ext, tentativa)` do
 * núcleo: tentativa 0 é `stem+ext`, as demais ganham `-2`, `-3`, …).
 * @param {string} stem @param {string} ext @param {number} tentativa @returns {string}
 */
function nomeCandidatoLivre(stem, ext, tentativa) {
  const nucleo = nucleoLivre();
  if (typeof nucleo.candidateName === 'function') return String(nucleo.candidateName(stem, ext, tentativa));
  const n = Number.isFinite(Number(tentativa)) && Number(tentativa) > 0 ? Math.trunc(Number(tentativa)) : 0;
  return n === 0 ? `${stem}${ext}` : `${stem}-${n + 1}${ext}`;
}

/**
 * Espelho do `sanitizeStem` fiel (record.cjs:241): NFC, sem controles nem
 * separadores, sem bordas de `.`/espaço, prefixo `_` nos nomes reservados
 * do Windows e corte em `maxName - 4`.
 * @param {unknown} bruto @param {string} [fallback] @returns {string}
 */
function stemSeguroLivre(bruto, fallback = 'Material') {
  let texto = String(bruto ?? '')
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex -- tirar caracteres de controle é o propósito
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[/\\:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\-\s]+/, '')
    .replace(/[.\-\s]+$/, '');
  if (RE_NOME_RESERVADO_LIVRE.test(texto)) texto = `_${texto}`;
  const limite = Math.max(1, tetoNomeLivre() - 4);
  if (texto.length > limite) texto = texto.slice(0, limite).replace(/[.\-\s]+$/, '');
  return texto || fallback;
}

/**
 * Espelho do `folderSlug` fiel (record.cjs:255): como o stem, mas com `-`
 * no lugar de espaços e corte em `maxSlug - 4`; vazio cai em `Nova matéria`.
 * @param {unknown} bruto @returns {string}
 */
function slugPastaLivre(bruto) {
  let texto = String(bruto ?? '')
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex -- tirar caracteres de controle é o propósito
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[/\\:*?"<>|]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.\-\s]+/, '')
    .replace(/[.\-\s]+$/, '');
  if (RE_NOME_RESERVADO_LIVRE.test(texto)) texto = `_${texto}`;
  const limite = Math.max(1, tetoSlugLivre() - 4);
  if (texto.length > limite) texto = texto.slice(0, limite).replace(/[.\-\s]+$/, '');
  return texto || 'Nova matéria';
}

/** @param {unknown} valor @returns {boolean} texto presente dentro do teto de caminho */
function textoCurtoLivre(valor) {
  return typeof valor === 'string' && valor.length > 0 && valor.length <= 4096;
}

/** @param {unknown} valor @returns {number} inteiro >= 0 truncado, ou 0 */
function inteiroLivre(valor) {
  const numero = Number(valor);
  return Number.isFinite(numero) && numero > 0 ? Math.trunc(numero) : 0;
}

/**
 * Caminho nativo aceito pelo porte: absoluto no POSIX (`/x`), em unidade do
 * Windows (`C:\x` ou `C:/x`) ou UNC (`\\servidor\share\x`) — o mesmo critério
 * do `path.isAbsolute` da 1.5.3 (`free-workspace-record.cjs:41,48`) —, o
 * token `free-session:<id>` (o formato que o próprio host fiel aceita para
 * abrir a sessão) ou o caminho da loja do tutor fake (`tutor/ses_local_N`).
 * Sem controles e dentro do teto; `''`/null/undefined é ausência.
 * @param {unknown} bruto @param {string} codigo @returns {string}
 */
function caminhoNativoLivre(bruto, codigo) {
  if (bruto === null || bruto === undefined || bruto === '') return '';
  if (typeof bruto !== 'string' || !textoCurtoLivre(bruto) || /[\u0000\r\n]/.test(bruto)) {
    throw new ErroLivre(codigo, 'caminho nativo da sessão inválido');
  }
  const absoluto = bruto.startsWith('/')
    || /^[a-zA-Z]:[\\/]/.test(bruto)
    || /^\\\\[^\\/]+[\\/][^\\/]+/.test(bruto);
  const token = bruto.startsWith(PREFIXO_TOKEN_LIVRE) && bruto.length > PREFIXO_TOKEN_LIVRE.length;
  const lojaTutor = bruto.startsWith('tutor/');
  if (!absoluto && !token && !lojaTutor) throw new ErroLivre(codigo, 'caminho nativo da sessão inválido');
  return bruto;
}

/**
 * Espelho do `normalizeMaterial` fiel (record.cjs:106): material sem id,
 * nome, caminho ou tipo é corrupção; o caminho aqui é gerenciado pelo Rust
 * (absoluto dentro da casca) ou herdado de um estado editado à mão — texto
 * não vazio sem controles vale, como no caminho nativo.
 * @param {unknown} bruto @param {() => string} agora @returns {Record<string, any>}
 */
function normalizarMaterialLivre(bruto, agora) {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) {
    throw new ErroLivre('CORRUPT', 'material inválido no workspace.json');
  }
  const cru = /** @type {Record<string, any>} */ (bruto);
  const entrada = {
    id: textoCurtoLivre(cru.id) && String(cru.id).length <= 128 ? cru.id : '',
    name: typeof cru.name === 'string' && cru.name.length > 0 && cru.name.length <= tetoNomeLivre() ? cru.name : '',
    path: typeof cru.path === 'string' && cru.path.length > 0 && !/[\u0000\r\n]/.test(cru.path) ? cru.path : '',
    /* O porte gravou PDF gerado como 'pdf' até 22/12/2026: recusar aqui
       descartava a sessão inteira ao reabrir o app. */
    kind: cru.kind === 'generated' || cru.kind === 'pdf' ? 'generated' : cru.kind === 'imported' ? 'imported' : '',
    bytes: inteiroLivre(cru.bytes),
    sha256: typeof cru.sha256 === 'string' && RE_SHA256_LIVRE.test(cru.sha256) ? cru.sha256.toLowerCase() : '',
    addedAt: textoCurtoLivre(cru.addedAt) && String(cru.addedAt).length <= 64 ? cru.addedAt : agora(),
  };
  if (!entrada.id || !entrada.name || !entrada.path || !entrada.kind) {
    throw new ErroLivre('CORRUPT', 'material inválido no workspace.json');
  }
  return entrada;
}

/**
 * Espelho do `normalizeStaged` fiel (record.cjs:141): o plano de promoção
 * guardado num estado editado à mão sobrevive à leitura; sem nome, some.
 * @param {unknown} bruto @returns {{name: string, bytes: number, sha256: string} | null}
 */
function normalizarPlanoMaterialLivre(bruto) {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return null;
  const cru = /** @type {Record<string, any>} */ (bruto);
  const nome = typeof cru.name === 'string' && cru.name.length > 0 && cru.name.length <= tetoNomeLivre() ? cru.name : '';
  if (!nome) return null;
  return {
    name: nome,
    bytes: inteiroLivre(cru.bytes),
    sha256: typeof cru.sha256 === 'string' ? cru.sha256.toLowerCase() : '',
  };
}

/**
 * Espelho do `normalizePromotion` fiel (record.cjs:120): status fora da
 * lista, plano sem token/pasta ou preparo sem staging é corrupção.
 * @param {unknown} bruto @param {() => string} agora @returns {Record<string, any> | null}
 */
function normalizarPromocaoLivre(bruto, agora) {
  if (bruto === null || bruto === undefined) return null;
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) {
    throw new ErroLivre('CORRUPT', 'promoção inválida no workspace.json');
  }
  const cru = /** @type {Record<string, any>} */ (bruto);
  const status = cru.status === 'promoted' ? 'promoted' : cru.status === 'prepared' ? 'prepared' : cru.status === 'committing' ? 'committing' : '';
  if (!status) throw new ErroLivre('CORRUPT', 'promoção inválida no workspace.json');
  const plano = {
    status,
    token: textoCurtoLivre(cru.token) && String(cru.token).length <= 128 ? cru.token : '',
    folderName: typeof cru.folderName === 'string' && cru.folderName.length > 0 && cru.folderName.length <= tetoNomeLivre() ? cru.folderName : '',
    folderPath: textoCurtoLivre(cru.folderPath) ? cru.folderPath : '',
    parentDir: textoCurtoLivre(cru.parentDir) ? cru.parentDir : '',
    stagingPath: textoCurtoLivre(cru.stagingPath) ? cru.stagingPath : '',
    materials: Array.isArray(cru.materials) ? cru.materials.map(normalizarPlanoMaterialLivre).filter(Boolean) : [],
    at: textoCurtoLivre(cru.at) && String(cru.at).length <= 64 ? cru.at : agora(),
    courseId: textoCurtoLivre(cru.courseId) && String(cru.courseId).length <= 128 ? cru.courseId : '',
    courseName: typeof cru.courseName === 'string' && cru.courseName.length > 0 && cru.courseName.length <= tetoNomeLivre() ? cru.courseName : '',
  };
  if (!plano.token || !plano.folderName || !plano.folderPath || !plano.parentDir) {
    throw new ErroLivre('CORRUPT', 'promoção inválida no workspace.json');
  }
  if (status !== 'promoted' && !plano.stagingPath) throw new ErroLivre('CORRUPT', 'promoção preparada sem staging');
  return plano;
}

/**
 * Espelho do `normalizePdfDraft` fiel (record.cjs:147): id/título/markdown
 * validados e o restante pelo `materialModel.draftModel` (modelo, opções e
 * origem), como no rascunho do tutor que o produtor de `onTutorMaterial`
 * grava (reabertura 20/12, D30).
 * @param {unknown} bruto @returns {Record<string, any> | null}
 */
function normalizarRascunhoPdfLivre(bruto) {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return null;
  const cru = /** @type {Record<string, any>} */ (bruto);
  const idOk = typeof cru.id === 'string' && cru.id.trim() !== '' && cru.id.length <= 64;
  if (!idOk || typeof cru.title !== 'string' || !cru.title.trim() || cru.title.length > tetoTituloLivre()) return null;
  if (typeof cru.markdown !== 'string' || !cru.markdown.trim() || cru.markdown.length > tetoRascunhoLivre()) return null;
  /* Mesmo `normalizePdfDraft` fiel (`free-workspace-record.cjs:147`):
     modelo, opções e origem normalizados pelo `draftModel`. */
  return {id: cru.id, title: cru.title, markdown: cru.markdown, ...draftModel(cru)};
}

/**
 * Espelho do `normalizeRecord` fiel (record.cjs:151): título ajustado pelo
 * núcleo, rascunho cortado, materiais até o teto sem caminho repetido,
 * promoção conferida e `rev`/datas inteiros. Lança `CORRUPT` como o fiel.
 * @param {unknown} bruto @param {string} sessionId @param {() => string} agora
 * @returns {Record<string, any>}
 */
function normalizarRegistroLivre(bruto, sessionId, agora) {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) {
    throw new ErroLivre('CORRUPT', 'workspace.json ilegível');
  }
  const cru = /** @type {Record<string, any>} */ (bruto);
  if (cru.id !== sessionId) throw new ErroLivre('CORRUPT', 'workspace.json de outra sessão');
  if (typeof cru.title !== 'string') throw new ErroLivre('CORRUPT', 'título inválido no workspace.json');
  /** @type {Record<string, any>[]} */
  const materiais = [];
  const vistos = new Set();
  for (const item of Array.isArray(cru.materials) ? cru.materials : []) {
    if (materiais.length >= tetoMateriaisLivre()) break;
    const entrada = normalizarMaterialLivre(item, agora);
    if (vistos.has(entrada.path)) continue;
    vistos.add(entrada.path);
    materiais.push(entrada);
  }
  const rascunhoPdf = normalizarRascunhoPdfLivre(cru.pdfDraft);
  return {
    version: VERSAO_REGISTRO_LIVRE,
    id: sessionId,
    title: ajustarTituloLivre(cru.title),
    draft: recortarRascunhoLivre(cru.draft),
    nativePath: caminhoNativoLivre(cru.nativePath, 'CORRUPT'),
    materials: materiais,
    ...(rascunhoPdf ? {pdfDraft: rascunhoPdf} : {}),
    promotion: normalizarPromocaoLivre(cru.promotion, agora),
    rev: inteiroLivre(cru.rev),
    createdAt: textoCurtoLivre(cru.createdAt) && String(cru.createdAt).length <= 64 ? cru.createdAt : agora(),
    updatedAt: textoCurtoLivre(cru.updatedAt) && String(cru.updatedAt).length <= 64 ? cru.updatedAt : agora(),
  };
}

/**
 * Espelho do `workspacePayload` fiel (free-workspaces.cjs): a forma que o
 * renderer lê do `initialData` — id fixo da aba, título, materiais e o
 * destino quando promovida.
 * @param {Record<string, any>} registro @returns {Record<string, any>}
 */
function payloadWorkspaceLivre(registro) {
  return {
    kind: 'free',
    id: ID_LIVRE,
    sessionId: registro.id,
    title: registro.title,
    ...(registro.pdfDraft ? {pdfDraft: registro.pdfDraft} : {}),
    materials: (Array.isArray(registro.materials) ? registro.materials : []).map((/** @type {any} */ material) => ({
      id: material.id,
      name: material.name,
      path: material.path,
      kind: material.kind,
    })),
    promotedCourseId: registro.promotion && registro.promotion.status === 'promoted' ? registro.promotion.courseId : '',
  };
}

/**
 * Espelho da ordenação do `listWorkspaces` fiel (store.cjs:68): mais
 * recente primeiro (`updatedAt` desc), desempatando pelo id.
 * @param {Record<string, any>[]} registros @returns {Record<string, any>[]}
 */
function ordenarRegistrosLivres(registros) {
  return [...registros].sort((a, b) =>
    String(b.updatedAt).localeCompare(String(a.updatedAt)) || String(a.id).localeCompare(String(b.id)));
}

export {ErroLivre, ID_LIVRE, MAX_BYTES_MATERIAL_LIVRE, MAX_TENTATIVAS_NOME_LIVRE, PREFIXO_TOKEN_LIVRE, RE_SHA256_LIVRE, VERSAO_REGISTRO_LIVRE, ajustarTituloLivre, caminhoNativoLivre, inteiroLivre, mensagemLivre, nomeCandidatoLivre, normalizarRascunhoPdfLivre, normalizarRegistroLivre, ordenarRegistrosLivres, payloadWorkspaceLivre, recortarRascunhoLivre, slugPastaLivre, stemSeguroLivre, tetoMateriaisLivre, tetoNomeLivre, tetoRascunhoLivre, tetoSlugLivre, tetoTituloLivre, tituloPadraoLivre};
