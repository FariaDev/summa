// @ts-check
/* Projeção legado (projecao-legado): free, activities, sidechats, conversations
   (descritores + .turn), mesa-backup e ggb/<id>.b64 nos dois layouts. Mesmo dado
   lógico dá o mesmo hash, alterar só um lado muda o hash e reprova o par, ordem
   de chaves não muda e os voláteis/campos de boot declarados se comportam como
   a lista explícita manda. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, unlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosCartaoAtividades} from '../casca-real/cartao-atividades-shim.mjs';
import {criarCacheGgb} from '../casca-real/ggb-cache.mjs';
import {criarConversaNativa, gravarConversaNativa} from '../casca-real/loja-conversa.mjs';
import {gravarDescritorLateral, gravarIndiceLateral} from '../casca-real/loja-lateral.mjs';
import {escreverMetadadosTurno, limparLadoTurno} from '../casca-real/turno-sidecar.mjs';
import {
  CAMPOS_DE_BOOT, CAMPOS_VOLATEIS_POR_PROCESSO, INSTANTE_CONGELADO_MS,
  conferirEstadoTravado, hashEstadoAtual, metadadoDoPar, montarEstadoTravado,
} from '../scripts/semente-estado-travado.mjs';

const RAIZ_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const COMPARADOR = path.join(RAIZ_TAURI, 'scripts', 'estrutural-comparar.mjs');
const NOME = 'mesa-limpa';
const INSTANTE = INSTANTE_CONGELADO_MS;
const UUID_SEED = '00000000-0000-4000-8000-000000000001';

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'projecao-legado-'));
  try { return usar(base); } finally { rmSync(base, {recursive: true, force: true}); }
}
async function comBaseAsync(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'projecao-legado-'));
  try { return await usar(base); } finally { rmSync(base, {recursive: true, force: true}); }
}

/** Fake de I/O dos comandos Rust da loja de conversas (`conversations/<nome>`). */
function invokeConversaDisco(raiz) {
  const dir = path.join(raiz, 'conversations');
  return async (comando, args = {}) => {
    if (comando === 'casca_conversa_ler') {
      const arquivo = path.join(dir, String(args.nome));
      return existsSync(arquivo) ? readFileSync(arquivo, 'utf8') : null;
    }
    if (comando === 'casca_conversa_gravar') {
      const arquivo = path.join(dir, String(args.nome));
      mkdirSync(path.dirname(arquivo), {recursive: true});
      writeFileSync(arquivo, String(args.texto));
      return arquivo;
    }
    if (comando === 'casca_conversa_turno_remover') {
      const arquivo = path.join(dir, `${String(args.nome)}.turn`);
      if (existsSync(arquivo)) unlinkSync(arquivo);
      return null;
    }
    return null;
  };
}

/** Fake de I/O dos comandos Rust da loja lateral (`sidechats/<nome>`). */
function invokeLateralDisco(raiz) {
  const dir = path.join(raiz, 'sidechats');
  return async (comando, args = {}) => {
    if (comando === 'casca_lateral_gravar') {
      mkdirSync(dir, {recursive: true});
      writeFileSync(path.join(dir, String(args.nome)), String(args.texto));
      return null;
    }
    if (comando === 'casca_lateral_ler') {
      const arquivo = path.join(dir, String(args.nome));
      return existsSync(arquivo) ? readFileSync(arquivo, 'utf8') : null;
    }
    if (comando === 'casca_lateral_listar') return existsSync(dir) ? readdirSync(dir) : [];
    return null;
  };
}

/** Fake de I/O dos comandos Rust da loja de atividades (`activities/<pasta>/{index,state,docs}`). */
function invokeAtividadesDisco(raiz) {
  const base = path.join(raiz, 'activities');
  const pastaDir = (pasta) => path.join(base, String(pasta));
  const ler = (arquivo) => (existsSync(arquivo) ? readFileSync(arquivo, 'utf8') : null);
  const gravar = (arquivo, texto) => {
    mkdirSync(path.dirname(arquivo), {recursive: true});
    writeFileSync(arquivo, String(texto));
    return null;
  };
  return async (comando, args = {}) => {
    if (comando === 'casca_atividade_loja_ler_index') return ler(path.join(pastaDir(args.pasta), 'index.json'));
    if (comando === 'casca_atividade_loja_gravar_index') return gravar(path.join(pastaDir(args.pasta), 'index.json'), args.texto);
    if (comando === 'casca_atividade_loja_ler_state') return ler(path.join(pastaDir(args.pasta), 'state.json'));
    if (comando === 'casca_atividade_loja_gravar_state') return gravar(path.join(pastaDir(args.pasta), 'state.json'), args.texto);
    if (comando === 'casca_atividade_loja_ler_doc') return ler(path.join(pastaDir(args.pasta), 'docs', `${args.id}-v${args.versao}.json`));
    if (comando === 'casca_atividade_loja_gravar_doc') return gravar(path.join(pastaDir(args.pasta), 'docs', `${args.id}-v${args.versao}.json`), args.texto);
    if (comando === 'casca_atividade_loja_listar_pastas') {
      if (!existsSync(base)) return [];
      return readdirSync(base, {withFileTypes: true})
        .filter((entrada) => entrada.isDirectory() && /^[0-9a-f]{24}$/.test(entrada.name))
        .map((entrada) => entrada.name).sort();
    }
    if (comando === 'casca_atividade_doc_gravar') return null;
    return null;
  };
}

