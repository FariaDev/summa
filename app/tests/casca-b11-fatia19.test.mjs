// B.11 fatia 19: a aba Livre no porte Tauri — espelhos do núcleo
// `freeworkspaces`, normalização do registro, ciclo de sessões da loja,
// importação de PDF com cópia gerenciada e as recusas nomeadas D2/D3.
// Oráculos: o artefato gerado do núcleo Bend e os valores de
// `desk/tests/freeworkspaces-parity.mjs` da 1.5.3 (recon na fatia).
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

import nucleoFiel from '../casca-real/src/generated/freeworkspaces.core.js';
import {
  ErroLivre, ajustarTituloLivre, caminhoNativoLivre, inteiroLivre, nomeCandidatoLivre,
  normalizarRegistroLivre, payloadWorkspaceLivre, recortarRascunhoLivre, slugPastaLivre,
  stemSeguroLivre, tetoMateriaisLivre, tetoNomeLivre, tetoRascunhoLivre, tetoSlugLivre,
  tetoTituloLivre, tituloPadraoLivre,
} from '../casca-real/livre-shim.mjs';
import {criarSessoesLivres} from '../casca-real/livre-metodos.mjs';
import {criarMateriaisLivres} from '../casca-real/livre-materiais.mjs';
import {DESK_PADRAO_CONFIG, normalizarDeskConfig} from '../casca-real/config-shim.mjs';

const RAIZ = join(fileURLToPath(new URL('.', import.meta.url)), '..');

/** Relógio falso crescente: cada chamada avança um segundo. */
function relogioFalsoLivre() {
  let segundo = 0;
  return () => new Date(Date.UTC(2026, 0, 1, 12, 0, segundo++)).toISOString();
}

/** Registro bruto válido no molde do `workspace.json` fiel. */
function registroBrutoLivre(id, patch = {}) {
  return {
    version: 2, id, title: 'Sessão livre', draft: '', nativePath: `tutor/ses_local_${id}`,
    materials: [], promotion: null, rev: 1,
    createdAt: '2026-01-01T12:00:00.000Z', updatedAt: '2026-01-01T12:00:00.000Z',
    ...patch,
  };
}

/** Deps de sessão falsos com a escrita do estado observável. */
function depsSessoesFalsasLivre(sobrescrever = {}) {
  let sequenciaId = 0;
  let ultimoBruto = null;
  const chamadas = [];
  const deps = {
    gravarEstado: async (bruto) => { ultimoBruto = bruto; chamadas.push(bruto); },
    agoraIso: relogioFalsoLivre(),
    novoId: () => `sessao-f19-${++sequenciaId}`,
    novoCaminhoNativo: async (_engine, sessionId) => `free-session:${sessionId}`,
    enginePadrao: () => 'opencode',
    enginesVisiveis: () => ['opencode'],
    registrarReal: () => {},
    registrarChamada: () => {},
    ...sobrescrever,
  };
  return {deps, ultimoBruto: () => ultimoBruto, chamadas};
}

/** A loja de materiais falsa: gravação exclusiva em memória, como o Rust. */
function lojaMateriaisFalsaLivre() {
  const arquivos = new Map();
  const remover = async (caminho) => arquivos.delete(caminho);
  const gravarMaterial = async ({sessaoId, nome, base64}) => {
    const caminho = `/casca-f19/free/${sessaoId}/materials/${nome}`;
    if (arquivos.has(caminho)) {
      throw new Error(`casca_free_material_gravar: material já existe: ${nome}; esperado nome livre.`);
    }
    const bytes = Buffer.from(base64, 'base64');
    arquivos.set(caminho, bytes);
    return {path: caminho, bytes: bytes.length};
  };
  return {arquivos, gravarMaterial, apagarMaterial: remover};
}

