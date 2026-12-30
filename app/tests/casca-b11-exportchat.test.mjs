// @ts-check
/* B11-exportchat (P0 da revisão da área de biblioteca): o `exportChat`
   do porte gravava `exportacao-chat.md` via `casca_estudo_gravar`, sempre
   recusado pela lista fechada e pela exigência de JSON — nada era
   exportado. Aqui a fábrica (`apoio-shim.mjs`) prova o caminho fiel
   completo sobre fakes nomeados: descritor nativo sintético
   (`chat-export-host.cjs:56-65`) → corpo Markdown fiel (cabeçalho datado,
   `## Você`/`## OpenCode`, imagem marcada em data URL, envio só-imagem
   filtrado, ferramenta fora) → comando dedicado `casca_exportar_chat`
   (fake nomeado que grava como o Rust) → retorno
   `{saved,file}`/`{saved:false}` do contrato fiel, além do erro fiel de
   registro ausente e do stub nomeado com o tutor desligado. A segunda
   metade sobe o `window.desk` real do shim-boot e o bloco embutido do
   `casca.html`. A escrita do Rust em si é provada em cargo test
   (`estudo.rs`, `exportacao_grava_markdown_atomico_…`). */
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {criarMetodosTutor} from '../casca-real/apoio-shim.mjs';
import {uuidDeterministicoDe} from '../casca-real/loja-tutor.mjs';

/* ---- Fakes nomeados (fábrica) ---- */

/** @type {Map<string, string>} a loja do estudo como o Rust a guarda */
const arquivosEstudoFalsos = new Map();
/** @type {Array<[string, any]>} todo invoke que o shim fez, em ordem */
const invocacoesFalsas = [];
let idiomaFalso = 'pt-BR';
let cancelarExportacaoFalsa = false;
/** @type {string[]} */
const chamadasNomeadasFalsas = [];

const dirExportacaoFalso = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-exportchat-'));
after(() => fs.rmSync(dirExportacaoFalso, {recursive: true, force: true}));

/** O histórico sintético no formato do servidor fake (o mesmo que
 * `converterHistoricoTutor` consome): pergunta, resposta com pensamento
 * e ferramenta de leitura com página marcada, envio só-imagem e resposta. */
const historicoServidorFalso = {data: [
  {id: 'm1', type: 'user', text: 'Quanto é o limite de x→0 de (sen x)/x?', time: {created: 1}},
  {id: 'm2', type: 'assistant', time: {created: 2}, content: [
    {type: 'text', text: 'Vale 1.'},
    {type: 'thinking', thinking: 'pensamento que não entra'},
    {type: 'tool', id: 't1', name: 'mesa_ler_pdf', state: {
      status: 'completed',
      input: {pagina: 2, caminho: '/materias/Calculo/Aula 1.pdf', marcas: [{page: 2}]},
      content: [{type: 'image', data: 'QUJD', mimeType: 'image/png'}],
    }},
  ]},
  {id: 'm3', type: 'user', text: '[Só imagem]\nResponda de acordo com a imagem que mandei.', time: {created: 3}},
  {id: 'm4', type: 'assistant', content: [{type: 'text', text: 'Vejo uma reta.'}], time: {created: 4}},
]};

arquivosEstudoFalsos.set('tutor-sessoes.json', JSON.stringify({
  counter: 1, current: 'ses_local_1',
  sessions: [{id: 'ses_local_1', path: 'tutor/ses_local_1', label: 'Conversa 1', preview: '', started: 1, engine: 'opencode', origin: 'mesa', model: ''}],
  selecao: null, resumos: {},
}));

/* `exportChat` fiel lê o descritor nativo e resolve anexos externalizados
   (`chat-export-host.cjs:56-65`); nada de fallback de servidor. */