/** Loja real de cartões/atividades do porte sobre o fake de I/O em disco. */
function criarPorteAtividades(raiz, conversa = 'sess-1') {
  const invoke = invokeAtividadesDisco(raiz);
  const cartao = criarMetodosCartaoAtividades({
    invoke, nucleos, ajudantes,
    sessaoAtual: () => ({sessionId: conversa, conversationId: conversa}),
    cursoAtual: () => ({id: 'curso-b1'}),
    temaAtual: () => 'light',
    idiomaAtividade: () => 'pt-BR',
    montarCorpoPeca: () => '',
    cssRoteiroPeca: () => '',
    agora: () => 1000,
  });
  return {cartao, invoke};
}

/** Fake de I/O dos comandos Rust do cache GGB (`ggb/<id>.b64`). */
function invokeGgbDisco(raiz) {
  const dir = path.join(raiz, 'ggb');
  return async (comando, args = {}) => {
    const arquivo = path.join(dir, `${String(args.id)}.b64`);
    if (comando === 'casca_ggb_cache_ler') return existsSync(arquivo) ? readFileSync(arquivo, 'utf8').trim() : '';
    if (comando === 'casca_ggb_cache_gravar') {
      mkdirSync(dir, {recursive: true});
      writeFileSync(arquivo, String(args.valor));
      return null;
    }
    if (comando === 'casca_ggb_cache_apagar') {
      if (existsSync(arquivo)) unlinkSync(arquivo);
      return null;
    }
    return null;
  };
}
function escrever(caminho, conteudo) {
  mkdirSync(path.dirname(caminho), {recursive: true});
  writeFileSync(caminho, conteudo);
}
function lerJson(caminho) { return JSON.parse(readFileSync(caminho, 'utf8')); }
function salvarJson(caminho, valor) { escrever(caminho, `${JSON.stringify(valor, null, 2)}\n`); }
function parBase(base) {
  const fiel = path.join(base, 'fiel'), porte = path.join(base, 'porte');
  const opcoes = {instanteMs: INSTANTE, tema: 'claro'};
  montarEstadoTravado(NOME, {...opcoes, lado: 'fiel', raiz: fiel});
  montarEstadoTravado(NOME, {...opcoes, lado: 'porte', raiz: porte});
  return {fiel, porte};
}
function hashDe(lado, raiz) { return hashEstadoAtual({nome: NOME, lado, raiz}); }
function conferir(fiel, porte, declarado) {
  const ladoFiel = {hashDeclarado: declarado, conferencia: conferirEstadoTravado({nome: NOME, lado: 'fiel', raiz: fiel, hashDeclarado: declarado})};
  const ladoPorte = {conferencia: conferirEstadoTravado({nome: NOME, lado: 'porte', raiz: porte, hashDeclarado: declarado})};
  return {ladoFiel, ladoPorte, meta: metadadoDoPar(NOME, ladoFiel, ladoPorte)};
}
function comparadorRecusa(base, meta, ...trechos) {
  assert.equal(meta.valido, false);
  const despejo = path.join(base, 'despejo.json'), estado = path.join(base, 'estado-par.json'), relatorio = path.join(base, 'resultado.txt');
  escrever(despejo, JSON.stringify({locale: 'pt-BR', linhas: []}));
  salvarJson(estado, meta);
  const r = spawnSync(process.execPath, [COMPARADOR, despejo, despejo, relatorio, '', '', estado], {encoding: 'utf8'});
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ERRO_ESTADO_TRAVADO/);
  for (const trecho of trechos) assert.ok(r.stderr.includes(trecho) || new RegExp(trecho).test(r.stderr), r.stderr);
  assert.equal(existsSync(relatorio), false);
}
function parReprovado(base, meta, hashFiel, hashPorte) {
  assert.notEqual(hashFiel, hashPorte);
  comparadorRecusa(base, meta, hashFiel, hashPorte);
}
function inverterChaves(valor) {
  if (Array.isArray(valor)) return valor.map(inverterChaves);
  if (!valor || typeof valor !== 'object') return valor;
  return Object.fromEntries(Object.entries(valor).reverse().map(([chave, item]) => [chave, inverterChaves(item)]));
}
function correspondencias(raiz, nomeArquivo) {
  return readdirSync(raiz, {recursive: true}).map(String).filter((rel) => path.basename(rel) === nomeArquivo).map((rel) => path.join(raiz, rel));
}