/** Deps de material falsos sobre a loja em memória. */
function depsMateriaisFalsosLivre(loja, sobrescrever = {}) {
  return {
    escolherPdf: async () => '/origem/Aula 1.pdf',
    lerBytesPdf: async () => new TextEncoder().encode('%PDF-1.7 conteúdo sintético da fatia 19'),
    codificarB64: (bytes) => Buffer.from(bytes).toString('base64'),
    gravarMaterial: loja.gravarMaterial,
    apagarMaterial: loja.apagarMaterial,
    sha256Hex: async (bytes) => createHash('sha256').update(bytes).digest('hex'),
    novoId: () => 'abcdef0123456789abcdef0123456789',
    agoraIso: relogioFalsoLivre(),
    registrarReal: () => {},
    registrarChamada: () => {},
    /* B.11 D2/D3: padrões mínimos dos fluxos novos (os fluxos completos
       moram em casca-b11-d2d3.test.mjs). */
    gerarPdf: async () => ({ok: true, pdfBase64: Buffer.from('%PDF-1.7 sintético D2').toString('base64'), modelo: 'livre', opcoes: null}),
    escolherPastaPromocao: async () => null,
    resolverCursoSalvar: async () => null,
    listarCursos: async () => [],
    dadosCorrentes: async () => ({stub: 'dados'}),
    aoMaterialLivreGerado: () => {},
    lembrarModeloPdf: async () => {},
    limparRascunhoCurso: async () => {},
    ...sobrescrever,
  };
}

test('f19: tetos e título padrão são os do núcleo Bend publicado', () => {
  assert.equal(tetoTituloLivre(), nucleoFiel.maxTitle());
  assert.equal(tetoNomeLivre(), nucleoFiel.maxName());
  assert.equal(tetoRascunhoLivre(), nucleoFiel.maxDraftChars());
  assert.equal(tetoMateriaisLivre(), nucleoFiel.maxMaterials());
  assert.equal(tetoSlugLivre(), nucleoFiel.maxSlug());
  assert.equal(tituloPadraoLivre(), nucleoFiel.defaultTitle());
  assert.equal(tetoTituloLivre(), 120);
  assert.equal(tetoNomeLivre(), 240);
  assert.equal(tetoRascunhoLivre(), 262144);
  assert.equal(tetoMateriaisLivre(), 200);
});

test('f19: nome candidato e título ajustado repetem o núcleo tentativa a tentativa', () => {
  for (const [stem, ext, tentativa] of [['a', 'x', 0], ['a', 'x', 1], ['a-2', 'x', 0], ['Aula 1', '.pdf', 0], ['Aula 1', '.pdf', 1], ['Aula 1', '.pdf', 4], ['', '.pdf', 0]]) {
    assert.equal(nomeCandidatoLivre(stem, ext, tentativa), nucleoFiel.candidateName(stem, ext, tentativa), `${stem}/${ext}/${tentativa}`);
  }
  assert.equal(nomeCandidatoLivre('a', '.pdf', 0), 'a.pdf');
  assert.equal(nomeCandidatoLivre('a', '.pdf', 1), 'a-2.pdf');
  assert.equal(ajustarTituloLivre('  Sistema solar  '), nucleoFiel.fitTitleOr('  Sistema solar  '));
  assert.equal(ajustarTituloLivre(''), nucleoFiel.fitTitleOr(''));
  assert.equal(ajustarTituloLivre('x'.repeat(121)), nucleoFiel.fitTitleOr('x'.repeat(121)));
  assert.equal(ajustarTituloLivre(null), 'Sessão livre');
});

test('f19: com o núcleo publicado em __summaB7 os espelhos seguem o artefato', () => {
  globalThis.__summaB7 = {nucleos: {freeworkspaces: nucleoFiel}};
  try {
    assert.equal(nomeCandidatoLivre('a', '.pdf', 2), 'a-3.pdf');
    assert.equal(ajustarTituloLivre('  Óptica '), 'Óptica');
    assert.equal(recortarRascunhoLivre('y'.repeat(300000)).length, 262144);
  } finally {
    delete globalThis.__summaB7;
  }
  assert.equal(recortarRascunhoLivre('y'.repeat(300000)).length, 262144);
  assert.equal(recortarRascunhoLivre(null), '');
});

