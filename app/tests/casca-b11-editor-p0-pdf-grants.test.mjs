// @ts-check
/* B.11 editor P0 (revisão da área do editor/tinta, achado 1): PDF aberto
   por diálogo ou solto no leitor concede no ato, como o `addSingle` do
   host fiel (`pdf-grants.cjs` + `pdf-host.cjs`), e a partir daí anota
   (lista `allowed()` das anotações) e lê pelo tutor (`exact` do
   `resolveTutorPdf`, nunca a pasta). O shim-boot sobe com fakes
   nomeados dos comandos `casca_*` (a validação do solto e o resolver
   moram no Rust e têm testes cargo); o fluxo é o real do renderer:
   `openDroppedPDF`/`openPDF` → `studyNotesSave` sem save do painel no
   meio, e pedido `pdf-page` da mesa → `casca_pdf_resolver`. No Node,
   depois do resolver o pdf.js não carrega (sem DOM): o erro que volta
   é esse, nomeado — a autorização é provada nos argumentos do resolver. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {criarConcessoesLeitor} from '../casca-real/pdf-grants-shim.mjs';
import {nucleos, ajudantes} from '../casca-real/nucleos-casca.mjs';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PROVA = '/iso/prova.pdf';
const SOLTO = '/fora/Solto.pdf';
const DIALOGO = '/fora2/Escolhido.pdf';
const nomeBase = (/** @type {string} */ caminho) => caminho.split('/').pop() || 'PDF';

/* ---- unidade: a semântica do `createPdfGrants` fiel ---- */

test('concessões: avulso e biblioteca com a precedência da fiel (addLibrary tira o avulso; addSingle ignora quem é biblioteca)', () => {
  const grants = criarConcessoesLeitor();
  grants.concederAvulso('/dl/Lista.pdf');
  assert.deepEqual(grants.avulsos(), ['/dl/Lista.pdf']);
  assert.deepEqual(grants.autorizados(), ['/dl/Lista.pdf']);
  grants.concederBiblioteca(['/dl/Lista.pdf', '/materia/Aula.pdf']);
  assert.deepEqual(grants.avulsos(), [], 'promovido a biblioteca sai dos avulsos');
  assert.deepEqual(grants.biblioteca(), ['/dl/Lista.pdf', '/materia/Aula.pdf']);
  grants.concederAvulso('/dl/Lista.pdf');
  assert.deepEqual(grants.avulsos(), [], 'biblioteca não volta a avulso');
  grants.concederAvulso('');
  grants.concederAvulso(null);
  grants.concederBiblioteca([]);
  assert.deepEqual(grants.autorizados(), ['/dl/Lista.pdf', '/materia/Aula.pdf']);
});

test('concessões: reiniciar limpa e repovoa (restaurado fora da biblioteca volta como avulso, como no reset fiel)', () => {
  const grants = criarConcessoesLeitor();
  grants.concederAvulso('/fora/Antigo.pdf');
  grants.concederBiblioteca(['/materia/Aula.pdf']);
  grants.reiniciar({
    biblioteca: ['/materia/Aula.pdf'],
    restaurados: ['/materia/Aula.pdf', '/fora/Restaurado.pdf', ''],
  });
  assert.deepEqual(grants.biblioteca(), ['/materia/Aula.pdf']);
  assert.deepEqual(grants.avulsos(), ['/fora/Restaurado.pdf'], 'o antigo some; o restaurado volta só por inteiro');
});

/* ---- boot do shim com fakes nomeados ---- */

/** @type {Array<[string, any]>} */
const comandos = [];
/** @type {{id: string, resultado: any}[]} */
const respostasMesa = [];
/** @type {Map<string, any[]>} */
const ouvintesFake = new Map();
/** @type {Map<string, string>} */
const lojaEstudoFake = new Map();

/** Concessões simuladas no host (S1-B: o resolver não recebe listas do renderer). */
const hostBibFake = new Set([PROVA]);
const hostAvulsosFake = new Set();

