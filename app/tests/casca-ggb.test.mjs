// @ts-check
/* Shim B.4: a ponte pai↔página contra uma página fake com nome, o quadro
   guardado do tutor contra applet e loja fakeados (as regras do Bend de
   `ggbboard`), e os métodos desk.ggb* do shim sem DOM (formatos vazios do
   host). O applet e a página de verdade se provam no boot pela trava. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  criarPonteQuadro, criarQuadroGuardado, notaDoQuadro, planoDeVolta, planoDoQuadro, snapshotValido,
} from '../casca-real/ggb-shim.mjs';
import {createI18n} from '../casca-real/src/i18n.mjs';

/** O applet visto pela página (a API do GeoGebra) como objeto em memória. */
class FakeApletInterno {
  constructor() {
    /** @type {Array<{nome: string, comando: string, definicao: string, valor: string}>} */
    this.objetos = [];
  }

  montar(nome, comando) {
    this.objetos = this.objetos.filter((o) => o.nome !== nome);
    this.objetos.push({nome, comando, definicao: comando, valor: comando});
  }

  getAllObjectNames() { return this.objetos.map((o) => o.nome).join('\n'); }
  /** @param {string} nome */
  buscar(nome) { return this.objetos.find((o) => o.nome === nome); }
  getCommandString(/** @type {string} */ nome) { return this.buscar(nome)?.comando || ''; }
  getDefinitionString(/** @type {string} */ nome) { return this.buscar(nome)?.definicao || ''; }
  getValueString(/** @type {string} */ nome) { return this.buscar(nome)?.valor || ''; }
  getBase64() { return Buffer.from(JSON.stringify(this.objetos), 'utf8').toString('base64'); }
  /** @param {string} b64 */
  setBase64(b64) { this.objetos = JSON.parse(Buffer.from(b64, 'base64').toString('utf8')); }
  /** @param {string} comando */
  evalCommand(comando) {
    const atribuicao = /^([A-Za-z]\w*)\s*=/.exec(comando);
    if (atribuicao) { this.montar(atribuicao[1], comando); return true; }
    if (/^Line\(/.test(comando)) { this.montar('f', comando); return true; }
    return false;
  }
  /** @param {string} nome */
  deleteObject(nome) { this.objetos = this.objetos.filter((o) => o.nome !== nome); }
}

/** A página do applet do outro lado da ponte: os mesmos comandos e formatos. */
class FakePaginaGgb {
  /** @param {FakeApletInterno} aplet */
  constructor(aplet) {
    this.aplet = aplet;
    this.prontoAnunciado = false;
  }