test('f19: stem e slug seguem os oráculos da paridade fiel', () => {
  assert.equal(stemSeguroLivre('  Aula   1: Circunferência/retas?.pdf '), 'Aula 1- Circunferência-retas-.pdf');
  assert.equal(stemSeguroLivre('con'), '_con');
  assert.equal(stemSeguroLivre('...'), 'Material');
  assert.equal(slugPastaLivre('  Geometria: Ângulos & Triângulos! '), 'Geometria-Ângulos-&-Triângulos!');
  assert.equal(slugPastaLivre('CON'), '_CON');
  assert.equal(slugPastaLivre(''), 'Nova matéria');
  assert.equal(stemSeguroLivre('Aula'.repeat(200)).length, 236);
});

test('f19: normalizarRegistroLivre corta, deduplica e recusa corrupção como o fiel', () => {
  const agora = relogioFalsoLivre();
  const material = (path) => ({id: `m_${path.length}`, name: path.split('/').at(-1), path, kind: 'imported', bytes: 10, sha256: 'a'.repeat(64), addedAt: '2026-01-01T12:00:00.000Z'});
  const bruto = registroBrutoLivre('s1', {
    title: `  ${'T'.repeat(150)}  `,
    draft: 'd'.repeat(300000),
    materials: [material('/casca/free/s1/materials/A.pdf'), material('/casca/free/s1/materials/A.pdf'), material('/casca/free/s1/materials/B.pdf')],
    rev: 7.9,
  });
  const registro = normalizarRegistroLivre(bruto, 's1', agora);
  assert.equal(registro.title.length, 120);
  assert.equal(registro.draft.length, 262144);
  assert.equal(registro.materials.length, 2);
  assert.equal(registro.rev, 7);
  assert.throws(() => normalizarRegistroLivre(bruto, 'outra-sessao', agora), (erro) => erro.code === 'CORRUPT');
  assert.throws(
    () => normalizarRegistroLivre(registroBrutoLivre('s1', {materials: [{id: 'm1', name: 'A.pdf', path: '/x/A.pdf', kind: 'misterioso'}]}), 's1', agora),
    (erro) => erro.code === 'CORRUPT',
  );
  assert.throws(
    () => normalizarRegistroLivre(registroBrutoLivre('s1', {promotion: {status: 'prepared', token: 't1', folderName: 'Física', folderPath: '/x/Física', parentDir: '/x', stagingPath: '', materials: [], at: '2026-01-01T12:00:00.000Z'}}), 's1', agora),
    (erro) => erro.code === 'CORRUPT',
  );
  assert.throws(
    () => normalizarRegistroLivre(registroBrutoLivre('s1', {nativePath: 'relativo/sem-barra'}), 's1', agora),
    (erro) => erro.code === 'CORRUPT',
  );
});

test('f19: caminhos nativos aceitos são os do porte (absoluto POSIX/Windows/UNC, token e loja)', () => {
  assert.equal(caminhoNativoLivre('/disco/sessao.json', 'X'), '/disco/sessao.json');
  assert.equal(caminhoNativoLivre('C:\\Users\\ana\\sessao.jsonl', 'X'), 'C:\\Users\\ana\\sessao.jsonl');
  assert.equal(caminhoNativoLivre('C:/Users/ana/sessao.jsonl', 'X'), 'C:/Users/ana/sessao.jsonl');
  assert.equal(caminhoNativoLivre('\\\\servidor\\share\\sessao.jsonl', 'X'), '\\\\servidor\\share\\sessao.jsonl');
  assert.equal(caminhoNativoLivre('free-session:abc', 'X'), 'free-session:abc');
  assert.equal(caminhoNativoLivre('tutor/ses_local_3', 'X'), 'tutor/ses_local_3');
  assert.equal(caminhoNativoLivre('', 'X'), '');
  assert.throws(() => caminhoNativoLivre('pasta/relativa', 'X'), (erro) => erro.code === 'X');
  assert.throws(() => caminhoNativoLivre('foo/bar', 'X'), (erro) => erro.code === 'X');
  assert.throws(() => caminhoNativoLivre('./x', 'X'), (erro) => erro.code === 'X');
  assert.throws(() => caminhoNativoLivre('C:relativo', 'X'), (erro) => erro.code === 'X');
  assert.throws(() => caminhoNativoLivre('C:', 'X'), (erro) => erro.code === 'X');
  assert.throws(() => caminhoNativoLivre('/disco/sessao\u0000.json', 'X'), (erro) => erro.code === 'X');
  assert.equal(inteiroLivre('7.9'), 7);
  assert.equal(inteiroLivre(-2), 0);
});