test('free: workspace/materiais/sessão convergem; dado alterado num lado muda hash e reprova par', () => {
  comBase((base) => {
    const {fiel, porte} = parBase(base);
    const bytes = Buffer.from('%PDF-1.7 material sintetico da sessao livre\n');
    const arquivoFiel = path.join(fiel, 'free', 's1', 'materials', 'Aula.pdf');
    const arquivoPorte = path.join(porte, 'free', 's1', 'materials', 'Aula.pdf');
    escrever(arquivoFiel, bytes); escrever(arquivoPorte, bytes);
    const sha = createHash('sha256').update(bytes).digest('hex');
    const registro = (arquivo) => ({version: 2, id: 's1', title: 'Sessão livre', draft: 'rascunho',
      nativePath: 'tutor/ses_local_s1', materials: [{id: 'm1', name: 'Aula.pdf', path: arquivo, kind: 'generated',
        bytes: bytes.length, sha256: sha, addedAt: '2026-12-14T15:00:00.000Z'}], promotion: null, rev: 2,
      createdAt: '2026-12-14T15:00:00.000Z', updatedAt: '2026-12-14T15:00:00.000Z'});
    salvarJson(path.join(fiel, 'free', 's1', 'workspace.json'), registro(arquivoFiel));
    const desk = lerJson(path.join(fiel, 'desk.json'));
    desk.free = {activeId: 's1', sessions: {s1: {nativePath: 'tutor/ses_local_s1', engine: 'opencode', draft: 'rascunho',
      study: {title: 'Lista', xopp: ''}, pdfs: [{path: arquivoFiel, page: 1, zoom: 1, rotation: 0, scrollX: 0, scrollY: 0, invert: false}],
      pdfRotations: {[arquivoFiel]: 90}, referenceVisible: true, chatWidth: 390, calcHeight: 220, pdfSplit: 0.5, ggbBase64: 'QUJD'}}};
    salvarJson(path.join(fiel, 'desk.json'), desk);
    const estado = lerJson(path.join(porte, 'estado.json'));
    estado.free = {activeId: 's1', workspaces: {s1: registro(arquivoPorte)}, sessions: {s1: {
      nativePath: 'tutor/ses_local_s1', engine: 'opencode', draft: 'rascunho', study: {title: 'Lista', xopp: ''},
      pdfs: [{path: arquivoPorte, page: 1, zoom: 1, rotation: 0, scrollX: 0, scrollY: 0, invert: false}],
      pdfRotations: {[arquivoPorte]: 90}, referenceVisible: true, chatWidth: 390, calcHeight: 220, pdfSplit: 0.5, ggbBase64: 'QUJD'}}};
    salvarJson(path.join(porte, 'estado.json'), estado);
    const declarado = hashDe('fiel', fiel);
    assert.equal(hashDe('porte', porte), declarado);
    assert.equal(conferir(fiel, porte, declarado).meta.valido, true);
    // ordem de chaves não muda o hash
    salvarJson(path.join(fiel, 'free', 's1', 'workspace.json'), inverterChaves(lerJson(path.join(fiel, 'free', 's1', 'workspace.json'))));
    salvarJson(path.join(fiel, 'desk.json'), inverterChaves(lerJson(path.join(fiel, 'desk.json'))));
    assert.equal(hashDe('fiel', fiel), declarado);
    // voláteis listados não mudam o hash
    const vol = lerJson(path.join(fiel, 'free', 's1', 'workspace.json'));
    vol.createdAt = 'outro'; vol.materials[0].id = 'm9'; vol.materials[0].addedAt = 'outro';
    salvarJson(path.join(fiel, 'free', 's1', 'workspace.json'), vol);
    const deskVol = lerJson(path.join(fiel, 'desk.json'));
    deskVol.free.sessions.s1.nativePath = 'free-session:s1';
    salvarJson(path.join(fiel, 'desk.json'), deskVol);
    assert.equal(hashDe('fiel', fiel), declarado);
    // boot: nativePath/rev/updatedAt do workspace ficam em CAMPOS_DE_BOOT (fiel × porte)
    const wFiel = lerJson(path.join(fiel, 'free', 's1', 'workspace.json'));
    Object.assign(wFiel, {nativePath: 'conversations/opencode-x.json', rev: 3, updatedAt: '2026-12-15T00:00:00.000Z'});
    salvarJson(path.join(fiel, 'free', 's1', 'workspace.json'), wFiel);
    const estadoBoot = lerJson(path.join(porte, 'estado.json'));
    Object.assign(estadoBoot.free.workspaces.s1, {nativePath: 'conversations/opencode-x.json', rev: 3, updatedAt: '2026-12-15T00:00:00.000Z'});
    salvarJson(path.join(porte, 'estado.json'), estadoBoot);
    assert.equal(hashDe('fiel', fiel), declarado);
    assert.equal(conferir(fiel, porte, declarado).meta.valido, true);
    estadoBoot.free.workspaces.s1.nativePath = 'tutor/outro';
    salvarJson(path.join(porte, 'estado.json'), estadoBoot);
    const boot = conferir(fiel, porte, declarado);
    assert.equal(boot.ladoPorte.conferencia.hash, declarado);
    assert.equal(boot.meta.valido, false);
    assert.ok(boot.meta.divergenciaBoot.some((d) => d.startsWith('free.workspaces[].nativePath')), JSON.stringify(boot.meta.divergenciaBoot));
    comparadorRecusa(base, boot.meta, 'free.workspaces\\[\\]\\.nativePath');
    // título alterado só no porte muda hash e reprova o par
    estadoBoot.free.workspaces.s1.nativePath = 'conversations/opencode-x.json';
    estadoBoot.free.workspaces.s1.title = 'Outro';
    salvarJson(path.join(porte, 'estado.json'), estadoBoot);
    const mudado = conferir(fiel, porte, declarado);
    assert.notEqual(mudado.ladoPorte.conferencia.hash, declarado);
    parReprovado(base, mudado.meta, declarado, mudado.ladoPorte.conferencia.hash);
  });
});

