// @ts-check
/* R4 (revisão geral B.11): anexar PDF pela bandeja do chat — no porte o
   `attachChatPDF` era stub (`undefined` via Proxy) e o envio nunca
   reautorizava. Aqui o shim-boot sobe com o fake de invoke dos comandos
   `casca_chat_pdf_*` (a lógica Rust é provada em `cargo test` no
   `chatpdf.rs`): caminho carimbado/picker validam, contam e concedem
   nesta ordem; erro fiel sobe sem conceder. E o `prompt` do tutor
   passa pelo `autorizarPdfsChat`: autorizado entra no corpo, não
   autorizado recusa sem POSTar, sumido sai do bloco com o motivo no
   log — sem a dependência, o comportamento antigo segue (harnesses). */
import test from 'node:test';
import assert from 'node:assert/strict';

import {criarMetodosTutor} from '../casca-real/apoio-shim.mjs';

/** @type {Array<[string, any]>} */
const comandos = [];
let validarErro = null;
let concederErro = null;
let escolhaCaminho = null;
let contarValor = 7;
let contarErro = null;
globalThis.__summaContarPaginasPdf = async () => {
  if (contarErro) throw contarErro;
  return contarValor;
};

function resetarChatPdf() {
  comandos.length = 0;
  validarErro = null;
  concederErro = null;
  escolhaCaminho = null;
  contarValor = 7;
  contarErro = null;
}

/** @param {string} caminho @returns {string} o nome base do caminho */
function nomeBase(caminho) {
  return caminho.split('/').pop() || 'PDF';
}