test('f19: restaurar pula corrupto, lista por updatedAt e garante a ativa certa', async () => {
  const {deps} = depsSessoesFalsasLivre();
  const sessoes = criarSessoesLivres(deps);
  sessoes.restaurar({
    activeId: 'inexistente',
    sessions: {},
    workspaces: {
      antiga: registroBrutoLivre('antiga', {updatedAt: '2026-01-01T10:00:00.000Z'}),
      nova: registroBrutoLivre('nova', {updatedAt: '2026-01-02T10:00:00.000Z'}),
      podre: {...registroBrutoLivre('podre'), nativePath: 'não-absoluto'},
    },
  });
  assert.deepEqual(sessoes.listar().map((r) => r.id), ['nova', 'antiga']);
  const garantida = await sessoes.garantirAtivo();
  assert.equal(garantida.id, 'nova');
  assert.equal(sessoes.ativo().id, 'nova');
});

test('f19: sem registro válido, garantirAtivo cria a primeira sessão livre', async () => {
  const {deps, chamadas} = depsSessoesFalsasLivre();
  const sessoes = criarSessoesLivres(deps);
  sessoes.restaurar({activeId: '', sessions: {}, workspaces: {}});
  const criada = await sessoes.garantirAtivo();
  assert.equal(criada.id, 'sessao-f19-1');
  assert.equal(criada.nativePath, 'free-session:sessao-f19-1');
  assert.equal(criada.title, 'Sessão livre');
  assert.equal(criada.rev, 1);
  assert.equal(chamadas.length, 1);
  assert.equal(chamadas[0].workspaces['sessao-f19-1'].nativePath, 'free-session:sessao-f19-1');
  assert.equal(chamadas[0].sessions['sessao-f19-1'].engine, 'opencode');
});

test('f19: registrada promovida não é escolhida e recusa mutação', async () => {
  const {deps} = depsSessoesFalsasLivre();
  const sessoes = criarSessoesLivres(deps);
  const promovida = registroBrutoLivre('velha', {
    updatedAt: '2026-01-03T10:00:00.000Z',
    promotion: {
      status: 'promoted', token: 'tok-1', folderName: 'Física', folderPath: '/casca/Física',
      parentDir: '/casca', stagingPath: '', materials: [], at: '2026-01-02T10:00:00.000Z',
      courseId: 'curso-fisica', courseName: 'Física',
    },
  });
  sessoes.restaurar({activeId: 'velha', sessions: {}, workspaces: {velha: promovida}});
  assert.throws(() => sessoes.assertAberto(sessoes.buscar('velha')), (erro) => erro.code === 'ALREADY_PROMOTED');
  const garantida = await sessoes.garantirAtivo();
  assert.notEqual(garantida.id, 'velha');
  assert.equal(sessoes.payloadAtivo().promotedCourseId, '');
});

test('f19: hidratar e persistir sessão fazem o round-trip do layout', async () => {
  const {deps, ultimoBruto} = depsSessoesFalsasLivre();
  const sessoes = criarSessoesLivres(deps);
  sessoes.restaurar({
    activeId: 's1',
    sessions: {
      s1: {
        nativePath: 'tutor/ses_local_s1', engine: 'opencode', draft: 'rascunho guardado',
        pdfs: [{path: '/casca/free/s1/materials/A.pdf', page: 3}],
        pdfRotations: {'/casca/free/s1/materials/A.pdf': 90},
        study: {title: 'Óptica', xopp: ''}, referenceVisible: false,
        chatWidth: 512, calcHeight: 300, pdfSplit: 0.62, ggbBase64: 'QUJD',
      },
    },
    workspaces: {s1: registroBrutoLivre('s1', {draft: 'rascunho do registro'})},
  });
  const registro = sessoes.ativo();
  const patch = sessoes.hidratar(registro);
  assert.equal(patch.draft, 'rascunho guardado');
  assert.equal(patch.pdfs[0].page, 3);
  assert.equal(patch.chatWidth, 512);
  assert.equal(patch.ggbBase64, 'QUJD');
  await sessoes.persistirSessao({
    draft: 'z'.repeat(300000), nativePath: registro.nativePath,
    pdfs: patch.pdfs, pdfRotations: patch.pdfRotations, study: patch.study,
    referenceVisible: false, chatWidth: 512, calcHeight: 300, pdfSplit: 0.62, ggbBase64: 'QUJD',
  });
  const depois = sessoes.buscar('s1');
  assert.equal(depois.draft.length, 262144);
  assert.equal(ultimoBruto().sessions.s1.draft.length, 262144);
  assert.equal(ultimoBruto().sessions.s1.pdfSplit, 0.62);
});