test('activities: activities/<hash>/ (fiel × porte) convergem; mudar spec/estado muda hash e reprova par', async () => {
  await comBaseAsync(async (base) => {
    const {fiel, porte} = parBase(base);
    const spec = {title: 'Busca linear', objective: 'Achar a raiz', alternativeMarkdown: 'Busca.', html: '<p>oi</p>', css: '', js: 'return 1;'};
    const {cartao} = criarPorteAtividades(porte, 'sess-1');
    const escopo = await cartao.capturarEscopoAtividade();
    const publicado = await cartao.publicarAtividadeDaPonte({scopeRef: escopo.scopeRef, spec, toolCallId: 'call-1', callRef: 'ref-1'});
    await cartao.metodos.activityStateSave({id: publicado.id, version: publicado.version, hash: publicado.hash,
      scopeRef: escopo.scopeRef, state: {values: {passo: 2}, attempt: null}});
    const pastaPorte = readdirSync(path.join(porte, 'activities')).find((nome) => existsSync(path.join(porte, 'activities', nome, 'index.json')));
    assert.ok(pastaPorte, 'loja atual do porte grava activities/<hash>/index.json');
    const origem = path.join(porte, 'activities', pastaPorte);
    const destino = path.join(fiel, 'activities', 'dir1');
    mkdirSync(path.dirname(destino), {recursive: true});
    cpSync(origem, destino, {recursive: true});
    const indexFiel = lerJson(path.join(destino, 'index.json'));
    indexFiel.conversationId = '/fiel/conversations/opencode-x.json';
    indexFiel.portableId = 'rel:conversations/opencode-x.json';
    salvarJson(path.join(destino, 'index.json'), indexFiel);
    const declarado = hashDe('fiel', fiel);
    assert.equal(hashDe('porte', porte), declarado);
    assert.equal(conferir(fiel, porte, declarado).meta.valido, true);
    // ordem de chaves não muda
    salvarJson(path.join(origem, 'index.json'), inverterChaves(lerJson(path.join(origem, 'index.json'))));
    assert.equal(hashDe('porte', porte), declarado);
    // voláteis listados não mudam
    const loja = lerJson(path.join(origem, 'index.json'));
    loja.items[0].createdAt = 999; loja.items[0].conversationId = 'outra'; loja.items[0].scopeRef = 'outro'; loja.items[0].courseId = 'outro';
    salvarJson(path.join(origem, 'index.json'), loja);
    const chave = `${publicado.id}@${publicado.version}@${publicado.hash}`;
    const estadoLoja = lerJson(path.join(origem, 'state.json'));
    estadoLoja.items[chave].updatedAt = 999;
    salvarJson(path.join(origem, 'state.json'), estadoLoja);
    assert.equal(hashDe('porte', porte), declarado);
    // estado alterado no arquivo atual do porte (função real da loja) muda hash e reprova par
    await cartao.metodos.activityStateSave({id: publicado.id, version: publicado.version, hash: publicado.hash,
      scopeRef: escopo.scopeRef, state: {values: {passo: 3}, attempt: null}});
    const mudado = conferir(fiel, porte, declarado);
    assert.notEqual(mudado.ladoPorte.conferencia.hash, declarado);
    parReprovado(base, mudado.meta, declarado, mudado.ladoPorte.conferencia.hash);
  });
});

test('activities: alterar o arquivo atual do porte (activities/<hash>/state.json) muda o hash e reprova o par', async () => {
  await comBaseAsync(async (base) => {
    const {fiel, porte} = parBase(base);
    const {cartao} = criarPorteAtividades(porte, 'sess-atual');
    const escopo = await cartao.capturarEscopoAtividade();
    const spec = {title: 'Contador', objective: 'Contar', alternativeMarkdown: 'Contar.', html: '<p>1</p>', css: '', js: ''};
    const item = await cartao.publicarAtividadeDaPonte({scopeRef: escopo.scopeRef, spec, toolCallId: 'call-atual'});
    await cartao.metodos.activityStateSave({id: item.id, version: item.version, hash: item.hash,
      scopeRef: escopo.scopeRef, state: {values: {passo: 1}, attempt: null}});
    const pasta = readdirSync(path.join(porte, 'activities'))[0];
    mkdirSync(path.join(fiel, 'activities'), {recursive: true});
    cpSync(path.join(porte, 'activities', pasta), path.join(fiel, 'activities', 'dir-espelho'), {recursive: true});
    const declarado = hashDe('fiel', fiel);
    assert.equal(hashDe('porte', porte), declarado);
    await cartao.metodos.activityStateSave({id: item.id, version: item.version, hash: item.hash,
      scopeRef: escopo.scopeRef, state: {values: {passo: 2}, attempt: null}});
    const mudado = conferir(fiel, porte, declarado);
    assert.notEqual(mudado.ladoPorte.conferencia.hash, declarado);
    parReprovado(base, mudado.meta, declarado, mudado.ladoPorte.conferencia.hash);
  });
});

