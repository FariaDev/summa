// @ts-check
/* R1 (revisão geral B.11, P0): "Fim do dia" salvava sem gravar — no porte,
   `endDaySave`/`resumeClear` não existiam e o Proxy do shim resolvia
   `undefined`, fechando o diálogo como sucesso. Aqui o shim-boot sobe com
   um fake de invoke que guarda o registro como o Rust (`retomada.rs`,
   provado em cargo test): salvar pelo shim persiste, o `init` relê o
   mesmo texto no payload (com o filtro de biblioteca do host fiel) e
   limpar apaga. Erro do Rust sobe ao renderer (diálogo aberto), como lá. */
import test from 'node:test';
import assert from 'node:assert/strict';

/** @type {Array<[string, any]>} */
const comandos = [];
/** @type {Map<string, any>} */
const lojaRetomada = new Map();
globalThis.window = globalThis;
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    comandos.push([comando, args]);
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-teste-r1', estadoJson: null, pdf: '/tmp/curso/a.pdf', medir: false, tutorFake: false, tutorBinario: '', capturarDisponivel: true};
    }
    if (comando === 'casca_pending_ler') {
      return {items: [], attachments: [], pdfs: [], held: false, live: false};
    }
    if (comando === 'casca_retomada_gravar') {
      const registro = args.registro;
      if (!registro?.stopped?.trim() || !registro?.next?.trim()) {
        throw new Error('Preencha onde parei e o próximo passo.');
      }
      const salvo = {
        stopped: registro.stopped.trim(), next: registro.next.trim(),
        exercise: registro.exercise || '', xopp: registro.xopp || '',
        pages: (registro.pages || []).filter((/** @type {any} */ p) => args.biblioteca.includes(p.path)),
      };
      lojaRetomada.set(args.cursoId, salvo);
      return salvo;
    }
    if (comando === 'casca_retomada_ler') return lojaRetomada.get(args.cursoId) ?? null;
    if (comando === 'casca_retomada_limpar') return lojaRetomada.delete(args.cursoId);
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;

test('R1: endDaySave grava pelo comando Rust e devolve o registro (não undefined)', async () => {
  const salvo = await desk.endDaySave({record: {
    stopped: 'travei na 3', next: 'fazer a 4', exercise: 'Lista 2 · 7b', xopp: '',
    pages: [{path: '/tmp/curso/a.pdf', page: 3}],
  }});
  assert.equal(salvo.stopped, 'travei na 3');
  assert.equal(salvo.next, 'fazer a 4');
  const gravar = comandos.find(([c]) => c === 'casca_retomada_gravar');
  assert.ok(gravar, 'o shim chamou casca_retomada_gravar');
  assert.equal(typeof gravar[1].cursoId, 'string');
  assert.ok(gravar[1].cursoId.length > 0);
  assert.ok(Array.isArray(gravar[1].biblioteca) && gravar[1].biblioteca.includes('/tmp/curso/a.pdf'));
  assert.ok(Array.isArray(gravar[1].xoppsAutorizados));
  assert.equal(lojaRetomada.get(gravar[1].cursoId).stopped, 'travei na 3', 'persistiu na loja do comando');
});

test('R1: o init relê o registro salvo no payload, filtrando página fora da biblioteca', async () => {
  const chave = [...lojaRetomada.keys()][0];
  lojaRetomada.get(chave).pages.push({path: '/fora.pdf', page: 9});
  const dados = await desk.init();
  assert.equal(dados.resume.stopped, 'travei na 3');
  assert.equal(dados.resume.next, 'fazer a 4');
  assert.deepEqual(dados.resume.pages, [{path: '/tmp/curso/a.pdf', page: 3}]);
});

test('R1: resumeClear apaga e o init seguinte vem sem registro', async () => {
  assert.equal(await desk.resumeClear(), true);
  assert.ok(comandos.some(([c]) => c === 'casca_retomada_limpar'));
  const dados = await desk.init();
  assert.equal(dados.resume, null);
});

test('R1: erro do Rust sobe (diálogo fica aberto); registro vazio não resolve undefined', async () => {
  await assert.rejects(
    desk.endDaySave({record: {stopped: '', next: '', exercise: '', xopp: '', pages: []}}),
    /Preencha onde parei/,
  );
});