/** O resolver fake espelha o Rust (`casca_pdf_resolver`): usa só o estado do
 *  host (exato por inteiro, biblioteca libera a pasta irmã), ignorando o IPC. */
function resolverPdfFakeFiel(/** @type {any} */ args) {
  const alvo = String(args?.caminho || '');
  const dirDe = (/** @type {string} */ p) => p.split('/').slice(0, -1).join('/');
  if (hostAvulsosFake.has(alvo) || hostBibFake.has(alvo)) return {caminho: alvo, mtimeMs: 1, tamanho: 10};
  for (const b of hostBibFake) {
    if (dirDe(b) === dirDe(alvo)) return {caminho: alvo, mtimeMs: 1, tamanho: 10};
  }
  throw new Error(`PDF recusado: recebi ${JSON.stringify(alvo)}. Para autorizar outro arquivo, abra-o na Mesa.`);
}

globalThis.__summaB7 = {nucleos, ajudantes};
globalThis.window = globalThis;
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI__ = {
  event: {
    listen: async (/** @type {string} */ canal, /** @type {any} */ fn) => {
      if (!ouvintesFake.has(canal)) ouvintesFake.set(canal, []);
      ouvintesFake.get(canal)?.push(fn);
      return () => {};
    },
  },
};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    comandos.push([comando, args]);
    if (comando === 'casca_config') {
      return {
        dir: '/tmp/casca-editor-p0', medir: false, tutorFake: true,
        tutorBinario: '', capturarDisponivel: true, pdf: PROVA,
        estadoJson: JSON.stringify({
          pdfs: [{path: PROVA, page: 1, zoom: 1}], courseId: 'curso-b1', session: 'sessao-editor-p0',
        }),
      };
    }
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_retomada_ler') return null;
    if (comando === 'casca_estudo_ler') return lojaEstudoFake.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { lojaEstudoFake.set(args.nome, args.texto); return null; }
    if (comando === 'casca_abrir_pdf') { hostAvulsosFake.add(DIALOGO); return {name: nomeBase(DIALOGO), path: DIALOGO}; }
    if (comando === 'casca_pdf_soltado_validar') { if (args.promoverLeitor !== false) hostAvulsosFake.add(args.caminho); return {name: nomeBase(args.caminho), path: args.caminho}; }
    if (comando === 'casca_chat_pdf_concedidos') return [];
    if (comando === 'casca_pdf_resolver') return resolverPdfFakeFiel(args);
    if (comando === 'casca_mesa_responder') { respostasMesa.push(args); return null; }
    if (comando === 'casca_tutor_http') return {status: 200, payload: {data: {}}};
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;

/**
 * Anota sobre `caminho` pela delegação real do boot (`studyNotesSave`).
 * @param {string} caminho @param {string} nota
 */
async function anotarSobre(caminho, nota) {
  return desk.studyNotesSave({
    mode: 'add',
    item: {
      kind: 'note', quote: 'trecho da pagina', note: nota,
      ref: {name: nomeBase(caminho), rel: nomeBase(caminho), path: caminho, page: 1},
    },
  });
}

test('boot: init sobe com o PDF de partida restaurado', async () => {
  const dados = await desk.init();
  assert.equal(dados?.courseId, 'curso-b1');
});

test('P0: solto no leitor anota na hora, sem save do painel no meio (antes recusava annotUnauthorized)', async () => {
  const solto = await desk.openDroppedPDF({name: 'Solto.pdf', caminhoTauri: SOLTO}, 0);
  assert.deepEqual(solto, {name: 'Solto.pdf', path: SOLTO});
  const salvo = await anotarSobre(SOLTO, 'nota do solto');
  assert.equal(salvo.items.length, 1);
  assert.equal(salvo.items[0].ref.path, SOLTO);
  const bruto = JSON.parse(lojaEstudoFake.get('pdf-notes.json') || '{}');
  assert.ok(Object.values(bruto).flat().some((item) => item.note === 'nota do solto'), 'a tinta ficou na loja isolada');
});