test('sidechats: sidechats/ + index.json (fiel × porte) convergem; mensagem alterada no arquivo atual muda hash', async () => {
  await comBaseAsync(async (base) => {
    const {fiel, porte} = parBase(base);
    const id = 'sc-11111111-2222-4333-8444-555555555555';
    const pdfFiel = path.join(fiel, 'livro-sintetico.pdf'), pdfPorte = path.join(porte, 'livro-sintetico.pdf');
    escrever(pdfFiel, '%PDF-1.4 lateral\n'); escrever(pdfPorte, '%PDF-1.4 lateral\n');
    const baseDescriptor = (pdf) => ({schemaVersion: 1, id, engine: 'opencode', courseId: 'curso-b1', createdAt: 10, updatedAt: 20,
      draft: 'rascunho lateral', messages: [{role: 'user', content: [{type: 'text', text: 'Oi'}]}],
      delivery: {id: 'd1', status: 'accepted', at: 30}, contextDeliveredKey: 'k',
      context: {mainSession: '/fiel/main.json', refs: [{path: pdf, page: 2}], study: {title: 'Lista', xopp: ''}, at: 40, digest: 'dig', key: 'ctx'}});
    salvarJson(path.join(fiel, 'sidechats', `${id}.json`), {...baseDescriptor(pdfFiel), claude: '/fiel/conversations/opencode-y.json', session: null});
    salvarJson(path.join(fiel, 'sidechats', 'index.json'), {version: 1, mapping: {'/fiel/main.json': id}});
    const invokePorte = invokeLateralDisco(porte);
    const lateralPorte = {...baseDescriptor(pdfPorte),
      context: {...baseDescriptor(pdfPorte).context, mainSession: 'tutor/ses_local_1'}, nativePath: 'tutor/ses_local_2'};
    await gravarDescritorLateral(invokePorte, lateralPorte);
    await gravarIndiceLateral(invokePorte, {'tutor/ses_local_1': id});
    assert.equal(existsSync(path.join(porte, 'estudo', 'sidechats.json')), false, 'porte não grava mais a loja antiga');
    const declarado = hashDe('fiel', fiel);
    assert.equal(hashDe('porte', porte), declarado);
    assert.equal(conferir(fiel, porte, declarado).meta.valido, true);
    // ordem de chaves não muda
    salvarJson(path.join(fiel, 'sidechats', `${id}.json`), inverterChaves(lerJson(path.join(fiel, 'sidechats', `${id}.json`))));
    salvarJson(path.join(fiel, 'sidechats', 'index.json'), inverterChaves(lerJson(path.join(fiel, 'sidechats', 'index.json'))));
    assert.equal(hashDe('fiel', fiel), declarado);
    // voláteis listados não mudam
    const dFiel = lerJson(path.join(fiel, 'sidechats', `${id}.json`));
    dFiel.createdAt = 1; dFiel.updatedAt = 2; dFiel.mainSession = '/outro'; dFiel.delivery = {id: 'd9', status: 'accepted', at: 99};
    dFiel.context.at = 99; dFiel.context.mainSession = '/outro'; dFiel.claude = '/outro.json';
    salvarJson(path.join(fiel, 'sidechats', `${id}.json`), dFiel);
    salvarJson(path.join(fiel, 'sidechats', 'index.json'), {version: 1, mapping: {'/outro': id}});
    assert.equal(hashDe('fiel', fiel), declarado);
    // mensagem alterada no arquivo atual do porte (função real da loja) muda hash e reprova par
    await gravarDescritorLateral(invokePorte, {...lateralPorte,
      messages: [{role: 'user', content: [{type: 'text', text: 'Outra fala'}]}]});
    const mudado = conferir(fiel, porte, declarado);
    assert.notEqual(mudado.ladoPorte.conferencia.hash, declarado);
    parReprovado(base, mudado.meta, declarado, mudado.ladoPorte.conferencia.hash);
  });
});

function descritorLateralSintetico(id, messages) {
  return {schemaVersion: 1, id, engine: 'opencode', courseId: 'curso-b1', createdAt: 10, updatedAt: 20,
    draft: '', messages, delivery: null, contextDeliveredKey: 'k',
    context: {mainSession: 'sessao', refs: [], study: {title: 'Lista', xopp: ''}, at: 40, digest: 'dig', key: 'ctx'}};
}
function gravarLateralSintetico(raiz, id, messages) {
  salvarJson(path.join(raiz, 'sidechats', `${id}.json`), descritorLateralSintetico(id, messages));
  salvarJson(path.join(raiz, 'sidechats', 'index.json'), {version: 1, mapping: {sessao: id}});
}

test('sidechats: messages com id/uuid/timestamp gerados diferentes convergem para o mesmo hash', () => {
  comBase((base) => {
    const {fiel, porte} = parBase(base);
    const id = 'sc-11111111-2222-4333-8444-555555555555';
    const mensagensFiel = [
      {role: 'user', id: 'msg_a1234567', uuid: '11111111-2222-4333-8444-555555555551', timestamp: 1700000000001,
        content: [{type: 'text', text: 'Oi'}]},
      {role: 'assistant', id: 'msg_a7654321', uuid: '11111111-2222-4333-8444-555555555552', timestamp: 1700000000002,
        content: [{type: 'text', text: 'Olá'}]},
    ];
    const mensagensPorte = [
      {role: 'user', id: 'msg_b9876543', uuid: '99999999-8888-4777-8666-555555555551', timestamp: 1700000009999,
        content: [{type: 'text', text: 'Oi'}]},
      {role: 'assistant', id: 'msg_b7654321', uuid: '99999999-8888-4777-8666-555555555552', timestamp: 1700000010000,
        content: [{type: 'text', text: 'Olá'}]},
    ];
    gravarLateralSintetico(fiel, id, mensagensFiel);
    gravarLateralSintetico(porte, id, mensagensPorte);
    const declarado = hashDe('fiel', fiel);
    assert.equal(hashDe('porte', porte), declarado);
    const conferido = conferir(fiel, porte, declarado);
    assert.equal(conferido.meta.valido, true);
    const doFiel = conferido.ladoFiel.conferencia.projecao.sidechats.descritores[0].messages;
    const doPorte = conferido.ladoPorte.conferencia.projecao.sidechats.descritores[0].messages;
    assert.deepEqual(doFiel, doPorte);
    assert.deepEqual(doFiel.map((/** @type {any} */ m) => m.id), ['<id>', '<id>']);
    assert.deepEqual(doFiel.map((/** @type {any} */ m) => m.uuid), ['<uuid>', '<uuid>']);
    assert.deepEqual(doFiel.map((/** @type {any} */ m) => m.timestamp), ['<timestamp>', '<timestamp>']);
    assert.deepEqual(doFiel.map((/** @type {any} */ m) => m.content), [
      [{type: 'text', text: 'Oi'}], [{type: 'text', text: 'Olá'}]]);
  });
});