globalThis.window = globalThis;
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    comandos.push([comando, args]);
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-teste-r4', estadoJson: null, pdf: null, medir: false, tutorFake: false, tutorBinario: '', capturarDisponivel: true};
    }
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_retomada_ler') return null;
    if (comando === 'casca_chat_pdf_validar') {
      if (validarErro) throw new Error(validarErro);
      return {name: nomeBase(args.caminho), path: args.caminho};
    }
    if (comando === 'casca_chat_pdf_conceder') {
      if (concederErro) throw new Error(concederErro);
      return {name: nomeBase(args.caminho), path: `${args.caminho}-real`};
    }
    if (comando === 'casca_escolher') return {caminho: escolhaCaminho, nativo: true};
    if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca-teste-r4/runtime/opencode-workspaces/${args.id}`;
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;

test('R4: caminho carimbado valida, conta e concede nesta ordem, devolvendo {name, path, pages}', async () => {
  resetarChatPdf();
  const anexado = await desk.attachChatPDF({name: 'Aula.pdf', caminhoTauri: '/tmp/Aula.pdf'});
  assert.deepEqual(anexado, {name: 'Aula.pdf', path: '/tmp/Aula.pdf-real', pages: 7});
  const ordem = comandos.map(([c]) => c).filter((c) => c.startsWith('casca_chat_pdf') || c === 'casca_escolher');
  assert.deepEqual(ordem, ['casca_chat_pdf_validar', 'casca_chat_pdf_conceder']);
  const conceder = comandos.find(([c]) => c === 'casca_chat_pdf_conceder');
  assert.equal(conceder[1].caminho, '/tmp/Aula.pdf');
  assert.equal(conceder[1].dirCasca, '/tmp/casca-teste-r4');
  assert.equal(typeof conceder[1].sessao, 'string');
  assert.ok(conceder[1].sessao.length > 0, 'a concessão é chaveada pela sessão corrente');
});

test('R4: File sem caminho (o <input> do WKWebView) usa o picker nativo da casca', async () => {
  resetarChatPdf();
  escolhaCaminho = '/tmp/Escolhido.pdf';
  contarValor = 3;
  const anexado = await desk.attachChatPDF({name: 'Aula.pdf', type: 'application/pdf'});
  assert.deepEqual(anexado, {name: 'Escolhido.pdf', path: '/tmp/Escolhido.pdf-real', pages: 3});
  const picker = comandos.find(([c]) => c === 'casca_escolher');
  assert.ok(picker, 'o picker nativo abriu uma vez');
  assert.equal(picker[1].tipo, 'pdf');
  assert.equal(picker[1].campo, 'chat');
  assert.ok(comandos.some(([c]) => c === 'casca_chat_pdf_conceder'));
});

test('R4: picker cancelado é o notFile fiel e nada é concedido', async () => {
  resetarChatPdf();
  escolhaCaminho = null;
  await assert.rejects(
    desk.attachChatPDF({name: 'Aula.pdf', type: 'application/pdf'}),
    /err\.chatpdf\.notFile/,
  );
  assert.ok(!comandos.some(([c]) => c === 'casca_chat_pdf_validar' || c === 'casca_chat_pdf_conceder'));
});

test('R4: arquivo não-PDF sem caminho recusa na hora, sem abrir o picker', async () => {
  resetarChatPdf();
  await assert.rejects(
    desk.attachChatPDF({name: 'foto.png', type: 'image/png'}),
    /err\.chatpdf\.notFile/,
  );
  assert.ok(!comandos.some(([c]) => c === 'casca_escolher'), 'o picker não abriu para imagem');
});

test('R4: erro de validação do Rust sobe fiel e a concessão não acontece', async () => {
  resetarChatPdf();
  validarErro = 'O arquivo não contém um cabeçalho PDF válido.';
  await assert.rejects(
    desk.attachChatPDF({name: 'Falso.pdf', caminhoTauri: '/tmp/Falso.pdf'}),
    /O arquivo não contém um cabeçalho PDF válido\./,
  );
  assert.ok(!comandos.some(([c]) => c === 'casca_chat_pdf_conceder'), 'sem conceder após a recusa');
});

test('R4: falha ao contar vira unreadable fiel e não concede', async () => {
  resetarChatPdf();
  contarErro = new Error('InvalidPDF: xref quebrado');
  await assert.rejects(
    desk.attachChatPDF({name: 'Aula.pdf', caminhoTauri: '/tmp/Aula.pdf'}),
    /err\.chatpdf\.unreadable.*Aula\.pdf.*InvalidPDF: xref quebrado/,
  );
  assert.ok(!comandos.some(([c]) => c === 'casca_chat_pdf_conceder'));
});

test('R4: contagem fora de 1..100000 é o pages inválido fiel e não concede', async () => {
  resetarChatPdf();
  contarValor = 0;
  await assert.rejects(
    desk.attachChatPDF({name: 'Aula.pdf', caminhoTauri: '/tmp/Aula.pdf'}),
    /err\.chatpdf\.pages.*0$/,
  );
  contarValor = undefined;
  await assert.rejects(
    desk.attachChatPDF({name: 'Aula.pdf', caminhoTauri: '/tmp/Aula.pdf'}),
    /err\.chatpdf\.pages.*null/,
  );
  assert.ok(!comandos.some(([c]) => c === 'casca_chat_pdf_conceder'));
});

/* ---- o envio: `authorizePdfsChat` no prompt do tutor ------------------ */

/**
 * @param {(pdfs: any[]) => Promise<any>} autorizarImpl a reautorização fake
 * @returns {{metodos: any, prompts: any[], chamadas: Array<[string, any]>, autorizacoes: any[]}}
 */
function tutorParaTeste(autorizarImpl) {
  /** @type {any[]} */
  const prompts = [];
  /** @type {Array<[string, any]>} */
  const chamadas = [];
  /** @type {any[]} */
  const autorizacoes = [];
  const metodos = criarMetodosTutor({
    tutorLigado: () => true,
    registrarReal: () => {},
    registrarChamada: (/** @type {string} */ nome, /** @type {any} */ detalhe) => chamadas.push([nome, detalhe]),
    stubNomeado: () => async () => undefined,
    garantirTutor: async () => {},
    tutorHttp: async (/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {any} */ corpo) => {
      if (metodo === 'POST' && rota.endsWith('/prompt')) {
        prompts.push(corpo);
        return {status: 200, payload: {data: {id: 'msg-r4', type: 'user'}}};
      }
      if (metodo === 'POST' && rota.endsWith('/api/session')) return {status: 200, payload: {data: {id: corpo?.id}}};
      if (metodo === 'GET' && rota.includes('/message')) return {status: 200, payload: []};
      if (metodo === 'GET' && rota.includes('/mcp')) {
        return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
      }
      return {status: 200, payload: {}};
    },
    lerCatalogoTutor: async () => [],
    selecaoCorrenteTutor: async () => null,
    definirSelecaoTutor: async () => {},
    niveisTutor: () => [],
    estadoTutor: () => ({}),
    usoTutor: async () => null,
    metaTutor: () => ({}),
    tradutorTutor: {
      aguardarAceite: () => {},
      recusar: () => {},
      abrirTurno: () => {},
      ocupado: () => false,
      compactando: () => false,
    },
    emitirParaRenderer: () => {},
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
      if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
      if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca-teste-r4/runtime/opencode-workspaces/${args.id}`;
      return undefined;
    },
    tutorBinario: () => '',
    dirCasca: () => '/tmp/casca-teste-r4',
    sessaoAtualTutor: async () => null,
    trocarSessaoAtual: () => {},
    capasDeSessao: () => [],
    ...(autorizarImpl ? {
      autorizarPdfsChat: async (/** @type {any[]} */ pdfs) => {
        autorizacoes.push(pdfs);
        return await autorizarImpl(pdfs);
      },
    } : {}),
  });
  return {metodos, prompts, chamadas, autorizacoes};
}