  /** @param {Record<string, any>} mensagem @returns {Record<string, any> | null} */
  atender(mensagem) {
    if (mensagem.origem !== 'summa-ggb-pai') return null;
    const responder = (/** @type {any} */ resultado) => ({origem: 'summa-ggb', tipo: 'summa-ggb-resposta', id: mensagem.id, ok: true, resultado});
    try {
      switch (mensagem.comando) {
        case 'estado': return responder({pronto: this.prontoAnunciado});
        case 'base64': return responder({data: this.aplet.getBase64()});
        case 'restaurar': this.aplet.setBase64(mensagem.argumentos.b64); return responder({ok: true});
        case 'comando': return responder({ok: this.aplet.evalCommand(mensagem.argumentos.comando)});
        case 'resumo': {
          const objetos = this.aplet.objetos.map((o) => ({name: o.nome, command: o.comando, definition: o.definicao, value: o.valor}));
          return responder({objects: objetos, count: objetos.length});
        }
        case 'limpar':
          for (const nome of [...this.aplet.objetos.map((o) => o.nome)]) this.aplet.deleteObject(nome);
          return responder({ok: true});
        case 'captura': return responder({dataUrl: 'data:image/png;base64,QUJD'});
        default: throw new Error(`comando desconhecido: ${mensagem.comando}`);
      }
    } catch (erro) {
      return {origem: 'summa-ggb', tipo: 'summa-ggb-resposta', id: mensagem.id, ok: false, erro: erro instanceof Error ? erro.message : String(erro)};
    }
  }
}

/** Liga ponte e página fake em loopback (o postMessage do navegador). */
function ligarPonteEPagina(prontoNoInicio = true) {
  const aplet = new FakeApletInterno();
  const pagina = new FakePaginaGgb(aplet);
  pagina.prontoAnunciado = prontoNoInicio;
  /** @type {Array<() => void>} */
  const aoProntoChamadas = [];
  /** @type {string[]} */
  const quaseSaindo = [];
  /** @type {ReturnType<typeof criarPonteQuadro>} */
  let ponte;
  ponte = criarPonteQuadro({
    enviar: (mensagem) => {
      const resposta = pagina.atender(mensagem);
      if (resposta) queueMicrotask(() => ponte.receber(resposta));
    },
    aoPronto: () => aoProntoChamadas.push(() => {}),
    aoQuaseSaindo: (b64) => quaseSaindo.push(b64),
  });
  return {aplet, pagina, ponte, aoProntoChamadas, quaseSaindo};
}

test('ponte: comando, resumo e base64 vão e voltam com o mesmo formato da página', async () => {
  const {aplet, ponte} = ligarPonteEPagina();
  assert.deepEqual(await ponte.chamar('comando', {comando: 'A=(1, 2)'}), {ok: true});
  assert.deepEqual(await ponte.chamar('comando', {comando: 'B=(4, 1)'}), {ok: true});
  assert.deepEqual(await ponte.chamar('comando', {comando: 'Line(A, B)'}), {ok: true});
  const resumo = await ponte.chamar('resumo');
  assert.equal(resumo.count, 3);
  assert.deepEqual(resumo.objects.map((/** @type {any} */ o) => o.name), ['A', 'B', 'f']);
  const b64 = (await ponte.chamar('base64')).data;
  assert.equal(snapshotValido(b64), true);
  aplet.objetos = [];
  assert.deepEqual(await ponte.chamar('restaurar', {b64}), {ok: true});
  assert.equal(aplet.objetos.length, 3, 'restaurar reconstrói o desenho');
  assert.deepEqual(await ponte.chamar('limpar'), {ok: true});
  assert.equal(aplet.objetos.length, 0);
  assert.deepEqual(await ponte.chamar('captura'), {dataUrl: 'data:image/png;base64,QUJD'});
});

test('ponte: erro da página rejeita com o detalhe; timeout nomeia comando e prazo', async () => {
  const {ponte} = ligarPonteEPagina();
  await assert.rejects(ponte.chamar('comandoInexistente'), /comando desconhecido: comandoInexistente/);
  const muda = criarPonteQuadro({enviar: () => {}});
  await assert.rejects(
    muda.chamar('base64', {}, 30),
    /sem resposta ao comando "base64" em 30 ms; esperado resposta da página/,
  );
  const pendente = muda.chamar('resumo', {}, 5000);
  const rejeicao = assert.rejects(pendente, /documento recarregou/);
  muda.rejeitarTodas(new Error('documento recarregou'));
  await rejeicao;
  assert.equal(muda.receber({origem: 'outra', tipo: 'summa-ggb-pronto'}), false, 'mensagem alheia é ignorada');
});

test('ponte: pronto e quase-saindo avisam o pai uma vez por evento', async () => {
  const {ponte, aoProntoChamadas, quaseSaindo} = ligarPonteEPagina();
  assert.equal(ponte.receber({origem: 'summa-ggb', tipo: 'summa-ggb-pronto'}), true);
  assert.equal(aoProntoChamadas.length, 1);
  assert.equal(ponte.receber({origem: 'summa-ggb', tipo: 'summa-ggb-quase-saindo', b64: 'QUJD'}), true);
  assert.deepEqual(quaseSaindo, ['QUJD']);
  assert.equal(snapshotValido('QUJD'), true);
  assert.equal(snapshotValido(''), false);
  assert.equal(snapshotValido('com espaço'), false);
  assert.equal(snapshotValido('Q'.repeat(400001)), false, 'acima do teto de 400 mil');
});

const CEM_NOMES = Array.from({length: 100}, (_, i) => `P${i}`);
test('ponte real do ggb.html: resumo e limpar separam os nomes da Suíte atual e da antiga', async () => {
  const html = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'ggb.html'), 'utf8');
  const inicio = html.indexOf('/* Ponte B.4');
  const fim = html.indexOf('</script>', inicio);
  assert.ok(inicio > 0 && fim > inicio, 'o bloco da ponte existe no ggb.html');
  const bloco = html.slice(html.lastIndexOf('<script>', inicio) + '<script>'.length, fim);
  /* O WebKit (Mac e Linux) manda o referrer vazio entre esquemas próprios e só
     informa o pai em `ancestorOrigins`; o Windows manda os dois. */
  for (const [referrer, pais, origemPai] of /** @type {Array<[string, string[] | undefined, string]>} */ ([
    ['', ['tauri://localhost'], 'tauri://localhost'],
    ['http://tauri.localhost/casca.html', ['http://tauri.localhost'], 'http://tauri.localhost'],
    ['tauri://localhost/casca.html', undefined, 'tauri://localhost'],
  ])) for (const nomes of ['A,B,f', 'A B f', 'A\nB\nf', CEM_NOMES.join('\n')]) {
    /** @type {Array<(ev: any) => void>} */
    const ouvintes = [];
    /** @type {any[]} */
    const postadas = [];
    /** @type {string[]} */
    const apagados = [];
    const janelaFalsa = {
      __ggbReady: true,
      ggbApplet: {
        getAllObjectNames: () => nomes,
        getCommandString: () => '',
        getDefinitionString: () => '',
        getValueString: () => '',
        deleteObject: (/** @type {string} */ nome) => apagados.push(nome),
      },
      addEventListener: (/** @type {string} */ _tipo, /** @type {(ev: any) => void} */ fn) => ouvintes.push(fn),
      parent: {postMessage: (/** @type {any} */ msg) => postadas.push(msg)},
    };
    const contexto = vm.createContext({
      window: janelaFalsa,
      document: {referrer},
      location: {href: 'mesa-ggb://app/ggb.html', ancestorOrigins: pais},
      URL, setInterval, clearInterval, setTimeout, clearTimeout,
    });
    vm.runInContext(bloco, contexto);
    for (const ouvir of ouvintes) {
      ouvir({data: {origem: 'summa-ggb-pai', tipo: 'summa-ggb-pedido', id: 'pedido-1', comando: 'resumo'}, origin: origemPai, source: janelaFalsa.parent});
      ouvir({data: {origem: 'summa-ggb-pai', tipo: 'summa-ggb-pedido', id: 'pedido-de-outra-fonte', comando: 'resumo'}, origin: 'https://exemplo.invalid', source: {postMessage: () => {}}});
      ouvir({data: {origem: 'summa-ggb-pai', tipo: 'summa-ggb-pedido', id: 'pedido-de-origem-errada', comando: 'resumo'}, origin: 'https://exemplo.invalid', source: janelaFalsa.parent});
    }
    assert.equal(postadas.some((m) => m.id === 'pedido-de-outra-fonte'), false, 'mensagem de outra fonte é ignorada');
    assert.equal(postadas.some((m) => m.id === 'pedido-de-origem-errada'), false, 'mesma janela com origem errada é ignorada');
    const resposta = postadas.find((m) => m.id === 'pedido-1');
    assert.equal(resposta?.ok, true, `resumo responde para nomes=${JSON.stringify(nomes)}`);
    const todos = nomes.split(/[\n,]/), esperado = todos.slice(0, 80);
    assert.equal(resposta?.resultado?.count, todos.length, `contagem para ${JSON.stringify(nomes)}`);
    assert.equal(JSON.stringify(resposta?.resultado?.objects?.map((/** @type {any} */ o) => o.name)), JSON.stringify(esperado), 'um objeto por nome (outro realm do vm)');
    ouvintes.forEach((ouvir) => ouvir({data: {origem: 'summa-ggb-pai', id: 'limpar-1', comando: 'limpar'}, origin: origemPai, source: janelaFalsa.parent}));
    assert.deepEqual(apagados, todos, 'limpar apaga cada objeto');
  }
});

