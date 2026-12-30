// @ts-check
/* A ferramenta `geogebra` devolve o que o applet tem, como o `service` da
   1.5.3 (`geogebra-host.cjs:269-396`). A página do applet é um fake no formato
   da ponte de `public/ggb.html`; o caminho do tutor até ela é o de verdade. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from './apoio-tutor-ferramentas.mjs';
import {conselhoGeogebra} from '../src-tauri/src/mesa-guias.mjs';

const {desk} = await P.abrirApp();
test.after(P.encerrar);

/** @type {Array<{name: string, command: string, definition: string, value: string}>} */ let objetos = [];
/** @type {string[]} */ const comandos = [];
const doAluno = {name: 'A', command: '', definition: '', value: 'A = (1, 2)'};
const pagina = /** @type {Record<string, (a: any) => any>} */ ({
  estado: () => ({pronto: true}), base64: () => ({data: Buffer.from(naTela()).toString('base64')}),
  restaurar: ({b64}) => { objetos = Buffer.from(b64, 'base64').toString().split(',').filter(Boolean).map((name) => ({name, command: '', definition: '', value: name})); return {ok: true}; },
  resumo: () => ({objects: objetos, count: objetos.length}),
  limpar: () => { objetos = []; return {ok: true}; },
  comando: ({comando}) => {
    comandos.push(comando);
    if (comando === 'Quebra()') throw Error('Nome desconhecido');
    if (!comando.includes('=')) return {ok: false};
    const [name, command] = comando.split('=');
    objetos = [...objetos, {name, command, definition: command, value: `${name} = ${command}`}];
    return {ok: true};
  },
});
/** @type {(evento: any) => void} */ let aoReceber = () => {};
const contentWindow = {postMessage: (/** @type {any} */ m) => queueMicrotask(() => {
  let resposta;
  try { resposta = {ok: true, resultado: pagina[m.comando]?.(m.argumentos) ?? null}; }
  catch (erro) { resposta = {ok: false, erro: /** @type {Error} */ (erro).message}; }
  aoReceber({origin: 'mesa-ggb://app', source: contentWindow, data: {origem: 'summa-ggb', tipo: 'summa-ggb-resposta', id: m.id, ...resposta}});
})};
Object.assign(/** @type {any} */ (globalThis).document, {
  createElement: () => ({style: {}, contentWindow, addEventListener: (/** @type {string} */ tipo, /** @type {() => void} */ fn) => { if (tipo === 'load') queueMicrotask(fn); }}),
  body: {appendChild: () => {}}, documentElement: {appendChild: () => {}},
});
globalThis.addEventListener = /** @type {any} */ ((/** @type {string} */ tipo, /** @type {any} */ fn) => { if (tipo === 'message') aoReceber = fn; });

/* A loja do Rust: um arquivo por chave, e lista vazia apaga o arquivo. */
/** @type {Map<string, any[]>} */ const guardadas = new Map();
P.comandosExtras.casca_ggb_guardados_ler = ({chave}) => guardadas.get(chave) || [];
P.comandosExtras.casca_ggb_guardados_gravar = ({chave, itens}) => { if (itens.length) guardadas.set(chave, itens); else guardadas.delete(chave); };
/** @type {any} */ let botao = null;
desk.onGgbBoard((/** @type {any} */ estado) => { botao = estado; });
/** A página "carrega" o desenho pondo na tela um objeto com o nome do base64. */
const naTela = () => objetos.map((o) => o.name).join();

const ggb = (/** @type {any} */ args) => P.chamar(P.ultimaPasta(), 'geogebra', args);

test('o comando aceito volta com os objetos do quadro', async () => {
  const {texto, erro} = await ggb({action: 'run', command: 'f=x^2'});
  assert.equal(erro, false);
  assert.equal(texto, 'Comando aceito pelo GeoGebra.\n\nObjetos atuais:\nf: x^2 = f = x^2');
  assert.equal((await ggb({action: 'state'})).texto, 'Objetos atuais no GeoGebra:\nf: x^2 = f = x^2');
});

test('a recusa volta como recusa, com o motivo quando há um e o quadro como está', async () => {
  const seco = await ggb({action: 'run', command: 'Nada(1)'});
  assert.equal(seco.erro, false);
  assert.equal(seco.texto, 'O GeoGebra recusou "Nada(1)": use o nome do comando em inglês, com parênteses e vírgulas, como Intersect(f, g).\n\nObjetos atuais:\nf: x^2 = f = x^2');
  assert.match((await ggb({action: 'run', command: 'Quebra()'})).texto, /^O GeoGebra recusou "Quebra\(\)" \(Nome desconhecido\): use o nome/);
});