const fatoAula = {name: 'Aula.pdf', path: '/tmp/Aula.pdf', pages: 7};

test('R4: o payload do tutor contém o anexo reautorizado (bloco com nome, páginas e caminho)', async () => {
  const {metodos, prompts, autorizacoes} = tutorParaTeste(async () => ({pdfs: [fatoAula], ignorados: []}));
  await metodos.prompt({text: 'leia este pdf', pdfs: [fatoAula]});
  assert.equal(autorizacoes.length, 1, 'o envio reautorizou uma vez');
  assert.equal(prompts.length, 1, 'o prompt POSTou uma vez');
  const texto = String(prompts[0].text);
  assert.ok(texto.includes('[PDFs anexados a esta mensagem]'), 'o bloco de PDFs anexados está no corpo');
  assert.ok(texto.includes('Aula.pdf'), 'o nome do anexo está no bloco');
  assert.ok(texto.includes('/tmp/Aula.pdf'), 'o caminho do anexo está no bloco');
  assert.ok(texto.includes('leia este pdf'), 'o texto do aluno segue junto');
});

test('R4: PDF não autorizado recusa o envio inteiro — nenhum POST de prompt', async () => {
  const {metodos, prompts} = tutorParaTeste(async () => {
    throw new Error('PDF recusado: Aula.pdf não foi anexado nesta sessão. Solte o arquivo na sessão de novo.');
  });
  await assert.rejects(
    metodos.prompt({text: 'leia', pdfs: [fatoAula]}),
    /não foi anexado nesta sessão/,
  );
  assert.equal(prompts.length, 0, 'nada foi enviado ao tutor');
});

test('R4: concedido sumido sai do bloco com o motivo no log; o outro anexo segue', async () => {
  const fatoSumido = {name: 'Sumido.pdf', path: '/tmp/Sumido.pdf', pages: 2};
  const {metodos, prompts, chamadas} = tutorParaTeste(async () => ({
    pdfs: [fatoAula],
    ignorados: ['Não foi possível ler Sumido.pdf (ENOENT).'],
  }));
  await metodos.prompt({text: 'leia', pdfs: [fatoSumido, fatoAula]});
  const texto = String(prompts[0].text);
  assert.ok(texto.includes('/tmp/Aula.pdf'), 'o anexo vivo seguiu no bloco');
  assert.ok(!texto.includes('Sumido.pdf'), 'o sumido não entrou no bloco');
  const registro = chamadas.find(([nome]) => nome === 'chatPdfAutorizar');
  assert.ok(registro, 'o motivo do pulo foi ao log nomeado');
  assert.ok(String(registro[1]).includes('Sumido.pdf'));
});

test('R4: sem a dependência de autorização, o bloco vai como antes (harnesses antigos)', async () => {
  // @ts-ignore o fake recebe null de propósito: a chave nem entra nas deps
  const {metodos, prompts, autorizacoes} = tutorParaTeste(null);
  await metodos.prompt({text: 'leia', pdfs: [fatoAula]});
  assert.equal(autorizacoes.length, 0, 'nenhuma reautorização aconteceu');
  assert.equal(prompts.length, 1, 'o envio seguiu sem a dependência');
  assert.ok(String(prompts[0].text).includes('/tmp/Aula.pdf'), 'o bloco antigo entrou direto');
});