const ID_SESSAO_FALSA = uuidDeterministicoDe('ses_local_1');
const NOME_DESCRITOR_FALSO = `opencode-${ID_SESSAO_FALSA}.json`;
const CAMINHO_DESCRITOR_FALSO = path.join(dirExportacaoFalso, 'conversations', NOME_DESCRITOR_FALSO);
/** Estado no formato do `desk.json` fiel (`desk-state-sanitize`/`course-state-host`). */
const estadoExportacaoFalso = {
  courseId: 'calc', activeCourseId: 'calc', session: CAMINHO_DESCRITOR_FALSO,
  courseStates: {calc: {session: CAMINHO_DESCRITOR_FALSO, sessions: [{path: CAMINHO_DESCRITOR_FALSO, started: 1, preview: ''}]}},
};
const ANEXO_MARCADO_FALSO = `${'a'.repeat(64)}.png`;
const RELATIVO_ANEXO_FALSO = `conversations/attachments/opencode-${ID_SESSAO_FALSA}/${ANEXO_MARCADO_FALSO}`;
/** @type {Map<string, string>} descritores nativos do invoke fake */
const conversasFalsas = new Map([[NOME_DESCRITOR_FALSO, JSON.stringify({
  schemaVersion: 1, engine: 'opencode', id: ID_SESSAO_FALSA, nativeSessionId: 'ses_local_1',
  nativeEstablished: true, courseId: 'calc', started: 1, preview: '',
  messages: [
    {role: 'user', content: [{type: 'text', text: 'Quanto é o limite de x→0 de (sen x)/x?'}]},
    {role: 'assistant', content: [
      {type: 'text', text: 'Vale 1.'},
      {type: 'thinking', thinking: 'pensamento que não entra'},
      {type: 'toolCall', id: 't1', name: 'mesa_ler_pdf', arguments: {pagina: 2}},
    ]},
    {role: 'user', content: [{type: 'text', text: '[Só imagem]\nResponda de acordo com a imagem que mandei.'}]},
    {role: 'assistant', content: [
      {type: 'image', attachment: ANEXO_MARCADO_FALSO, mimeType: 'image/png', bytes: 3, source: 'mesa-pdf-mark:2:Aula 1.pdf'},
    ]},
    {role: 'assistant', content: [{type: 'text', text: 'Vejo uma reta.'}]},
  ],
})]]);

/** O invoke fake: lê a loja do estudo e grava a exportação como o comando
 * Rust dedicado (diálogo de salvar resolvido para a pasta temporária);
 * a regressão do P0 é um tripwire — `casca_estudo_gravar` com o nome
 * antigo (ou qualquer escrita do estudo neste caminho) falha o teste. */