test('regras puras do Bend: plano de limpar, origem e plano de voltar', () => {
  assert.equal(planoDoQuadro(false, false, false, false), 'keep', 'ler nunca limpa');
  assert.equal(planoDoQuadro(true, false, false, false), 'fresh');
  assert.equal(planoDoQuadro(true, true, false, false), 'keep', 'continuar não limpa');
  assert.equal(planoDoQuadro(true, false, true, false), 'keep', 'mesma resposta não limpa de novo');
  assert.equal(planoDoQuadro(true, false, false, true), 'keep', 'quadro vazio não limpa');
  assert.equal(planoDeVolta(0, false), 'none');
  assert.equal(planoDeVolta(2, true), 'only');
  assert.equal(planoDeVolta(2, false), 'swap');
});

/** O applet do quadro guardado como desenho em memória (base64 de mentira com o mesmo ciclo). */
class FakeApletDoQuadro {
  constructor() {
    /** @type {Array<{name: string, command: string, definition: string, value: string}>} */
    this.objetos = [];
  }

  /** @param {string} nome @param {string} comando */
  desenhar(nome, comando) {
    this.objetos = this.objetos.filter((o) => o.name !== nome);
    this.objetos.push({name: nome, command: comando, definition: comando, value: comando});
  }

  async resumo() { return {objects: JSON.stringify(this.objetos), count: this.objetos.length}; }
  async capturar() { return Buffer.from(JSON.stringify(this.objetos), 'utf8').toString('base64'); }
  /** @param {string} b64 */
  async carregar(b64) { this.objetos = JSON.parse(Buffer.from(b64, 'base64').toString('utf8')); }
  async limpar() { this.objetos = []; }
  /** @returns {string[]} os nomes na ordem do desenho */
  nomes() { return this.objetos.map((o) => o.name); }
}