test('f19: token resolve por caminho nativo e por free-session:<id>', async () => {
  const {deps} = depsSessoesFalsasLivre();
  const sessoes = criarSessoesLivres(deps);
  sessoes.restaurar({activeId: '', sessions: {}, workspaces: {s1: registroBrutoLivre('s1'), s2: registroBrutoLivre('s2', {nativePath: ''})}});
  assert.equal(sessoes.registrarPorToken('tutor/ses_local_s1').id, 's1');
  assert.equal(sessoes.registrarPorToken('free-session:s1').id, 's1');
  assert.equal(sessoes.registrarPorToken('free-session:ninguem'), null);
  assert.equal(sessoes.registrarPorToken(''), null);
  const comCaminho = await sessoes.garantirCaminho(sessoes.buscar('s2'));
  assert.equal(comCaminho.nativePath, 'free-session:s2');
  assert.equal(sessoes.registrarPorToken('free-session:s2').id, 's2');
});

test('f19: escopo fica STALE quando o rev anda entre captura e uso', async () => {
  const {deps} = depsSessoesFalsasLivre();
  const sessoes = criarSessoesLivres(deps);
  sessoes.restaurar({activeId: 's1', sessions: {}, workspaces: {s1: registroBrutoLivre('s1')}});
  const escopo = sessoes.capturarEscopo('s1');
  assert.equal(sessoes.escopoAtual(escopo), true);
  sessoes.gravarRegistro(sessoes.buscar('s1'), {title: 'Novo título'});
  assert.equal(sessoes.escopoAtual(escopo), false);
  assert.throws(() => sessoes.assertEscopo(escopo), (erro) => erro.code === 'STALE');
  assert.throws(
    () => sessoes.gravarRegistro(sessoes.buscar('s1'), {title: 'X'}, escopo.rev),
    (erro) => erro.code === 'STALE',
  );
});

test('f19: renomear ajusta o título, sobe o rev e persiste; sem ativa recusa', async () => {
  const {deps, ultimoBruto} = depsSessoesFalsasLivre();
  const sessoes = criarSessoesLivres(deps);
  await assert.rejects(sessoes.renomear('Óptica'), (erro) => erro.code === 'INACTIVE');
  sessoes.restaurar({activeId: 's1', sessions: {}, workspaces: {s1: registroBrutoLivre('s1')}});
  const renomeada = await sessoes.renomear(`  ${'T'.repeat(150)}  `);
  // Corte duplo fiel: o host corta em 120 antes do fitTitleOr aparar —
  // dois espaços + 118 letras, como na 1.5.3.
  assert.equal(renomeada.title.length, 118);
  assert.equal(renomeada.rev, 2);
  assert.equal(ultimoBruto().workspaces.s1.title.length, 118);
  assert.equal(ultimoBruto().workspaces.s1.rev, 2);
});

test('f19: índice espelha o freeSessionList (rótulo, motor, promovido, ordem)', async () => {
  const {deps} = depsSessoesFalsasLivre({rotuloPadrao: 'Explore session'});
  const sessoes = criarSessoesLivres(deps);
  sessoes.restaurar({
    activeId: 's1',
    sessions: {s1: {engine: 'opencode'}},
    workspaces: {
      s1: registroBrutoLivre('s1', {createdAt: '2026-01-01T10:00:00.000Z'}),
      s2: registroBrutoLivre('s2', {title: 'Geometria livre', createdAt: '2026-01-02T10:00:00.000Z'}),
      s3: registroBrutoLivre('s3', {nativePath: '', createdAt: '2026-01-03T10:00:00.000Z'}),
    },
  });
  const indice = sessoes.indice();
  assert.deepEqual(indice.map((linha) => linha.sessionId), ['s2', 's1']);
  assert.equal(indice[0].label, 'Geometria livre');
  assert.equal(indice[1].label, 'Explore session');
  assert.equal(indice[1].engine, 'opencode');
  assert.equal(indice[1].promoted, false);
  assert.equal(indice[1].path, 'tutor/ses_local_s1');
});