const invokeFalsoExportacao = async (/** @type {string} */ comando, /** @type {any} */ args) => {
  invocacoesFalsas.push([comando, args]);
  if (comando === 'casca_estudo_ler') return arquivosEstudoFalsos.get(args.nome) ?? null;
  if (comando === 'casca_estudo_gravar') {
    throw new Error(`tripwire do P0: exportação não passa pelo estudo (${args.nome})`);
  }
  if (comando === 'casca_exportar_chat') {
    if (cancelarExportacaoFalsa) return {saved: false, file: null};
    const alvo = path.join(dirExportacaoFalso, args.nome);
    fs.writeFileSync(alvo, args.texto);
    return {saved: true, file: alvo};
  }
  if (comando === 'casca_conversa_ler') return conversasFalsas.get(String(args.nome || '')) ?? null;
  if (comando === 'casca_conversa_gravar') {
    conversasFalsas.set(String(args.nome || ''), String(args.texto || ''));
    return `/tmp/casca-teste-exportchat/conversations/${args.nome}`;
  }
  if (comando === 'casca_conversa_turno_remover') return false;
  if (comando === 'casca_legado_ler_base64') {
    return String(args.relativo || '') === RELATIVO_ANEXO_FALSO ? 'QUJD' : null;
  }
  if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca-teste-exportchat/runtime/opencode-workspaces/${args.id}`;
  return undefined;
};

/** O tutor fake pelo HTTP: o histórico da sessão sintética. */
const tutorHttpFalso = async (/** @type {string} */ metodo, /** @type {string} */ rota) => {
  if (metodo === 'GET' && rota.includes('/message')) return {status: 200, payload: historicoServidorFalso};
  if (metodo === 'POST' && rota === '/api/session') return {status: 200, payload: {}};
  return {status: 404, payload: null};
};

/** Os métodos do tutor da fábrica, com fakes nomeados em tudo que o
 * `exportChat` toca e no-ops nomeados no resto do contrato. */
function metodosTutorFalsos(/** @type {any} */ sobrescrever = {}) {
  return criarMetodosTutor({
    tutorLigado: () => true,
    registrarReal: () => {},
    registrarChamada: (/** @type {string} */ nome) => { chamadasNomeadasFalsas.push(nome); },
    stubNomeado: (/** @type {string} */ nome) => async () => { chamadasNomeadasFalsas.push(nome); return undefined; },
    garantirTutor: async () => {},
    tutorHttp: tutorHttpFalso,
    lerCatalogoTutor: async () => [],
    selecaoCorrenteTutor: async () => null,
    definirSelecaoTutor: async () => {},
    niveisTutor: () => [],
    estadoTutor: () => ({}),
    usoTutor: async () => null,
    metaTutor: () => ({}),
    tradutorTutor: null,
    emitirParaRenderer: () => {},
    invoke: invokeFalsoExportacao,
    lerEstado: () => estadoExportacaoFalso,
    aplicarEstado: (/** @type {Record<string, any>} */ patch) => { Object.assign(estadoExportacaoFalso, patch); },
    gravarEstado: async () => {},
    tutorBinario: () => '',
    dirCasca: () => dirExportacaoFalso,
    sessaoAtualTutor: async () => null,
    trocarSessaoAtual: () => {},
    capasDeSessao: () => [],
    idiomaUi: () => idiomaFalso,
    fatosExportacao: () => ({cursoId: 'calc', cursoNome: 'Cálculo/1'}),
    ...sobrescrever,
  });
}

test('exportChat grava o Markdown fiel no nome datado e devolve {saved,file}', async () => {
  const metodos = metodosTutorFalsos();
  const resultado = await metodos.exportChat();
  assert.equal(resultado.saved, true);
  assert.equal(path.dirname(resultado.file), dirExportacaoFalso);
  assert.match(path.basename(resultado.file), /^Mesa — Cálculo-1 — \d{4}-\d{2}-\d{2} \d{2}\.\d{2}\.md$/);
  assert.ok(fs.existsSync(resultado.file), 'o arquivo exportado existe no destino');

  const corpo = fs.readFileSync(resultado.file, 'utf8');
  assert.match(corpo, /^# Summa — Cálculo\/1\n\nExportado em \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z\n\n/);
  assert.match(corpo, /## Você\n\nQuanto é o limite de x→0 de \(sen x\)\/x\?/);
  assert.match(corpo, /## OpenCode\n\nVale 1\./);
  assert.match(corpo, /## OpenCode\n\n!\[Página 2 de Aula 1\.pdf com marcas do tutor\]\(data:image\/png;base64,QUJD\)/);
  assert.match(corpo, /## OpenCode\n\nVejo uma reta\.\n$/);
  assert.doesNotMatch(corpo, /pensamento que não entra/, 'pensamento não entra no arquivo');
  assert.doesNotMatch(corpo, /mesa_ler_pdf|toolCall/, 'ferramenta não entra no arquivo');
  assert.doesNotMatch(corpo, /Só imagem|Responda de acordo/, 'envio só-imagem leva só a imagem (#109 fiel)');
  assert.ok(invocacoesFalsas.some(([c]) => c === 'casca_exportar_chat'), 'o comando dedicado foi chamado');
});

test('exportChat cancelado no diálogo devolve {saved:false} e não grava nada', async () => {
  cancelarExportacaoFalsa = true;
  try {
    const antes = fs.readdirSync(dirExportacaoFalso).length;
    const resultado = await metodosTutorFalsos().exportChat();
    assert.deepEqual(resultado, {saved: false});
    assert.equal(fs.readdirSync(dirExportacaoFalso).length, antes, 'nada foi gravado');
  } finally {
    cancelarExportacaoFalsa = false;
  }
});

test('exportChat sem conversa na loja devolve o erro fiel do registro ausente (pt e en)', async () => {
  const guardado = conversasFalsas.get(NOME_DESCRITOR_FALSO);
  conversasFalsas.delete(NOME_DESCRITOR_FALSO);
  try {
    await assert.rejects(
      metodosTutorFalsos().exportChat(),
      /O registro desta sessão está indisponível\. O arquivo foi preservado; comece outra sessão\./,
    );
    idiomaFalso = 'en';
    await assert.rejects(
      metodosTutorFalsos().exportChat(),
      /The record of this session is unavailable\. The file was kept; start another session\./,
    );
  } finally {
    idiomaFalso = 'pt-BR';
    if (guardado === undefined) conversasFalsas.delete(NOME_DESCRITOR_FALSO);
    else conversasFalsas.set(NOME_DESCRITOR_FALSO, guardado);
  }
});

test('exportChat com o tutor desligado rejeita com o recordMissing fiel (não finge sucesso)', async () => {
  /* Rebase da S1 sobre a mainline: desligado não cai mais no stub que
     resolvia `undefined`; lança o `err.opencode.recordMissing` fiel
     (followup R12, DECISÃO D21), logado pelo nome. */
  chamadasNomeadasFalsas.length = 0;
  const metodos = metodosTutorFalsos({tutorLigado: () => false});
  await assert.rejects(
    () => metodos.exportChat(),
    /O registro desta sessão está indisponível\. O arquivo foi preservado; comece outra sessão\./,
  );
  assert.deepEqual(chamadasNomeadasFalsas, ['exportChat']);
});

test('exportChat sem ponte usa recoverNativeConversation: ausente vira recordMissing e corrompido lança o erro do descritor (chat-export-host.cjs:59-60)', async () => {
  const guardado = conversasFalsas.get(NOME_DESCRITOR_FALSO);
  const semPonte = () => metodosTutorFalsos({ponteTutorSubida: () => false});
  try {
    conversasFalsas.delete(NOME_DESCRITOR_FALSO);
    await assert.rejects(
      () => semPonte().exportChat(),
      /O registro desta sessão está indisponível\. O arquivo foi preservado; comece outra sessão\./,
    );
    conversasFalsas.set(NOME_DESCRITOR_FALSO, '{corrompido');
    await assert.rejects(
      () => semPonte().exportChat(),
      (/** @type {any} */ erro) => {
        assert.match(String(erro?.message), /Descritor de sessão inválido: opencode-/);
        assert.equal(erro?.code, 'CLAUDE_DESCRIPTOR_INVALID');
        return true;
      },
    );
  } finally {
    if (guardado === undefined) conversasFalsas.delete(NOME_DESCRITOR_FALSO);
    else conversasFalsas.set(NOME_DESCRITOR_FALSO, guardado);
  }
});

/* ---- Fiação no shim-boot (window.desk real, invoke fake) ---- */

/** @type {Map<string, string>} */
const arquivosDesk = new Map(arquivosEstudoFalsos);
const conversasDesk = new Map(conversasFalsas);
const dirDesk = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-exportchat-desk-'));
after(() => fs.rmSync(dirDesk, {recursive: true, force: true}));

/* O idioma virgem do porte segue o locale (R5), como a 1.5.3: o Node
   desta máquina resolve en-US e os textos sairiam em inglês. O harness
   fixa pt-BR antes de subir o shim-boot (mesmo padrão do R2). */
Object.defineProperty(globalThis, 'navigator', {
  value: {language: 'pt-BR', languages: ['pt-BR'], platform: 'MacIntel', userAgent: 'teste-exportchat-desk'},
  configurable: true,
});
globalThis.window = globalThis;
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    if (comando === 'casca_config') {
      const caminhoDesk = path.join(dirDesk, 'conversations', NOME_DESCRITOR_FALSO);
      return {dir: dirDesk, estadoJson: JSON.stringify({courseId: 'calc', activeCourseId: 'calc', session: caminhoDesk,
        courseStates: {calc: {session: caminhoDesk, sessions: [{path: caminhoDesk, started: 1, preview: ''}]}}}),
      pdf: null, medir: false, tutorFake: true, tutorBinario: '', capturarDisponivel: true};
    }
    if (comando === 'casca_gravar_estado') return undefined;
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_estudo_ler') return arquivosDesk.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') throw new Error(`tripwire do P0 no window.desk: ${args.nome}`);
    if (comando === 'casca_conversa_ler') return conversasDesk.get(String(args.nome || '')) ?? null;
    if (comando === 'casca_conversa_gravar') {
      conversasDesk.set(String(args.nome || ''), String(args.texto || ''));
      return path.join(dirDesk, 'conversations', String(args.nome || ''));
    }
    if (comando === 'casca_conversa_turno_remover') return false;
    if (comando === 'casca_legado_ler_base64') {
      return String(args.relativo || '') === RELATIVO_ANEXO_FALSO ? 'QUJD' : null;
    }
    if (comando === 'casca_tutor_pasta_conversa') return path.join(dirDesk, 'runtime', 'opencode-workspaces', args.id);
    if (comando === 'casca_tutor_http') {
      const rota = String(args.rota || '');
      if (rota.includes('/message')) return {status: 200, payload: historicoServidorFalso};
      return {status: 200, payload: {data: []}};
    }
    if (comando === 'casca_exportar_chat') {
      const alvo = path.join(dirDesk, args.nome);
      fs.writeFileSync(alvo, args.texto);
      return {saved: true, file: alvo};
    }
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;
/* Sem `await` aqui: o módulo precisa terminar de declarar os testes antes
   de o runner começar (os hooks `after` apagariam os diretórios no meio). */
const prontoDesk = desk.init();

test('window.desk.exportChat exporta a conversa da loja com o cabeçalho da matéria da casca', async () => {
  await prontoDesk;
  assert.equal(typeof desk.exportChat, 'function');
  const resultado = await desk.exportChat();
  assert.equal(resultado.saved, true);
  assert.match(path.basename(resultado.file), /^Mesa — Estudo \(B\.1\) — \d{4}-\d{2}-\d{2} \d{2}\.\d{2}\.md$/);
  const corpo = fs.readFileSync(resultado.file, 'utf8');
  assert.match(corpo, /^# Summa — Estudo \(B\.1\)\n/);
  assert.match(corpo, /## Você\n\nQuanto é o limite/);
  assert.match(corpo, /## OpenCode\n\nVale 1\./);
});

test('window.desk.exportChat sem conversa na loja rejeita com o erro fiel (não cria sessão vazia)', async () => {
  await prontoDesk;
  const guardado = conversasDesk.get(NOME_DESCRITOR_FALSO);
  conversasDesk.delete(NOME_DESCRITOR_FALSO);
  try {
    await assert.rejects(desk.exportChat(), /O registro desta sessão está indisponível/);
  } finally {
    if (guardado === undefined) conversasDesk.delete(NOME_DESCRITOR_FALSO);
    else conversasDesk.set(NOME_DESCRITOR_FALSO, guardado);
  }
});

/* ---- O bloco clássico EMBUTIDO no casca.html (o que o WKWebView roda) ---- */
test('bloco embutido do casca.html tem o exportChat novo (inexistente rejeita com o erro fiel)', async () => {
  const {readFileSync} = await import('node:fs');
  const {dirname, join} = await import('node:path');
  const {fileURLToPath} = await import('node:url');
  const vm = await import('node:vm');
  const raizPort = dirname(dirname(fileURLToPath(import.meta.url)));
  const html = readFileSync(join(raizPort, 'casca.html'), 'utf8').replace(/\r\n/g, '\n');
  const inicio = html.indexOf('<script>\n/* Shim');
  const bloco = html.slice(inicio, html.indexOf('\n</script>', inicio)).slice(html.slice(inicio).indexOf('>') + 1);
  const contexto = {
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    TextEncoder, URL, URLSearchParams, crypto: globalThis.crypto,
    navigator: {language: 'pt-BR', languages: ['pt-BR'], platform: 'MacIntel', userAgent: 'teste-exportchat'},
    location: {href: 'tauri://localhost/casca.html?tema=claro', search: '?tema=claro'},
  };
  contexto.window = contexto;
  contexto.globalThis = contexto;
  contexto.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
      if (comando === 'casca_config') return {dir: '/tmp/casca-teste-exportchat-bloco', estadoJson: null, pdf: null, medir: false, tutorFake: true, tutorBinario: '', capturarDisponivel: true};
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_estudo_ler') return null;
      return undefined;
    },
  };
  vm.createContext(contexto);
  vm.runInContext(bloco, contexto, {filename: 'bloco-exportchat.js', timeout: 20000});
  const deskEmbutido = contexto.window.desk;
  assert.equal(typeof deskEmbutido.exportChat, 'function');
  /* O boot embutido é assíncrono (config pelo invoke): antes de assentar,
     o Proxy/stub resolve `undefined`; espera-se o desfecho real. */
  let desfecho;
  for (let tentativa = 0; tentativa < 500 && desfecho === undefined; tentativa += 1) {
    desfecho = await deskEmbutido.exportChat().catch((erro) => erro);
    if (desfecho === undefined) await new Promise((resolve) => setTimeout(resolve, 10));
  }
  /* `instanceof Error` não vale entre realms (o erro vem do VM): vale a mensagem. */
  assert.match(String(desfecho?.message || desfecho), /O registro desta sessão está indisponível\. O arquivo foi preservado; comece outra sessão\./);
});