/** A loja das guardadas em memória, com falha de gravação opcional. */
class FakeLojaDeGuardadas {
  constructor() {
    /** @type {Map<string, any[]>} */
    this.mapas = new Map();
    this.falharAoGravar = false;
  }

  /** @param {string} chave */
  async ler(chave) { return (this.mapas.get(chave) || []).map((item) => ({...item})); }
  /** @param {string} chave @param {any[]} itens */
  async gravar(chave, itens) {
    if (this.falharAoGravar) throw new Error('disco cheio (fake)');
    this.mapas.set(chave, itens.map((item) => ({...item})));
  }
}

/** Os objetos que um base64 do FakeApletDoQuadro guarda. @param {string} b64 @returns {string[]} */
function nomesDoB64(b64) {
  return JSON.parse(Buffer.from(b64, 'base64').toString('utf8')).map((/** @type {any} */ o) => o.name);
}

const i18nTeste = createI18n({
  catalogs: {'pt-BR': {
    'ggb.board.freshStudent': 'O tutor começou um quadro novo; a sua construção ficou guardada.',
    'ggb.board.freshTutor': 'O tutor começou um quadro novo; a construção dele ficou guardada.',
    'ggb.board.restored': 'Construção anterior de volta.',
    'ggb.bar.saveFailed': 'Não deu para salvar a construção; exporte-a antes de fechar o app.',
  }},
  language: 'pt-BR',
});