test('sidechats: mudar role/content/contentIndexes/model, acrescentar serverId/chave extra ou id não gerado muda o hash', () => {
  comBase((base) => {
    const {fiel, porte} = parBase(base);
    const id = 'sc-22222222-2222-4333-8444-555555555555';
    const mensagem = () => ({role: 'user', id: 'msg_a1234567', uuid: '11111111-2222-4333-8444-555555555551',
      timestamp: 1700000000001, content: [{type: 'text', text: 'Oi'}]});
    gravarLateralSintetico(fiel, id, [mensagem()]);
    gravarLateralSintetico(porte, id, [mensagem()]);
    const declarado = hashDe('fiel', fiel);
    assert.equal(hashDe('porte', porte), declarado, 'sem divergência real o hash é o mesmo');
    const mutacoes = {
      role: (/** @type {any} */ m) => { m.role = 'assistant'; },
      content: (/** @type {any} */ m) => { m.content = [{type: 'text', text: 'Outra fala'}]; },
      contentIndexes: (/** @type {any} */ m) => { m.contentIndexes = [0]; },
      model: (/** @type {any} */ m) => { m.model = 'modelo-x'; },
      serverId: (/** @type {any} */ m) => { m.serverId = 'ses_x'; },
      'chave extra': (/** @type {any} */ m) => { m.extra = true; },
      'id não gerado': (/** @type {any} */ m) => { m.id = 'fixo'; },
    };
    for (const [rotulo, mutar] of Object.entries(mutacoes)) {
      const mudada = mensagem();
      mutar(mudada);
      gravarLateralSintetico(porte, id, [mudada]);
      const mudado = conferir(fiel, porte, declarado);
      assert.notEqual(mudado.ladoPorte.conferencia.hash, declarado, `${rotulo}: hash deveria mudar`);
      assert.equal(mudado.meta.valido, false, `${rotulo}: par deveria reprovar`);
    }
    gravarLateralSintetico(porte, id, [mensagem()]);
    assert.equal(hashDe('porte', porte), declarado, 'voltar ao valor canônico restaura o hash');
    const cru = mensagem();
    cru.id = 'fixo'; cru.uuid = 'fixo'; cru.timestamp = 0;
    gravarLateralSintetico(porte, id, [cru]);
    const projeto = conferir(fiel, porte, declarado).ladoPorte.conferencia.projecao.sidechats.descritores[0].messages[0];
    assert.equal(projeto.id, 'fixo');
    assert.equal(projeto.uuid, 'fixo');
    assert.equal(projeto.timestamp, 0);
  });
});

test('sidechats: mensagem sem id/uuid/timestamp não ganha chave nova na projeção', () => {
  comBase((base) => {
    const {fiel, porte} = parBase(base);
    const id = 'sc-33333333-2222-4333-8444-555555555555';
    const mensagem = {role: 'user', content: [{type: 'text', text: 'Oi'}]};
    gravarLateralSintetico(fiel, id, [mensagem]);
    gravarLateralSintetico(porte, id, [mensagem]);
    const declarado = hashDe('fiel', fiel);
    assert.equal(hashDe('porte', porte), declarado);
    const conferido = conferir(fiel, porte, declarado);
    assert.equal(conferido.meta.valido, true);
    const projetada = conferido.ladoPorte.conferencia.projecao.sidechats.descritores[0].messages[0];
    assert.deepEqual(projetada, mensagem);
    for (const chave of ['id', 'uuid', 'timestamp']) {
      assert.equal(Object.hasOwn(projetada, chave), false, `${chave}: chave não deveria ser criada`);
    }
  });
});

test('sidechats: alterar o arquivo atual do porte (sidechats/sc-*.json) muda o hash e reprova o par', async () => {
  await comBaseAsync(async (base) => {
    const {fiel, porte} = parBase(base);
    const id = 'sc-11111111-2222-4333-8444-555555555555';
    const descritor = (texto) => ({schemaVersion: 1, id, engine: 'opencode', courseId: 'curso-b1', createdAt: 10, updatedAt: 20,
      draft: 'rascunho lateral', messages: [{role: 'user', content: [{type: 'text', text: texto}]}],
      delivery: {id: 'd1', status: 'accepted', at: 30}, contextDeliveredKey: 'k',
      context: {mainSession: 'tutor/ses_local_1', refs: [], study: {title: 'Lista', xopp: ''}, at: 40, digest: 'dig', key: 'ctx'},
      nativePath: '/fiel/conversations/opencode-y.json', session: null});
    salvarJson(path.join(fiel, 'sidechats', `${id}.json`), descritor('Oi'));
    salvarJson(path.join(fiel, 'sidechats', 'index.json'), {version: 1, mapping: {'/fiel/main.json': id}});
    const invokePorte = invokeLateralDisco(porte);
    await gravarDescritorLateral(invokePorte, descritor('Oi'));
    await gravarIndiceLateral(invokePorte, {'tutor/ses_local_1': id});
    const declarado = hashDe('fiel', fiel);
    assert.equal(hashDe('porte', porte), declarado);
    await gravarDescritorLateral(invokePorte, descritor('Outra fala'));
    const mudado = conferir(fiel, porte, declarado);
    assert.notEqual(mudado.ladoPorte.conferencia.hash, declarado);
    parReprovado(base, mudado.meta, declarado, mudado.ladoPorte.conferencia.hash);
  });
});