test('a recusa ensina o formato do comando, com um exemplo', async () => {
  const conselho = async (/** @type {string} */ command) => (await ggb({action: 'run', command})).texto.split('\n')[0].replace(/^O GeoGebra recusou ".*?": /, '');
  assert.equal(await conselho('Raiz(f, 0)'), 'use Root(f, início, fim), como Root(f, 0, 5).');
  assert.equal(await conselho('Interseção[f]'), 'use Intersect(objeto, objeto), como Intersect(f, g).');
  assert.equal(await conselho('Circumference((0,0),2)'), 'use Circle(centro, raio), como Circle((0, 0), 2).');
  assert.equal(await conselho('Root(g, 0, 5)'), 'g não está no quadro; crie antes.');
  assert.equal(await conselho('Root(f, 0, 5, 9)'), 'use Root(f, início, fim), como Root(f, 0, 5).', 'f está no quadro');
  assert.equal(conselhoGeogebra('Root(f, 0)', false, 'f(x): x^2 = x²'), 'use Root(f, início, fim), como Root(f, 0, 5).');
  assert.equal(await conselho('Derivative(f'), 'os parênteses não fecham.');
  assert.equal(await conselho('\\frac{1}{x}'), 'escreva sem LaTeX, como f(x) = sqrt(x) / 2.');
  assert.equal(conselhoGeogebra('Raiz(f, 0)', true), 'use Root(f, start, end), as in Root(f, 0, 5).');
  const longo = `Nada(${'1'.repeat(1500)})`;
  assert.ok((await conselho(longo)).length < 400, 'o comando longo volta cortado');
});

test('o comando vai inteiro: ponto e vírgula é coordenada polar', async () => {
  await ggb({action: 'run', command: 'P=(2; 45°)'});
  assert.equal(comandos.at(-1), 'P=(2; 45°)');
});

test('cada resposta começa com o quadro vazio; dentro dela, nada é apagado', async () => {
  objetos = [doAluno];
  await P.perguntar(desk, {text: 'desenhe'});
  const primeiro = await ggb({action: 'run', command: 'g=x'});
  assert.match(primeiro.texto, /^O quadro começou vazio para esta resposta: a construção do aluno ficou guardada/);
  assert.match((await ggb({action: 'run', command: 'h=2x'})).texto, /^Comando aceito/);
  assert.deepEqual(objetos.map((o) => o.name), ['g', 'h']);

  await P.perguntar(desk, {text: 'outro'});
  assert.match((await ggb({action: 'run', command: 'k=3x'})).texto, /a sua construção anterior ficou guardada/);
  assert.deepEqual(objetos.map((o) => o.name), ['k']);
});

test('com "continuar", o que está no quadro fica até o fim da resposta', async () => {
  objetos = [doAluno];
  await P.perguntar(desk, {text: 'continue o meu'});
  await ggb({action: 'run', command: 'r=x', continuar: true});
  await ggb({action: 'run', command: 's=x+1'});
  assert.deepEqual(objetos.map((o) => o.name), ['A', 'r', 's']);
});

const desenhar = async (/** @type {string} */ aluno, /** @type {string} */ command) => {
  objetos = [{...doAluno, name: aluno}];
  await P.perguntar(desk, {text: 'desenhe'});
  await ggb({action: 'run', command});
};
const ir = async (/** @type {string} */ id) => { await desk.switchCourse(id); await desk.connect(); };
const chaves = () => [...guardadas.keys()].sort();

test('cada matéria volta à construção dela, e o botão acompanha a troca', async () => {
  guardadas.clear();
  await desenhar('DoCalculo', 'c=x');
  assert.deepEqual(chaves(), ['calculo']);
  await ir('fisica');
  await P.ate(() => botao?.kept === 0, 'o botão some na matéria sem construção guardada');
  assert.equal((await desk.ggbRestore()).restored, false, 'a do Cálculo não aparece na Física');
  await desenhar('DaFisica', 'v=x');
  assert.deepEqual(chaves(), ['calculo', 'fisica']);
  await ir('calculo');
  await P.ate(() => botao?.canGoBack === true, 'o botão volta com a construção do Cálculo');
  assert.equal((await desk.ggbRestore()).restored, true);
  assert.equal(naTela(), 'DoCalculo');
});

test('na Livre, a chave é a da sessão', async () => {
  guardadas.clear();
  await ir(P.LIVRE);
  const sessao = JSON.parse(P.estado.salvo).free.activeId;
  await desenhar('DaLivre', 'l=x');
  assert.deepEqual(chaves(), [`free-${sessao}`]);
  await ir('calculo');
  assert.equal((await desk.ggbBoard()).kept, 0);
});

test('o que foi guardado com a chave antiga continua recuperável, sem apagar o arquivo antigo', async () => {
  const item = (/** @type {string} */ nome) => ({origin: 'student', b64: Buffer.from(nome).toString('base64'), at: 1});
  guardadas.clear();
  guardadas.set('curso-b1', [item('Antiga1'), item('Antiga2')]);
  await ir('fisica');
  assert.deepEqual(await desk.ggbBoard(), {kept: 2, canGoBack: true});
  objetos = [];
  assert.equal((await desk.ggbRestore()).restored, true);
  assert.equal(naTela(), 'Antiga1');
  objetos = [];
  await desk.ggbRestore();
  assert.equal(naTela(), 'Antiga2');
  assert.equal(guardadas.get('curso-b1')?.length, 2, 'o arquivo antigo fica como estava');
});