/** Monta o quadro com os fakes e a lista de mudanças avisadas. */
function montarQuadro() {
  const applet = new FakeApletDoQuadro();
  const loja = new FakeLojaDeGuardadas();
  /** @type {Array<Record<string, any>>} */
  const mudancas = [];
  let relogio = 1000;
  const quadro = criarQuadroGuardado({
    applet, loja, chave: () => 'curso-teste',
    aoMudar: (estado) => mudancas.push(estado),
    agora: () => ++relogio,
  });
  return {applet, loja, quadro, mudancas};
}

test('quadro: ler nunca limpa; executar limpa e guarda a construção do aluno com a nota', async () => {
  const {applet, loja, quadro, mudancas} = montarQuadro();
  applet.desenhar('A', 'A=(1, 2)');
  assert.deepEqual(await quadro.antesDeUsar({kind: 'read'}), {cleared: false});
  assert.deepEqual(applet.nomes(), ['A'], 'ler não mexe no desenho');
  assert.deepEqual(await loja.ler('curso-teste'), []);
  quadro.novoPedido();
  assert.deepEqual(await quadro.antesDeUsar({kind: 'run'}), {cleared: true, origin: 'student'});
  assert.deepEqual(applet.nomes(), [], 'o quadro saiu limpo');
  const guardadas = await loja.ler('curso-teste');
  assert.equal(guardadas.length, 1);
  assert.equal(guardadas[0].origin, 'student');
  assert.deepEqual(nomesDoB64(guardadas[0].b64), ['A']);
  assert.equal(mudancas.length, 1);
  assert.equal(mudancas[0].kept, 1);
  assert.equal(mudancas[0].canGoBack, true);
  assert.equal(i18nTeste.text(mudancas[0].note), 'O tutor começou um quadro novo; a sua construção ficou guardada.');
  assert.deepEqual(await quadro.estado(), {kept: 1, canGoBack: true});
});

test('quadro: continuar, mesma resposta e quadro vazio não limpam', async () => {
  const {applet, loja, quadro} = montarQuadro();
  applet.desenhar('A', 'A=(1, 2)');
  quadro.novoPedido();
  assert.deepEqual(await quadro.antesDeUsar({kind: 'run', continua: true}), {cleared: false});
  assert.deepEqual(await quadro.antesDeUsar({kind: 'run'}), {cleared: false}, 'o run que continuou já usou esta resposta');
  quadro.novoPedido();
  assert.deepEqual(await quadro.antesDeUsar({kind: 'run'}), {cleared: true, origin: 'student'});
  applet.desenhar('B', 'B=(4, 1)');
  assert.deepEqual(await quadro.antesDeUsar({kind: 'run'}), {cleared: false}, 'ainda na mesma resposta');
  assert.deepEqual(applet.nomes(), ['B']);
  quadro.novoPedido();
  assert.deepEqual(await quadro.antesDeUsar({kind: 'run'}), {cleared: true, origin: 'student'});
  assert.deepEqual(await quadro.antesDeUsar({kind: 'run'}), {cleared: false}, 'quadro vazio não guarda nada');
  assert.equal((await loja.ler('curso-teste')).length, 2);
});

