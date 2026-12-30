// @ts-check
/* Adoção de pacote importado pela fiação real do shim (`shareImportCourse`):
   mescla por matéria de review/bookmarks/resume/pdf-notes, adoção das
   conversas como transcrição, recusas locais com as mensagens fiéis, config
   gravada por último e rollback quando algo falha. Tudo sintético em pasta
   temporária. */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {LOJAS_ADOCAO, criarFakeInvokeAdocaoNode, subirShimAdocaoNode} from './apoio-adocao-pacote.mjs';

const RELOGIO = 1700000000000;
const CONVERSA_CLAUDE_ID = '11111111-1111-4111-8111-111111111111';
const CONVERSA_OPENCODE_ID = '22222222-2222-4222-8222-222222222222';
const IMPORT_ID = '0123456789abcdef0123456789abcdef';

function baseTemporaria(rotulo) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), `summa-adocao-${rotulo}-`));
  const dirCasca = path.join(base, 'casca');
  fs.mkdirSync(dirCasca, {recursive: true});
  return {base, dirCasca, limpar: () => fs.rmSync(base, {recursive: true, force: true})};
}

function escrever(base, rel, conteudo) {
  const abs = path.join(base, rel);
  fs.mkdirSync(path.dirname(abs), {recursive: true});
  fs.writeFileSync(abs, typeof conteudo === 'string' ? conteudo : JSON.stringify(conteudo));
  return abs;
}