test('conversations/.turn: descritor + .turn na loja atual (fiel × porte) convergem; .turn alterado e boot em CAMPOS_DE_BOOT', async () => {
  await comBaseAsync(async (base) => {
    const {fiel, porte} = parBase(base);
    const nomeDescritor = `opencode-${UUID_SEED}.json`;
    const [descritor] = correspondencias(path.join(fiel, 'conversations'), nomeDescritor);
    assert.ok(descritor, 'descritor da semente ausente');
    const invokePorte = invokeConversaDisco(porte);
    const descritorPorte = path.join(porte, 'conversations', nomeDescritor);
    await gravarConversaNativa(invokePorte, lerJson(descritor));
    const pendente = {role: 'user', content: [{type: 'text', text: 'pergunta pendente'}]};
    const turno = {delivery: {id: 'd1', status: 'accepted'}, nativeEstablished: true,
      nativeTurns: [{user: 'u1', messageId: 'msg_1'}], pendingMessages: [pendente]};
    salvarJson(`${descritor}.turn`, turno);
    await escreverMetadadosTurno(invokePorte, nomeDescritor, {delivery: {id: 'd9', status: 'accepted'},
      nativeEstablished: true, nativeTurns: [{user: 'u1', messageId: 'msg_9'}], pendingMessages: [pendente]});
    const declarado = hashDe('fiel', fiel);
    assert.equal(hashDe('porte', porte), declarado);
    assert.equal(conferir(fiel, porte, declarado).meta.valido, true);
    // ordem de chaves do .turn não muda o hash
    salvarJson(`${descritor}.turn`, inverterChaves(lerJson(`${descritor}.turn`)));
    assert.equal(hashDe('fiel', fiel), declarado);
    // voláteis listados não mudam o hash
    const d = lerJson(descritor);
    Object.assign(d, {nativeSessionId: 'ses_mudou', started: 123, label: 'Outro rótulo', instruida: true, serverId: 'ses_x', legadoRaiz: 'legado:x'});
    salvarJson(descritor, d);
    const t = lerJson(`${descritor}.turn`);
    t.delivery.id = 'd-troca'; t.nativeTurns[0].messageId = 'msg-troca';
    salvarJson(`${descritor}.turn`, t);
    const dpVol = lerJson(descritorPorte);
    Object.assign(dpVol, {nativeSessionId: 'ses_outro', started: 456, label: 'Outro rótulo', instruida: true, serverId: 'ses_x', legadoRaiz: 'legado:x'});
    await gravarConversaNativa(invokePorte, dpVol);
    const tpVol = lerJson(`${descritorPorte}.turn`);
    tpVol.delivery.id = 'd-troca'; tpVol.nativeTurns[0].messageId = 'msg-troca';
    salvarJson(`${descritorPorte}.turn`, tpVol);
    assert.equal(hashDe('fiel', fiel), declarado);
    assert.equal(hashDe('porte', porte), declarado);
    // .turn alterado só num lado: campo de boot messages diverge e reprova o par (hash não muda por ser CAMPOS_DE_BOOT)
    const tOutro = lerJson(`${descritor}.turn`);
    tOutro.pendingMessages[0].content[0].text = 'mudou no .turn';
    salvarJson(`${descritor}.turn`, tOutro);
    const turnMudado = conferir(fiel, porte, declarado);
    assert.equal(turnMudado.ladoFiel.conferencia.hash, declarado);
    assert.equal(turnMudado.meta.valido, false);
    assert.ok(turnMudado.meta.divergenciaBoot.some((x) => x.startsWith('conversations[].messages')), JSON.stringify(turnMudado.meta.divergenciaBoot));
    comparadorRecusa(base, turnMudado.meta, 'conversations\\[\\]\\.messages');
    salvarJson(`${descritor}.turn`, t);
    // dado fora de CAMPOS_DE_BOOT alterado só num lado muda o hash e reprova o par
    const fdPreview = lerJson(descritor);
    fdPreview.preview = 'Outro título';
    salvarJson(descritor, fdPreview);
    const previewMudado = conferir(fiel, porte, declarado);
    assert.notEqual(previewMudado.ladoFiel.conferencia.hash, declarado);
    parReprovado(base, previewMudado.meta, declarado, previewMudado.ladoFiel.conferencia.hash);
    salvarJson(descritor, d);
    // boot simulado: .turn fundido no descritor e delivery uncertain nos dois lados (hash não muda; valores de boot conferem)
    const fd = lerJson(descritor);
    Object.assign(fd, {messages: [pendente], nativeEstablished: true, nativeTurns: [{user: 'u1', messageId: 'msg_1'}], delivery: {id: 'd1', status: 'uncertain'}});
    salvarJson(descritor, fd);
    unlinkSync(`${descritor}.turn`);
    const dpBoot = lerJson(descritorPorte);
    Object.assign(dpBoot, {messages: [pendente], nativeEstablished: true, nativeTurns: [{user: 'u1', messageId: 'msg_1'}], delivery: {id: 'd9', status: 'uncertain'}});
    await gravarConversaNativa(invokePorte, dpBoot);
    await limparLadoTurno(invokePorte, nomeDescritor);
    assert.equal(hashDe('fiel', fiel), declarado);
    assert.equal(hashDe('porte', porte), declarado);
    assert.equal(conferir(fiel, porte, declarado).meta.valido, true);
    // delivery divergente depois do boot: hash não muda, par inválido nomeando o campo de boot
    const dpOutro = lerJson(descritorPorte);
    dpOutro.delivery = {id: 'd9', status: 'accepted'};
    await gravarConversaNativa(invokePorte, dpOutro);
    const boot = conferir(fiel, porte, declarado);
    assert.equal(boot.ladoPorte.conferencia.hash, declarado);
    assert.equal(boot.meta.valido, false);
    assert.ok(boot.meta.divergenciaBoot.some((x) => x.startsWith('conversations[].delivery')), JSON.stringify(boot.meta.divergenciaBoot));
    comparadorRecusa(base, boot.meta, 'conversations\\[\\]\\.delivery');
  });
});