test('quadro: origem tutor quando o desenho não mudou desde o tutor; aluno quando mexeu', async () => {
  const {applet, loja, quadro, mudancas} = montarQuadro();
  applet.desenhar('A', 'A=(1, 2)');
  quadro.novoPedido();
  await quadro.antesDeUsar({kind: 'run'});
  applet.desenhar('B', 'B=(4, 1)');
  quadro.depoisDeExecutar(await applet.resumo());
  quadro.novoPedido();
  assert.deepEqual(await quadro.antesDeUsar({kind: 'run'}), {cleared: true, origin: 'tutor'});
  assert.equal(i18nTeste.text(mudancas.at(-1).note), 'O tutor começou um quadro novo; a construção dele ficou guardada.');
  applet.desenhar('C', 'C=(0, 3)');
  quadro.depoisDeExecutar(await applet.resumo());
  applet.desenhar('D', 'D=(5, 5)');
  quadro.novoPedido();
  assert.deepEqual(await quadro.antesDeUsar({kind: 'run'}), {cleared: true, origin: 'student'});
  const guardadas = await loja.ler('curso-teste');
  assert.deepEqual(guardadas.map((g) => g.origin), ['student', 'tutor', 'student']);
  assert.deepEqual(nomesDoB64(guardadas[0].b64), ['C', 'D']);
});

test('quadro: o histórico guarda no máximo três, da mais recente à mais antiga', async () => {
  const {applet, loja, quadro} = montarQuadro();
  for (const nome of ['A', 'B', 'C', 'D']) {
    applet.desenhar(nome, `${nome}=(1, 1)`);
    quadro.novoPedido();
    await quadro.antesDeUsar({kind: 'run'});
  }
  const guardadas = await loja.ler('curso-teste');
  assert.equal(guardadas.length, 3);
  assert.deepEqual(guardadas.map((g) => nomesDoB64(g.b64)[0]), ['D', 'C', 'B'], 'a mais antiga (A) saiu');
});

test('quadro: voltar troca com o desenho atual; com o quadro vazio só restaura; sem nada, nada', async () => {
  const {applet, loja, quadro, mudancas} = montarQuadro();
  assert.deepEqual(await quadro.voltar(), {restored: false, kept: 0, canGoBack: false});
  assert.equal(mudancas.length, 0, 'sem guardadas, nenhum aviso');
  applet.desenhar('A', 'A=(1, 2)');
  quadro.novoPedido();
  await quadro.antesDeUsar({kind: 'run'});
  assert.equal((await quadro.voltar()).restored, true);
  assert.deepEqual(applet.nomes(), ['A']);
  assert.deepEqual(await loja.ler('curso-teste'), [], 'com o quadro vazio a restaurada só sai do histórico');
  await applet.limpar();
  applet.desenhar('B', 'B=(4, 1)');
  quadro.depoisDeExecutar(await applet.resumo());
  quadro.novoPedido();
  assert.deepEqual(await quadro.antesDeUsar({kind: 'run'}), {cleared: true, origin: 'tutor'});
  applet.desenhar('C', 'C=(0, 3)');
  const volta = await quadro.voltar();
  assert.equal(volta.restored, true);
  assert.deepEqual(applet.nomes(), ['B'], 'a construção guardada volta ao quadro');
  const guardadas = await loja.ler('curso-teste');
  assert.deepEqual(nomesDoB64(guardadas[0].b64), ['C'], 'o que estava no quadro toma o lugar dela');
  assert.equal(i18nTeste.text(mudancas.at(-1).note), 'Construção anterior de volta.');
});

test('quadro: gravar que falha rejeita no núcleo (o adaptador do shim é quem engole e loga)', async () => {
  const {applet, loja, quadro} = montarQuadro();
  applet.desenhar('A', 'A=(1, 2)');
  loja.falharAoGravar = true;
  quadro.novoPedido();
  await assert.rejects(quadro.antesDeUsar({kind: 'run'}), /disco cheio \(fake\)/);
  assert.deepEqual(applet.nomes(), ['A'], 'nada foi limpo sem guardar');
});

/* ---- Os métodos desk.ggb* do shim com invoke fakeado (sem DOM) ---- */

const comandosGgb = [];
/** @type {any[]} a lista que o invoke fake devolve em casca_ggb_guardados_ler */
let guardadasFake = [];
globalThis.window = globalThis;
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    comandosGgb.push([comando, args]);
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-teste-b4', estadoJson: JSON.stringify({courseId: 'curso-b1', ggbBase64: 'QUJDREVGRw=='}), pdf: null, medir: false, ggbPack: false, ggbComando: null};
    }
    if (comando === 'casca_ggb_guardados_ler') return guardadasFake;
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;