function retrato(dir) {
  /** @type {Record<string, string>} */
  const mapa = {};
  const andar = (atual) => {
    if (!fs.existsSync(atual)) return;
    for (const entrada of fs.readdirSync(atual, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
      const cheio = path.join(atual, entrada.name);
      const rel = path.relative(dir, cheio).split(path.sep).join('/');
      if (entrada.isSymbolicLink()) mapa[rel] = `link:${fs.readlinkSync(cheio)}`;
      else if (entrada.isDirectory()) andar(cheio);
      else mapa[rel] = fs.readFileSync(cheio, 'base64');
    }
  };
  andar(dir);
  return mapa;
}

/* O `guarded` fiel (`study-backup-host.cjs:9-10`) persiste o estado ANTES da
   operação (`main.cjs:270`, `persist:()=>persist(true)`): o `estado.json`
   escrito pela guarda não é escrita da adoção. O retrato da adoção compara o
   runtime inteiro menos ele. */
function retratoDaAdocao(dir) {
  const mapa = retrato(dir);
  delete mapa['estado.json'];
  return mapa;
}

function assertEstadoSemCursoAdotado(dir) {
  const estado = JSON.parse(fs.readFileSync(path.join(dir, 'estado.json'), 'utf8'));
  assert.equal(Object.hasOwn(estado.courseStates || {}, 'materia-nova-1'), false,
    'a adoção que falhou não gravou estado do curso importado (o estado no disco é o da guarda)');
}

/** Pacote sintético já importado no destino (formato do resultado do Rust/1.5.3). */
function montarPacote({base, cursoId = 'materia-nova-1', nomePasta = 'Importada', imagem = null}) {
  const destino = path.join(base, 'importados', nomePasta);
  const materialsDir = path.join(destino, 'materiais');
  const learningDir = path.join(destino, 'estudo');
  const storeDir = path.join(destino, 'mesa');
  const conversationsDir = path.join(destino, 'conversas');
  fs.mkdirSync(materialsDir, {recursive: true});
  fs.mkdirSync(learningDir, {recursive: true});
  fs.mkdirSync(storeDir, {recursive: true});
  fs.mkdirSync(path.join(conversationsDir, 'claude'), {recursive: true});
  const aulaPdf = escrever(materialsDir, 'aula.pdf', '%PDF-1.4 sintetico');
  const xopp = escrever(learningDir, 'estudo.xopp', 'xopp-sintetico');
  escrever(learningDir, '_state.md', '# Estado sintético\n');
  escrever(storeDir, 'review.json', [{
    question: 'Derive x² sintético', attempt: '2x', difficulty: 'media',
    ref: {name: 'aula.pdf', page: 2, path: aulaPdf},
  }]);
  escrever(storeDir, 'bookmarks.json', [{name: 'Limites', path: aulaPdf, page: 3}]);
  escrever(storeDir, 'resume.json', {stopped: 'parei aqui', next: 'seguir a lista', exercise: '', xopp, pages: []});
  escrever(storeDir, 'pdf-notes.json', [{
    id: 'n-importada', kind: 'nota', quote: 'trecho', note: 'observação',
    ref: {name: 'aula.pdf', rel: 'aula.pdf', path: aulaPdf, page: 1},
    createdAt: RELOGIO, updatedAt: RELOGIO,
  }]);
  const arquivoConversa = 'conversas/claude/claude-' + CONVERSA_CLAUDE_ID + '.json';
  const conteudoUsuario = [{type: 'text', text: 'oi'}];
  if (imagem) {
    conteudoUsuario.push({
      type: 'image', data: imagem.data, mimeType: imagem.mimeType,
      ...(imagem.source ? {source: imagem.source} : {}),
    });
  }
  escrever(destino, arquivoConversa, {
    schemaVersion: 1, engine: 'claude', id: CONVERSA_CLAUDE_ID,
    nativeSessionId: '33333333-3333-4333-8333-333333333333', nativeEstablished: false,
    courseId: cursoId, started: RELOGIO, preview: 'Conversa importada',
    messages: [{role: 'user', content: conteudoUsuario}],
  });
  const resultado = {
    imported: true, destination: destino, courseId: cursoId, importId: IMPORT_ID,
    materialsDir, learningDir, storeDir, conversationsDir,
    files: 6,
    record: {
      format: 1, courseId: cursoId,
      conversations: [{
        engine: 'claude', resume: 'exported-transcript', nativeResume: false,
        file: arquivoConversa, originalName: 'conversa.json',
        id: CONVERSA_CLAUDE_ID, nativeSessionId: '33333333-3333-4333-8333-333333333333',
      }],
    },
  };
  const arquivo = path.join(base, 'sintetico.mesa-materia');
  fs.writeFileSync(arquivo, 'zip-sintetico');
  return {resultado, arquivo, pasta: path.join(base, 'importados'), destino, materialsDir, learningDir, storeDir};
}

async function subir({sufixo, dirCasca, pacote, configInicial, estadoInicial, antesDeImportar}) {
  fs.writeFileSync(path.join(dirCasca, 'config.json'), JSON.stringify(configInicial, null, 2));
  fs.writeFileSync(path.join(dirCasca, 'estado.json'), JSON.stringify(estadoInicial, null, 2));
  if (antesDeImportar) antesDeImportar(dirCasca);
  let resultadoImportado = pacote.resultado;
  /** @type {Array<Record<string, unknown>>} */
  const escolhas = [];
  /** @type {Array<[string, Record<string, unknown>]>} */
  const invocacoesPacote = [];
  const extras = {
    casca_escolher: (args) => {
      escolhas.push(args);
      if (args?.tipo === 'pasta-criar' || args?.tipo === 'pasta') return {caminho: pacote.pasta};
      if (args?.tipo === 'mesa-materia') return {caminho: pacote.arquivo};
      return null;
    },
    casca_pacote_preparar: (args) => {
      invocacoesPacote.push(['preparar', args]);
      return {
        destination: {dir: pacote.destino, name: 'Importada', renamed: false},
        counts: {files: 6, bytes: 10, materials: 1, learning: 2, conversations: 1, stores: 4},
        conversations: [], courseId: resultadoImportado.courseId,
      };
    },
    casca_pacote_importar: (args) => {
      invocacoesPacote.push(['importar', args]);
      return resultadoImportado;
    },
    casca_copia_config_ler: () => ({}),
    casca_copia_listar: () => [],
    casca_copia_status_ler: () => ({}),
    casca_copia_atividade: () => 0,
  };
  const fake = criarFakeInvokeAdocaoNode({dirCasca, extras});
  const {desk} = await subirShimAdocaoNode({sufixo, invoke: fake.invoke});
  await desk.init();
  await desk.backupPickFolder();
  await desk.sharePickFile();
  return {
    desk, fake, escolhas, invocacoesPacote,
    dirigirImportado: (/** @type {any} */ r) => { resultadoImportado = r; },
  };
}

const CONFIG_BASE = {
  vaultPath: '', runtimePath: '', piPath: '', claudePath: '', xournalPath: '', opencodePath: '',
  courses: [], hiddenCourses: [], desk: {},
};
const ESTADO_BASE = {courseId: '', activeCourseId: '', session: '', courseStates: {}, pdfs: []};

test('shim real: adoção instala os quatro stores, conversa em transcrição, estado e grava a config por último', async () => {
  const amb = baseTemporaria('sucesso');
  const pacote = montarPacote({base: amb.base});
  try {
    const {desk, fake, escolhas, invocacoesPacote} = await subir({sufixo: 'sucesso', dirCasca: amb.dirCasca, pacote, configInicial: CONFIG_BASE, estadoInicial: ESTADO_BASE});
    const importado = await desk.shareImportCourse({file: pacote.arquivo, directory: pacote.pasta});
    assert.equal(importado.courseId, 'materia-nova-1');
    assert.equal(importado.importId, IMPORT_ID, 'importId do host segue no resultado da adoção');
    assert.equal(escolhas.find((e) => e.tipo === 'pasta-criar')?.campo, 'backup');
    assert.equal(escolhas.find((e) => e.tipo === 'mesa-materia')?.campo, 'pacote');
    assert.ok(invocacoesPacote.some(([tipo]) => tipo === 'importar'), 'importar invocou o Rust');
    for (const [tipo, args] of invocacoesPacote) {
      assert.deepEqual(Object.keys(args).sort(), ['arquivo', 'nome', 'pastaDestino'], `${tipo}: contrato curado sem runtime`);
    }
    assert.ok(Array.isArray(importado.data?.visibleCourses) && importado.data.visibleCourses.some((/** @type {any} */ c) => c.id === 'materia-nova-1'),
      'o retorno é o initialData com a matéria adotada');
    const ler = (rel) => JSON.parse(fs.readFileSync(path.join(amb.dirCasca, rel), 'utf8'));
    assert.deepEqual(ler('estudo/review.json')['materia-nova-1'], [{
      question: 'Derive x² sintético', attempt: '2x', difficulty: 'media',
      ref: {name: 'aula.pdf', page: 2, path: pacote.materialsDir + path.sep + 'aula.pdf'},
    }]);
    assert.deepEqual(ler('bookmarks.json')['materia-nova-1'], [{name: 'Limites', path: pacote.materialsDir + path.sep + 'aula.pdf', page: 3}]);
    assert.equal(ler('resume.json')['materia-nova-1'].xopp, pacote.learningDir + path.sep + 'estudo.xopp');
    assert.deepEqual(ler('estudo/pdf-notes.json')['materia-nova-1'], [{
      id: 'n-importada', kind: 'nota', quote: 'trecho', note: 'observação',
      ref: {name: 'aula.pdf', rel: 'aula.pdf', path: pacote.materialsDir + path.sep + 'aula.pdf', page: 1},
      createdAt: RELOGIO, updatedAt: RELOGIO,
    }]);
    const config = ler('config.json');
    assert.deepEqual(config.courses, [{id: 'materia-nova-1', name: 'Importada', path: pacote.materialsDir}]);
    const estado = JSON.parse(fake.controle.chamadas.includes('casca_gravar_estado') ? fs.readFileSync(path.join(amb.dirCasca, 'estado.json'), 'utf8') : '{}');
    const estadoCurso = estado?.courseStates?.['materia-nova-1'];
    assert.equal(path.basename(path.dirname(String(estadoCurso?.session))), 'conversations', 'courseStates guarda a sessão adotada');
    assert.ok(path.basename(String(estadoCurso?.session)).startsWith('claude-') && path.basename(String(estadoCurso?.session)).endsWith('.json'));
    assert.equal(estadoCurso.sessions.length, 1);
    assert.equal(estadoCurso.session, estadoCurso.sessions[0].path);
    const conversas = fs.readdirSync(path.join(amb.dirCasca, 'conversations')).filter((n) => /^claude-.*\.json$/.test(n));
    assert.equal(conversas.length, 1);
    const descritor = JSON.parse(fs.readFileSync(path.join(amb.dirCasca, 'conversations', conversas[0]), 'utf8'));
    assert.equal(descritor.engine, 'claude');
    assert.equal(descritor.nativeEstablished, false);
    assert.equal(descritor.courseId, 'materia-nova-1');
    assert.equal(descritor.preview, 'Conversa importada');
    assert.deepEqual(descritor.messages, [{role: 'user', content: [{type: 'text', text: 'oi'}]}]);
    const chamadas = fake.controle.chamadas;
    const iConfig = chamadas.indexOf('casca_config_gravar');
    assert.ok(iConfig > chamadas.lastIndexOf('casca_adocao_gravar_loja'), 'a config é gravada depois das lojas');
    assert.ok(iConfig > chamadas.indexOf('casca_adocao_criar_conversa'), 'a config é gravada depois das conversas');
    assert.ok(chamadas.indexOf('casca_adocao_desfazer') === -1, 'sucesso não desfaz');
    assert.equal(fs.existsSync(path.join(amb.dirCasca, 'estudo', 'tutor-sessoes.json')), false);
    assert.equal(fs.existsSync(path.join(amb.dirCasca, 'estudo', 'activities.json')), false);
  } finally {
    amb.limpar();
  }
});

test('shim real: adoção preserva store de outras matérias e conversa já existente', async () => {
  const amb = baseTemporaria('outras');
  const pacote = montarPacote({base: amb.base});
  const existenteId = '44444444-4444-4444-8444-444444444444';
  try {
    const {desk} = await subir({
      sufixo: 'outras', dirCasca: amb.dirCasca, pacote, configInicial: CONFIG_BASE, estadoInicial: ESTADO_BASE,
      antesDeImportar: (dir) => {
        escrever(dir, 'estudo/review.json', {outra: [{question: 'antiga'}]});
        escrever(dir, 'bookmarks.json', {outra: [{name: 'velho.pdf', path: '/x/velho.pdf', page: 1}]});
        escrever(dir, 'resume.json', {outra: {stopped: 'ontem', next: 'depois', exercise: '', xopp: '', pages: []}});
        escrever(dir, 'estudo/pdf-notes.json', {outra: [{id: 'n-outra', kind: 'nota', quote: 'q', note: 'n', ref: {name: 'v.pdf', rel: 'v.pdf', path: '/v.pdf', page: 1}, createdAt: 1, updatedAt: 1}]});
        escrever(dir, `conversations/opencode-${existenteId}.json`, JSON.stringify({
          schemaVersion: 1, engine: 'opencode', id: existenteId, nativeSessionId: null, nativeEstablished: false,
          courseId: 'outra', started: 1, preview: 'já estava aqui', messages: [],
        }));
      },
    });
    await desk.shareImportCourse({file: pacote.arquivo, directory: pacote.pasta});
    const ler = (rel) => JSON.parse(fs.readFileSync(path.join(amb.dirCasca, rel), 'utf8'));
    assert.deepEqual(ler('estudo/review.json').outra, [{question: 'antiga'}]);
    assert.equal(ler('estudo/review.json')['materia-nova-1'].length, 1);
    assert.deepEqual(ler('bookmarks.json').outra, [{name: 'velho.pdf', path: '/x/velho.pdf', page: 1}]);
    assert.equal(ler('bookmarks.json')['materia-nova-1'].length, 1);
    assert.equal(ler('resume.json').outra.stopped, 'ontem');
    assert.equal(ler('resume.json')['materia-nova-1'].stopped, 'parei aqui');
    assert.deepEqual(ler('estudo/pdf-notes.json').outra, [{id: 'n-outra', kind: 'nota', quote: 'q', note: 'n', ref: {name: 'v.pdf', rel: 'v.pdf', path: '/v.pdf', page: 1}, createdAt: 1, updatedAt: 1}]);
    assert.equal(ler('estudo/pdf-notes.json')['materia-nova-1'].length, 1);
    const convs = fs.readdirSync(path.join(amb.dirCasca, 'conversations'));
    assert.ok(convs.includes(`opencode-${existenteId}.json`), 'conversa existente fica intacta');
    assert.ok(convs.some((n) => /^claude-.*\.json$/.test(n)), 'conversa nova adotada');
  } finally {
    amb.limpar();
  }
});

test('shim real: falha ao gravar a config reverte todos os arquivos aos bytes de antes e apaga as conversas criadas', async () => {
  const amb = baseTemporaria('rollback');
  const pacote = montarPacote({base: amb.base});
  try {
    const {desk, fake} = await subir({
      sufixo: 'rollback', dirCasca: amb.dirCasca, pacote, configInicial: CONFIG_BASE, estadoInicial: ESTADO_BASE,
      antesDeImportar: (dir) => {
        escrever(dir, 'estudo/review.json', {outra: [{question: 'antiga'}]});
        escrever(dir, 'bookmarks.json', {outra: [{name: 'velho.pdf', path: '/x/velho.pdf', page: 1}]});
        escrever(dir, 'resume.json', {outra: {stopped: 'ontem', next: 'depois', exercise: '', xopp: '', pages: []}});
        escrever(dir, 'estudo/pdf-notes.json', {outra: [{id: 'n-outra', kind: 'nota', quote: 'q', note: 'n', ref: {name: 'v.pdf', rel: 'v.pdf', path: '/v.pdf', page: 1}, createdAt: 1, updatedAt: 1}]});
      },
    });
    const antes = retratoDaAdocao(amb.dirCasca);
    fake.controle.falharConfigGravar = true;
    await assert.rejects(
      () => desk.shareImportCourse({file: pacote.arquivo, directory: pacote.pasta}),
      (/** @type {any} */ erro) => erro?.message === 'falha sintética ao gravar a configuração',
      'a falha da config aborta a adoção com o erro visível',
    );
    assert.deepEqual(retratoDaAdocao(amb.dirCasca), antes, 'runtime volta byte a byte ao estado anterior (lojas, conversa, config e estado)');
    assertEstadoSemCursoAdotado(amb.dirCasca);
    const chamadas = fake.controle.chamadas;
    const iConfig = chamadas.indexOf('casca_config_gravar');
    assert.ok(chamadas.lastIndexOf('casca_adocao_gravar_loja') < iConfig, 'as lojas são escritas antes da tentativa da config');
    assert.ok(chamadas.indexOf('casca_adocao_criar_conversa') !== -1 && chamadas.indexOf('casca_adocao_criar_conversa') < iConfig, 'a conversa é criada antes da config');
    assert.ok(chamadas.indexOf('casca_adocao_desfazer') > iConfig, 'o rollback roda depois da falha');
  } finally {
    amb.limpar();
  }
});

test('shim real: store local com link simbólico é recusado com a mensagem fiel sem tocar nada', async (t) => {
  const amb = baseTemporaria('symlink');
  const pacote = montarPacote({base: amb.base});
  try {
    const alvo = escrever(amb.base, 'alvo-review.json', {outra: []});
    let linkou = true;
    const {desk, fake} = await subir({
      sufixo: 'symlink', dirCasca: amb.dirCasca, pacote, configInicial: CONFIG_BASE, estadoInicial: ESTADO_BASE,
      antesDeImportar: (dir) => {
        fs.mkdirSync(path.join(dir, 'estudo'), {recursive: true});
        try {
          fs.symlinkSync(alvo, path.join(dir, 'estudo', 'review.json'), 'file');
        } catch {
          linkou = false;
        }
      },
    });
    if (!linkou) { t.skip('symlink indisponível neste sistema'); return; }
    const antes = retratoDaAdocao(amb.dirCasca);
    await assert.rejects(
      () => desk.shareImportCourse({file: pacote.arquivo, directory: pacote.pasta}),
      (/** @type {any} */ erro) => erro?.message === 'Dados locais review.json são um link simbólico; importação não aplicada.',
    );
    assert.deepEqual(retratoDaAdocao(amb.dirCasca), antes);
    assert.deepEqual(JSON.parse(fs.readFileSync(alvo, 'utf8')), {outra: []}, 'o alvo do link não é tocado');
    assert.equal(fake.controle.gravacoesConfig, 0);
  } finally {
    amb.limpar();
  }
});

test('shim real: JSON local ilegível ou inválido recusa com as mensagens fiéis e reverte o já escrito', async () => {
  const amb = baseTemporaria('json-invalido');
  const pacote = montarPacote({base: amb.base});
  try {
    const um = await subir({
      sufixo: 'json-ilegivel', dirCasca: amb.dirCasca, pacote, configInicial: CONFIG_BASE, estadoInicial: ESTADO_BASE,
      antesDeImportar: (dir) => escrever(dir, 'estudo/review.json', '{quebrado'),
    });
    await assert.rejects(
      () => um.desk.shareImportCourse({file: pacote.arquivo, directory: pacote.pasta}),
      (/** @type {any} */ erro) => erro?.message === 'Dados locais review.json ilegíveis: o arquivo não é JSON. Importação não aplicada.',
    );
    assert.equal(um.fake.controle.gravacoesConfig, 0);
    const amb2 = baseTemporaria('json-invalido2');
    try {
      const dois = await subir({
        sufixo: 'json-invalido', dirCasca: amb2.dirCasca, pacote, configInicial: CONFIG_BASE, estadoInicial: ESTADO_BASE,
        antesDeImportar: (dir) => escrever(dir, 'bookmarks.json', [1, 2]),
      });
      const antes = retratoDaAdocao(amb2.dirCasca);
      await assert.rejects(
        () => dois.desk.shareImportCourse({file: pacote.arquivo, directory: pacote.pasta}),
        (/** @type {any} */ erro) => erro?.message === 'Dados locais bookmarks.json inválidos: recebido array(2); esperado object. Importação não aplicada.',
      );
      assert.deepEqual(retratoDaAdocao(amb2.dirCasca), antes, 'review.json escrito antes é removido no rollback');
      assert.equal(fs.existsSync(path.join(amb2.dirCasca, 'estudo', 'review.json')), false, 'review.json não existia antes e não fica');
    } finally {
      amb2.limpar();
    }
  } finally {
    amb.limpar();
  }
});

test('shim real: conversa fora da pasta do pacote é recusada e só claude/opencode viram transcrição', async () => {
  const amb = baseTemporaria('conversa-fora');
  const pacote = montarPacote({base: amb.base});
  try {
    const {desk, fake, dirigirImportado} = await subir({
      sufixo: 'conversa-fora', dirCasca: amb.dirCasca, pacote, configInicial: CONFIG_BASE, estadoInicial: ESTADO_BASE,
    });
    const original = pacote.resultado;
    dirigirImportado({
      ...original,
      record: {
        ...original.record,
        conversations: [
          ...original.record.conversations,
          {engine: 'claude', file: '../fora.json', originalName: 'fora.json'},
        ],
      },
    });
    const antes = retratoDaAdocao(amb.dirCasca);
    await assert.rejects(
      () => desk.shareImportCourse({file: pacote.arquivo, directory: pacote.pasta}),
      (/** @type {any} */ erro) => erro?.message === 'Sessão importada fora da pasta do pacote: recebido "../fora.json"; esperado um arquivo dentro de conversations/.',
    );
    assert.deepEqual(retratoDaAdocao(amb.dirCasca), antes, 'conversa criada antes da entrada inválida é apagada e as lojas voltam');
    assert.equal(fake.controle.chamadas.includes('casca_adocao_desfazer'), true);
  } finally {
    amb.limpar();
  }

  const amb2 = baseTemporaria('conversa-pi');
  const pacote2 = montarPacote({base: amb2.base});
  try {
    const {desk, dirigirImportado} = await subir({
      sufixo: 'conversa-pi', dirCasca: amb2.dirCasca, pacote: pacote2, configInicial: CONFIG_BASE, estadoInicial: ESTADO_BASE,
    });
    const original = pacote2.resultado;
    dirigirImportado({
      ...original,
      record: {
        ...original.record,
        conversations: [
          ...original.record.conversations,
          {engine: 'pi', file: 'conversas/pi/pi-1.jsonl', originalName: 'pi-1.jsonl'},
        ],
      },
    });
    const importado = await desk.shareImportCourse({file: pacote2.arquivo, directory: pacote2.pasta});
    assert.ok(importado.data?.visibleCourses?.some((/** @type {any} */ c) => c.id === 'materia-nova-1'));
    const convs = fs.readdirSync(path.join(amb2.dirCasca, 'conversations')).filter((n) => /^claude-.*\.json$/.test(n));
    assert.equal(convs.length, 1, 'só a conversa claude válida vira transcrição; pi é pulada sem ler arquivo');
  } finally {
    amb2.limpar();
  }
});

test('shim real: id repetido em live.courses recusa err.course.importExists antes de qualquer leitura/escrita da adoção', async () => {
  const amb = baseTemporaria('repetido');
  const pacote = montarPacote({base: amb.base});
  try {
    const existente = path.join(amb.base, 'materia-existente');
    fs.mkdirSync(existente, {recursive: true});
    const config = {...CONFIG_BASE, courses: [{id: 'materia-nova-1', name: 'Existente', path: existente}]};
    const {desk, fake} = await subir({sufixo: 'repetido', dirCasca: amb.dirCasca, pacote, configInicial: config, estadoInicial: ESTADO_BASE});
    const antes = retratoDaAdocao(amb.dirCasca);
    await assert.rejects(
      () => desk.shareImportCourse({file: pacote.arquivo, directory: pacote.pasta}),
      (/** @type {any} */ erro) => erro?.message === 'A matéria importada já existe.',
    );
    assert.deepEqual(retratoDaAdocao(amb.dirCasca), antes);
    assert.equal(fake.controle.chamadas.some((/** @type {string} */ c) => c.startsWith('casca_adocao_')), false);
    assert.equal(fake.controle.gravacoesConfig, 0);
  } finally {
    amb.limpar();
  }
});

test('shim real: adoção preserva extras crus do config.json como writeConfigPreservingExtras', async () => {
  const amb = baseTemporaria('config-extras');
  const pacote = montarPacote({base: amb.base});
  try {
    const existente = path.join(amb.base, 'materia-existente');
    fs.mkdirSync(existente, {recursive: true});
    const configBruto = {
      ...CONFIG_BASE,
      futuroTop: {versao: 7, chaves: ['a', 'b']},
      courses: [{id: 'materia-existente', name: 'Existente', path: existente, futureCourseExtra: {porId: true}}],
      desk: {
        ...CONFIG_BASE.desk,
        futureDeskExtra: 'mantido no desk',
        panels: [
          {label: 'Painel A', prefer: ['aula.pdf'], toggle: 'notas', futurePanelExtra: {indice: 0}},
          {label: 'Painel B', prefer: [], toggle: 'livro', futurePanelExtra: 1},
        ],
      },
    };
    const {desk} = await subir({sufixo: 'config-extras', dirCasca: amb.dirCasca, pacote, configInicial: configBruto, estadoInicial: ESTADO_BASE});
    await desk.shareImportCourse({file: pacote.arquivo, directory: pacote.pasta});
    const config = JSON.parse(fs.readFileSync(path.join(amb.dirCasca, 'config.json'), 'utf8'));
    assert.deepEqual(config.futuroTop, {versao: 7, chaves: ['a', 'b']}, 'extra desconhecido no topo preservado');
    assert.equal(config.desk.futureDeskExtra, 'mantido no desk', 'extra desconhecido em desk preservado');
    assert.deepEqual(config.desk.panels[0].futurePanelExtra, {indice: 0}, 'extra desconhecido em desk.panels[0] preservado');
    assert.equal(config.desk.panels[1].futurePanelExtra, 1, 'extra desconhecido em desk.panels[1] preservado');
    assert.equal(config.desk.panels[0].label, 'Painel A');
    assert.equal(config.desk.panels[1].label, 'Painel B');
    const existenteSalva = config.courses.find((/** @type {any} */ curso) => curso.id === 'materia-existente');
    assert.deepEqual(existenteSalva?.futureCourseExtra, {porId: true}, 'extra desconhecido de courses[i] preservado por id');
    assert.equal(existenteSalva?.name, 'Existente');
    const nova = config.courses.find((/** @type {any} */ curso) => curso.id === 'materia-nova-1');
    assert.deepEqual(nova, {id: 'materia-nova-1', name: 'Importada', path: pacote.materialsDir});
    assert.equal(Object.hasOwn(nova, 'futureCourseExtra'), false);
    const conhecidasTopo = new Set(['vaultPath', 'runtimePath', 'piPath', 'claudePath', 'xournalPath', 'opencodePath', 'courses', 'hiddenCourses', 'desk', 'futuroTop']);
    assert.deepEqual(Object.keys(config).filter((chave) => !conhecidasTopo.has(chave)), [], 'nenhuma chave top-level além do normalizado e do extra');
  } finally {
    amb.limpar();
  }
});

test('shim real: adoção externaliza imagem base64 em anexo por conteúdo como a 1.5.3', async () => {
  const amb = baseTemporaria('imagem-anexo');
  const bytes = Buffer.from('PNG-SINTETICO-ADOCAO-IMAGEM', 'utf8');
  const hash = crypto.createHash('sha256').update(bytes).digest('hex');
  const anexo = `${hash}.png`;
  const imagem = {data: bytes.toString('base64'), mimeType: 'image/png', source: 'recorte sintetico'};
  const pacote = montarPacote({base: amb.base, imagem});
  try {
    const {desk} = await subir({sufixo: 'imagem-anexo', dirCasca: amb.dirCasca, pacote, configInicial: CONFIG_BASE, estadoInicial: ESTADO_BASE});
    await desk.shareImportCourse({file: pacote.arquivo, directory: pacote.pasta});
    const conversas = fs.readdirSync(path.join(amb.dirCasca, 'conversations')).filter((nome) => /^claude-.*\.json$/.test(nome));
    assert.equal(conversas.length, 1);
    const nomeDescritor = conversas[0];
    const idConversa = nomeDescritor.slice(0, -'.json'.length);
    const descritor = JSON.parse(fs.readFileSync(path.join(amb.dirCasca, 'conversations', nomeDescritor), 'utf8'));
    const parte = descritor.messages[0].content.find((/** @type {any} */ item) => item.type === 'image');
    assert.deepEqual(parte, {
      type: 'image', attachment: anexo, mimeType: 'image/png', source: 'recorte sintetico', bytes: bytes.length,
    }, 'a mensagem guarda a referência do anexo, sem data inline');
    assert.equal(Object.hasOwn(parte, 'data'), false);
    assert.equal(fs.readFileSync(path.join(amb.dirCasca, 'conversations', nomeDescritor), 'utf8').includes(imagem.data), false, 'os bytes base64 não ficam no descritor');
    const arquivoAnexo = path.join(amb.dirCasca, 'conversations', 'attachments', idConversa, anexo);
    assert.equal(fs.readFileSync(arquivoAnexo).equals(bytes), true, 'arquivo em conversations/attachments/<conversa>/<sha256>.png');
  } finally {
    amb.limpar();
  }
});

test('shim real: falha ao gravar a config com imagem desfaz também o anexo criado pela adoção', async () => {
  const amb = baseTemporaria('imagem-rollback');
  const bytes = Buffer.from('PNG-SINTETICO-ROLLBACK', 'utf8');
  const imagem = {data: bytes.toString('base64'), mimeType: 'image/png'};
  const pacote = montarPacote({base: amb.base, imagem});
  try {
    const {desk, fake} = await subir({sufixo: 'imagem-rollback', dirCasca: amb.dirCasca, pacote, configInicial: CONFIG_BASE, estadoInicial: ESTADO_BASE});
    const antes = retratoDaAdocao(amb.dirCasca);
    fake.controle.falharConfigGravar = true;
    await assert.rejects(
      () => desk.shareImportCourse({file: pacote.arquivo, directory: pacote.pasta}),
      (erro) => /** @type {any} */ (erro)?.message === 'falha sintética ao gravar a configuração',
    );
    assert.ok(fake.controle.chamadas.includes('casca_conversa_anexo_gravar'), 'a adoção externalizou o anexo antes da config');
    assert.deepEqual(retratoDaAdocao(amb.dirCasca), antes, 'rollback remove descritor e pasta de anexos da conversa criada');
    assertEstadoSemCursoAdotado(amb.dirCasca);
  } finally {
    amb.limpar();
  }
});