test('conversations: alterar o arquivo atual do porte (conversations/opencode-<uuid>.json) muda o hash e reprova o par', async () => {
  await comBaseAsync(async (base) => {
    const {fiel, porte} = parBase(base);
    const descritor = (preview) => criarConversaNativa({id: UUID_SEED, engine: 'opencode', courseId: 'curso-b1', started: INSTANTE, preview});
    const nome = `opencode-${UUID_SEED}.json`;
    salvarJson(path.join(fiel, 'conversations', nome), descritor('Conversa do porte'));
    const invokePorte = invokeConversaDisco(porte);
    await gravarConversaNativa(invokePorte, descritor('Conversa do porte'));
    const declarado = hashDe('fiel', fiel);
    assert.equal(hashDe('porte', porte), declarado);
    await gravarConversaNativa(invokePorte, descritor('Outro título'));
    const mudado = conferir(fiel, porte, declarado);
    assert.notEqual(mudado.ladoPorte.conferencia.hash, declarado);
    parReprovado(base, mudado.meta, declarado, mudado.ladoPorte.conferencia.hash);
  });
});

test('mesa-backup e ggb/<id>.b64: formatos dos dois layouts convergem; chave/valor alterado muda hash e reprova par', async () => {
  await comBaseAsync(async (base) => {
    const {fiel, porte} = parBase(base);
    salvarJson(path.join(fiel, 'mesa-backup.json'), {destination: '/backup/sintetico', auto: true, keep: 4, binaries: 'exclude'});
    salvarJson(path.join(porte, 'mesa-backup.json'), {binaries: 'exclude', keep: 4, auto: true, destination: '/backup/sintetico'});
    escrever(path.join(fiel, 'ggb', 'curso-b1.b64'), 'QUJDREVGRw==\n');
    const cachePorte = criarCacheGgb({invoke: invokeGgbDisco(porte)});
    await cachePorte.persist('curso-b1', 'QUJDREVGRw==');
    const declarado = hashDe('fiel', fiel);
    assert.equal(hashDe('porte', porte), declarado);
    assert.equal(conferir(fiel, porte, declarado).meta.valido, true);
    // ordem de chaves não muda
    salvarJson(path.join(fiel, 'mesa-backup.json'), inverterChaves(lerJson(path.join(fiel, 'mesa-backup.json'))));
    salvarJson(path.join(porte, 'mesa-backup.json'), inverterChaves(lerJson(path.join(porte, 'mesa-backup.json'))));
    salvarJson(path.join(porte, 'estado.json'), inverterChaves(lerJson(path.join(porte, 'estado.json'))));
    assert.equal(hashDe('fiel', fiel), declarado);
    assert.equal(hashDe('porte', porte), declarado);
    // backup alterado só no porte
    salvarJson(path.join(porte, 'mesa-backup.json'), {binaries: 'exclude', keep: 7, auto: true, destination: '/backup/sintetico'});
    const bkp = conferir(fiel, porte, declarado);
    assert.notEqual(bkp.ladoPorte.conferencia.hash, declarado);
    parReprovado(base, bkp.meta, declarado, bkp.ladoPorte.conferencia.hash);
    // restaura backup e altera bytes do ggb só no porte (arquivo atual ggb/<id>.b64)
    salvarJson(path.join(porte, 'mesa-backup.json'), {binaries: 'exclude', keep: 4, auto: true, destination: '/backup/sintetico'});
    await cachePorte.persist('curso-b1', 'QUJDRA==');
    const ggb = conferir(fiel, porte, declarado);
    assert.notEqual(ggb.ladoPorte.conferencia.hash, declarado);
    parReprovado(base, ggb.meta, declarado, ggb.ladoPorte.conferencia.hash);
  });
});

test('listas explícitas: CAMPOS_VOLATEIS_POR_PROCESSO cobre os seis dados legados e não há campo de boot solto', () => {
  assert.deepEqual(Object.keys(CAMPOS_VOLATEIS_POR_PROCESSO).sort(), ['activities', 'conversations', 'free', 'ggb', 'mesaBackup', 'sidechats']);
  for (const lista of Object.values(CAMPOS_VOLATEIS_POR_PROCESSO)) assert.equal(Object.isFrozen(lista), true);
  for (const lista of Object.values(CAMPOS_VOLATEIS_POR_PROCESSO)) {
    for (const campo of lista) assert.equal(typeof campo, 'string');
  }
  for (const campo of ['conversations[].delivery', 'conversations[].messages', 'conversations[].nativeEstablished',
    'conversations[].nativeTurns', 'free.workspaces[].nativePath', 'free.workspaces[].rev', 'free.workspaces[].updatedAt']) {
    assert.ok(CAMPOS_DE_BOOT.includes(campo), campo);
  }
});