test('f19: payload do workspace ativo segue a forma do initialData fiel', async () => {
  const {deps} = depsSessoesFalsasLivre();
  const sessoes = criarSessoesLivres(deps);
  assert.deepEqual(sessoes.payloadAtivo(), {
    kind: 'free', id: 'mesa-free', sessionId: '', title: 'Sessão livre', materials: [], promotedCourseId: '', quadroOpen: '',
  });
  const registro = normalizarRegistroLivre(registroBrutoLivre('s1', {
    materials: [{id: 'm1', name: 'A.pdf', path: '/casca/free/s1/materials/A.pdf', kind: 'generated', bytes: 42, sha256: 'b'.repeat(64), addedAt: '2026-01-01T12:00:00.000Z'}],
  }), 's1', relogioFalsoLivre());
  assert.deepEqual(payloadWorkspaceLivre(registro), {
    kind: 'free', id: 'mesa-free', sessionId: 's1', title: 'Sessão livre',
    materials: [{id: 'm1', name: 'A.pdf', path: '/casca/free/s1/materials/A.pdf', kind: 'generated'}],
    promotedCourseId: '',
  });
});

/** Monta sessões+materiais com a sessão s1 ativa sobre fakes nomeados. */
function montarLivreF19(sobrescreverMateriais = {}, sobrescreverSessoes = {}) {
  const {deps, ultimoBruto} = depsSessoesFalsasLivre(sobrescreverSessoes);
  const loja = lojaMateriaisFalsaLivre();
  const sessoes = criarSessoesLivres(deps);
  const materiais = criarMateriaisLivres(sessoes, depsMateriaisFalsosLivre(loja, sobrescreverMateriais));
  sessoes.restaurar({activeId: 's1', sessions: {}, workspaces: {s1: registroBrutoLivre('s1')}});
  return {sessoes, materiais, loja, ultimoBruto};
}

test('f19: importarPdf copia com nome candidato quando o primeiro nome já existe', async () => {
  const {sessoes, materiais, loja} = montarLivreF19();
  loja.arquivos.set('/casca-f19/free/s1/materials/Aula 1.pdf', Buffer.from('%PDF-1.7 ocupado'));
  const resultado = await materiais.importarPdf();
  assert.equal(resultado.cancelled, undefined);
  assert.equal(resultado.material.name, 'Aula 1-2.pdf');
  assert.equal(resultado.material.kind, 'imported');
  assert.equal(resultado.material.path, '/casca-f19/free/s1/materials/Aula 1-2.pdf');
  assert.match(resultado.material.sha256, /^[a-f0-9]{64}$/);
  assert.equal(resultado.material.bytes, Buffer.from('%PDF-1.7 conteúdo sintético da fatia 19').length);
  assert.equal(loja.arquivos.size, 2);
  const payload = sessoes.payloadAtivo();
  assert.deepEqual(payload.materials.map((m) => m.name), ['Aula 1-2.pdf']);
});

test('f19: importarPdf cancelado no diálogo não grava nada', async () => {
  let gravou = false;
  const {sessoes, materiais} = montarLivreF19({
    escolherPdf: async () => null,
    gravarMaterial: async () => { gravou = true; throw new Error('não devia gravar'); },
  });
  assert.deepEqual(await materiais.importarPdf(), {cancelled: true});
  assert.equal(gravou, false);
  assert.equal(sessoes.ativo().materials.length, 0);
});