test('desk.ggbBoard lê a loja isolada e loga REAL (nunca o STUB da B.1)', async () => {
  assert.deepEqual(await desk.ggbBoard(), {kept: 0, canGoBack: false});
  guardadasFake = [{origin: 'student', b64: 'QUJD', at: 1}];
  assert.deepEqual(await desk.ggbBoard(), {kept: 1, canGoBack: true});
  guardadasFake = [];
  assert.ok(globalThis.window.__deskChamadasBoot.some((/** @type {string} */ l) => l.startsWith('REAL desk.ggbBoard')));
  assert.ok(!globalThis.window.__deskChamadasBoot.some((/** @type {string} */ l) => l.includes('STUB desk.ggbBoard')));
  assert.ok(comandosGgb.some(([c]) => c === 'casca_ggb_guardados_ler'));
});

test('desk.ggb* sem quadro aberto respondem os formatos do host', async () => {
  assert.deepEqual(await desk.ggbSnapshot(), {saved: false, reason: 'unavailable'});
  assert.deepEqual(await desk.ggbFreeze(), {dataUrl: ''});
  assert.deepEqual(await desk.ggbRetry(), {ok: false});
  await desk.ggbShow({visible: false});
  await desk.ggbShow({visible: true, covered: true, rect: [0, 0, 800, 600]});
  await assert.rejects(desk.ggbShot(), (erro) => erro instanceof Error && erro.message === '\uE000ggb.err.openFirst');
});

test('desk.ggbShow aceita o retângulo-objeto do sendGgbRect e a lista', async () => {
  await desk.ggbShow({visible: true, covered: false, rect: {x: 10, y: 20, width: 640, height: 480}});
  await desk.ggbShow({visible: true, covered: false, rect: [1, 2, 300, 200]});
  const linhas = globalThis.window.__deskChamadasBoot.filter((/** @type {string} */ l) => l.startsWith('REAL desk.ggbShow'));
  assert.ok(linhas.some((l) => l.includes('rect=10,20,640,480')), 'o objeto {x,y,width,height} do renderer vira retângulo');
  assert.ok(linhas.some((l) => l.includes('rect=1,2,300,200')), 'a lista [x,y,largura,altura] segue aceita');
});

test('onGgbReady registra REAL, guarda o ouvinte e o cancelamento tira da lista', async () => {
  let disparou = 0;
  const cancelar = desk.onGgbReady(() => { disparou += 1; });
  assert.equal(typeof cancelar, 'function');
  assert.equal((globalThis.window.__deskOuvintesBoot.onGgbReady || []).length, 1);
  cancelar();
  assert.equal((globalThis.window.__deskOuvintesBoot.onGgbReady || []).length, 0);
  assert.equal(disparou, 0, 'sem produtor neste teste: o pronto se prova no boot');
  assert.ok(globalThis.window.__deskChamadasBoot.some((/** @type {string} */ l) => l.startsWith('REAL desk.onGgbReady')));
});

test('save-state ignora ggbBase64 do snapshot e mantém o snapshot guardado pelo host', async () => {
  /* `ggbBase64` não é campo do `save-state` fiel (`desk-state-host.cjs:42`);
     quem guarda é o host do GeoGebra (`course-state-host.cjs:128-130`). */
  await desk.init();
  await desk.save({ggbBase64: 'Tk9WTw=='});
  await desk.save({ggbBase64: ''});
  const gravacoes = comandosGgb.filter(([c]) => c === 'casca_gravar_estado');
  const ultimo = JSON.parse(gravacoes.at(-1)[1].estadoJson);
  assert.equal(ultimo.ggbBase64, 'QUJDREVGRw==');
});