test('P0: aberto pelo diálogo anota na hora, sem save do painel no meio', async () => {
  const aberto = await desk.openPDF();
  assert.deepEqual(aberto, {name: 'Escolhido.pdf', path: DIALOGO});
  const salvo = await anotarSobre(DIALOGO, 'nota do dialogo');
  assert.ok(salvo.items.some((item) => item.note === 'nota do dialogo' && item.ref.path === DIALOGO));
});

test('P0: caminho nunca aberto continua recusado e nada grava (a lista não afrouxa)', async () => {
  const antes = lojaEstudoFake.get('pdf-notes.json');
  await assert.rejects(
    anotarSobre('/fora/NuncaAberto.pdf', 'nota do cofre'),
    /não está na biblioteca autorizada desta matéria/,
  );
  assert.equal(lojaEstudoFake.get('pdf-notes.json'), antes, 'a recusa não tocou a loja');
});

test('P0: o tutor recebe solto e diálogo como exact (só eles, nunca a pasta) e sem PDF recusado', async () => {
  /* `settings` sobe o transporte uma vez na sessão (registra o canal
     `casca-mesa-pedido`); o pedido pdf-page é o caminho do `ler_pdf`. */
  await desk.settings({}).catch(() => {});
  const handler = (ouvintesFake.get('casca-mesa-pedido') || [])[0];
  assert.ok(handler, 'o canal casca-mesa-pedido foi registrado');
  handler({payload: {id: 'editor-p0-1', kind: 'pdf-page', path: SOLTO, first: 1, last: 1}});
  for (let i = 0; i < 100 && !respostasMesa.length; i++) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  assert.equal(respostasMesa.length, 1, 'a mesa respondeu ao pedido');
  assert.equal(respostasMesa[0].id, 'editor-p0-1');
  const [resolver] = comandos.filter(([c]) => c === 'casca_pdf_resolver');
  assert.ok(resolver, 'o executor chamou o resolver Rust');
  assert.equal(resolver[1].caminho, SOLTO);
  assert.equal(typeof resolver[1].sessao, 'string', 'a sessão segue para o host consultar chatpdf');
  assert.ok(!('biblioteca' in resolver[1]), 'S1-B: biblioteca não vem mais do renderer');
  assert.ok(!('exatos' in resolver[1]), 'S1-B: exatos não vêm mais do renderer');
  assert.ok(hostAvulsosFake.has(SOLTO), 'o solto entra como avulso no host');
  assert.ok(hostAvulsosFake.has(DIALOGO), 'o do diálogo entra como avulso no host');
  assert.ok(!hostAvulsosFake.has('/fora/Irmao.pdf'), 'o irmão do solto não entra: avulso não libera a pasta');
  assert.ok(!hostBibFake.has(SOLTO), 'avulso não vira biblioteca');
  assert.ok(hostBibFake.has(PROVA), 'a biblioteca segue a de partida');
  /* Depois do resolver, o pdf.js pede DOM (ausente no Node): o erro é
     esse — nunca o "PDF recusado" da autorização. */
  const erro = String(respostasMesa[0].resultado?.error || '');
  assert.ok(!erro.includes('PDF recusado'), `o tutor não recusou o PDF: ${erro}`);
  assert.match(erro, /document is not defined/);
});

test('P0: concessão do leitor não vira concessão de chat (nenhum casca_chat_pdf_conceder nos fluxos de abertura)', () => {
  assert.ok(
    !comandos.some(([c]) => c === 'casca_chat_pdf_conceder'),
    'abrir/soltar no leitor concede no registro do leitor, não no do chat (R4 intocado)',
  );
});

test('fiação: o módulo das concessões está embutido na casca.html gerada', () => {
  const html = readFileSync(path.join(RAIZ, 'casca.html'), 'utf8');
  assert.ok(html.includes('concederAvulso'), 'pdf-grants-shim embutido pelo gerador');
  assert.ok(html.includes('reiniciarConcessoesLeitor'), 'o reset do boot está no bloco gerado');
});