test('f19: importarPdf recusa não-PDF e PDF vazio sem tocar o disco', async () => {
  let gravou = false;
  const naoPdf = montarLivreF19({
    lerBytesPdf: async () => new TextEncoder().encode('isto não é um pdf'),
    gravarMaterial: async () => { gravou = true; throw new Error('não devia'); },
  });
  await assert.rejects(naoPdf.materiais.importarPdf(), (erro) => erro.code === 'BAD_PDF' && erro.message === '\uE000err.freews.notPdf');
  assert.equal(gravou, false);
  const vazio = montarLivreF19({lerBytesPdf: async () => new Uint8Array(0)});
  await assert.rejects(vazio.materiais.importarPdf(), (erro) => erro.code === 'BAD_PDF');
});

test('f19: sessão muda durante o diálogo e a importação cancela STALE sem gravar', async () => {
  let sessoesRef = null;
  const {sessoes, materiais, loja} = montarLivreF19({
    escolherPdf: async () => {
      sessoesRef.gravarRegistro(sessoesRef.buscar('s1'), {title: 'Mudou no meio'});
      return '/origem/Aula.pdf';
    },
  });
  sessoesRef = sessoes;
  await assert.rejects(materiais.importarPdf(), (erro) => erro.code === 'STALE');
  assert.equal(loja.arquivos.size, 0);
  assert.equal(sessoes.ativo().materials.length, 0);
});

test('f19: falha ao persistir o metadata desfaz o arquivo copiado (rollback)', async () => {
  const loja = lojaMateriaisFalsaLivre();
  let falharPersistencia = false;
  const {deps} = depsSessoesFalsasLivre({
    gravarEstado: async () => { if (falharPersistencia) throw new Error('disco cheio de mentira'); },
  });
  const sessoes = criarSessoesLivres(deps);
  const materiais = criarMateriaisLivres(sessoes, depsMateriaisFalsosLivre(loja));
  sessoes.restaurar({activeId: 's1', sessions: {}, workspaces: {s1: registroBrutoLivre('s1')}});
  falharPersistencia = true;
  await assert.rejects(materiais.importarPdf(), (erro) => String(erro.message).includes('disco cheio'));
  assert.equal(loja.arquivos.size, 0);
});

test('f19: o teto de materiais recusa antes de abrir o diálogo', async () => {
  let abriuDialogo = false;
  const materiais200 = Array.from({length: 200}, (_, i) => ({
    id: `m${i}`, name: `M${i}.pdf`, path: `/casca/free/s1/materials/M${i}.pdf`, kind: 'imported',
    bytes: 10, sha256: 'c'.repeat(64), addedAt: '2026-01-01T12:00:00.000Z',
  }));
  const {deps} = depsSessoesFalsasLivre();
  const loja = lojaMateriaisFalsaLivre();
  const sessoes = criarSessoesLivres(deps);
  const materiais = criarMateriaisLivres(sessoes, depsMateriaisFalsosLivre(loja, {
    escolherPdf: async () => { abriuDialogo = true; return '/origem/X.pdf'; },
  }));
  sessoes.restaurar({activeId: 's1', sessions: {}, workspaces: {s1: registroBrutoLivre('s1', {materials: materiais200})}});
  await assert.rejects(materiais.importarPdf(), (erro) => erro.code === 'TOO_MANY');
  assert.equal(abriuDialogo, false);
});

test('f19: mutação concorrente recusa BUSY e esperarMutacao aguarda o fim', async () => {
  let liberarDialogo;
  const dialogoTravado = new Promise((resolver) => { liberarDialogo = resolver; });
  const {sessoes, materiais} = montarLivreF19({escolherPdf: () => dialogoTravado});
  const importacao = materiais.importarPdf();
  assert.equal(sessoes.mutacaoAtiva(), true);
  await assert.rejects(materiais.importarPdf(), (erro) => erro.code === 'BUSY');
  let esperou = false;
  const espera = sessoes.esperarMutacao().then(() => { esperou = true; });
  liberarDialogo(null);
  await importacao;
  await espera;
  assert.equal(esperou, true);
  assert.equal(sessoes.mutacaoAtiva(), false);
});

test('f19: salvar material valida como o fiel (EMPTY/TOO_BIG antes de gerar)', async () => {
  const {materiais, sessoes} = montarLivreF19();
  await assert.rejects(
    materiais.salvarMaterial({title: 'Aula', markdown: '   '}),
    (erro) => erro.code === 'EMPTY' && erro.message === '\uE000err.freews.writeFirst',
  );
  await assert.rejects(
    materiais.salvarMaterial({title: 'Aula', markdown: 'x'.repeat(262145)}),
    (erro) => erro.code === 'TOO_BIG',
  );
  /* B.11 D2: com o Markdown válido o PDF é gerado e registrado (o fluxo
     completo com bytes e curso mora em casca-b11-d2d3.test.mjs). */
  const salvo = await materiais.salvarMaterial({title: 'Aula', markdown: '# Óptica'});
  assert.equal(salvo.saved, true);
  assert.equal(salvo.material.name, 'Aula.pdf');
  assert.deepEqual(sessoes.ativo().materials.map((m) => m.name), ['Aula.pdf']);
  /* Com a sessão livre ativa, salvar no curso recusa como o fiel. */
  await assert.rejects(
    materiais.salvarMaterialCurso({title: 'Aula', markdown: '# Óptica'}),
    (erro) => erro.code === 'err.free.pickCourseToSave',
  );
});

test('f19: promover e copiar material validam como o fiel antes de qualquer disco', async () => {
  const {materiais} = montarLivreF19();
  await assert.rejects(materiais.promover('   '), (erro) => erro.code === 'BAD_NAME');
  /* B.11 D3: sem pasta escolhida o diálogo cancela sem tocar o disco. */
  assert.deepEqual(await materiais.promover('Física nova'), {cancelled: true});
  await assert.rejects(
    materiais.adicionarMaterialCurso({materialId: 'm1', courseId: 'curso-b1'}),
    (erro) => erro.code === 'MATERIAL_NOT_FOUND',
  );
});

test('f19: fiação estática — shim, gerador, casca.html e Rust nomeiam a Livre', () => {
  const shimBoot = readFileSync(join(RAIZ, 'casca-real', 'shim-boot.mjs'), 'utf8');
  const gerador = readFileSync(join(RAIZ, 'scripts', 'gerar-shim-casca.mjs'), 'utf8');
  const nucleos = readFileSync(join(RAIZ, 'casca-real', 'nucleos-casca.mjs'), 'utf8');
  const casca = readFileSync(join(RAIZ, 'casca.html'), 'utf8');
  const libRs = readFileSync(join(RAIZ, 'src-tauri', 'src', 'lib.rs'), 'utf8');
  for (const trecho of ['criarSessoesLivres', 'criarMateriaisLivres', 'livreSessoes.restaurar', 'trocarCursoLivre', 'normalizarEstadoAoGravar', 'freeOpenPdf', 'freeRename', 'freeSaveMaterial', 'freePromote', 'casca_free_material_gravar']) {
    assert.ok(shimBoot.includes(trecho), `shim-boot sem ${trecho}`);
  }
  for (const modulo of ['livre-shim.mjs', 'livre-metodos.mjs', 'livre-materiais.mjs']) {
    assert.ok(gerador.includes(`'${modulo}'`), `gerador sem ${modulo}`);
  }
  assert.ok(nucleos.includes('freeworkspaces: freeworkspacesCore'), 'núcleo não publicado');
  assert.ok(casca.includes('casca_free_material_gravar'), 'casca.html sem o comando de material');
  assert.ok(libRs.includes('livre::casca_free_material_gravar') && libRs.includes('livre::casca_free_material_apagar'), 'Rust sem os comandos');
  assert.ok(libRs.includes('SUMMA_NATIVO_CASCA_LIVRE'), 'Rust sem a costura de boot LIVRE');
  assert.ok(new ErroLivre('X', 'y') instanceof Error);
});

test('f19: padrão desk tem refsToggle ligado como o config.core fiel', () => {
  /* Regressão achada nas capturas lado a lado da fatia: o porte
     publicava refsToggle:false no padrão, escondendo o botão de
     referências do composer; o Desk fiel nasce com true
     (desk/src/generated/config.core.js:123). */
  assert.equal(DESK_PADRAO_CONFIG.refsToggle, true);
  assert.equal(normalizarDeskConfig({}).refsToggle, true);
  assert.equal(normalizarDeskConfig({refsToggle: false}).refsToggle, false);
});
