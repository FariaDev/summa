// @ts-check
/* Prova do resíduo `oklab` (fatia prova-oklab): comportamento observável de
   `scripts/comparar-cor-efetiva.mjs` — conversão OKLab→sRGB 8 bits pela
   especificação CSS Color 4, classificação serializacao/correcao do par
   fiel×porte e a varredura das capturas. Âncoras externas: os pontos da
   especificação (branco/preto/cinza 0,6 = #808080) e pares reais do
   inventário gravado; a ferramenta nunca responde "igual" para valor que
   não consegue converter. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {converterCorEfetiva, compararCorEfetiva, detalharConversaoCor, analisarFalhaEstilo, coletarFalhasEstiloCor} from '../scripts/comparar-cor-efetiva.mjs';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('oklab(1 0 0) é branco e oklab(0 0 0) é preto (pontos da especificação)', () => {
  assert.deepEqual(converterCorEfetiva('oklab(1 0 0)'), {r: 255, g: 255, b: 255, alfa: 1, alfa8: 255});
  assert.deepEqual(converterCorEfetiva('oklab(0 0 0)'), {r: 0, g: 0, b: 0, alfa: 1, alfa8: 255});
});

test('oklab(0.6 0 0) é o cinza médio rgb(128, 128, 128) do OKLab', () => {
  const cinza = converterCorEfetiva('oklab(0.6 0 0)');
  assert.deepEqual([cinza.r, cinza.g, cinza.b], [128, 128, 128]);
});

test('oklch com C=0 ignora o tom e oklch(0.7 0.1 90) vira oklab(0.7 0 0.1)', () => {
  const semCroma = converterCorEfetiva('oklch(0.6 0 90)');
  assert.deepEqual([semCroma.r, semCroma.g, semCroma.b], [128, 128, 128]);
  const comCroma = detalharConversaoCor('oklch(0.7 0.1 90)').oklab;
  assert.ok(Math.abs(comCroma.L - 0.7) < 1e-4);
  assert.ok(Math.abs(comCroma.a) < 1e-4);
  assert.ok(Math.abs(comCroma.b - 0.1) < 1e-4);
});

test('rgb/rgba e hex chegam ao mesmo sRGB 8 bits', () => {
  assert.equal(converterCorEfetiva('rgba(255, 0, 0, 0.5)').alfa8, 127.5);
  assert.equal(converterCorEfetiva('rgb(255 0 0 / 50%)').alfa8, 127.5);
  assert.equal(converterCorEfetiva('rgb(100%, 0%, 0%)').r, 255);
  assert.equal(converterCorEfetiva('#808080').g, 128);
  assert.deepEqual(converterCorEfetiva('#f00'), {r: 255, g: 0, b: 0, alfa: 1, alfa8: 255});
});

test('color-mix(in oklab, branco 30%, preto 70%) resolve como oklab(0.3 0 0)', () => {
  const mistura = converterCorEfetiva('color-mix(in oklab, oklab(1 0 0) 30%, oklab(0 0 0) 70%)');
  const direto = converterCorEfetiva('oklab(0.3 0 0)');
  assert.deepEqual([mistura.r, mistura.g, mistura.b], [direto.r, direto.g, direto.b]);
  assert.equal(compararCorEfetiva('color-mix(in oklab, oklab(1 0 0) 30%, oklab(0 0 0) 70%)', 'oklab(0.3 0 0)').classe, 'serializacao');
});

test('color-mix(in srgb, vermelho 50%, azul 50%) fica a meio caminho (127–128) e o alfa escala quando a soma é menor que 100%', () => {
  const mistura = converterCorEfetiva('color-mix(in srgb, rgb(255, 0, 0) 50%, rgb(0, 0, 255) 50%)');
  assert.equal(mistura.r, mistura.b);
  assert.ok(mistura.r === 127 || mistura.r === 128, `esperado 127 ou 128 (meio de 255), recebido ${mistura.r}`);
  assert.equal(mistura.g, 0);
  const comSobra = converterCorEfetiva('color-mix(in srgb, rgb(255, 0, 0) 40%, rgb(0, 0, 255) 40%)');
  assert.equal(comSobra.r, mistura.r);
  assert.equal(comSobra.g, 0);
  assert.ok(Math.abs(comSobra.alfa8 - 204) < 1e-9);
  const pesoImplicito = converterCorEfetiva('color-mix(in srgb, rgb(0, 0, 0) 25%, rgb(255, 255, 255))');
  assert.deepEqual([pesoImplicito.r, pesoImplicito.g, pesoImplicito.b], [191, 191, 191]);
});

test('color-mix pré-multiplica o alfa: vermelho × transparent é rgba(255, 0, 0, 0.5), não 127', () => {
  const mistura = converterCorEfetiva('color-mix(in srgb, rgb(255, 0, 0), transparent)');
  assert.deepEqual(mistura, {r: 255, g: 0, b: 0, alfa: 0.5, alfa8: 127.5});
  assert.equal(compararCorEfetiva('color-mix(in srgb, rgb(255, 0, 0), transparent)', 'rgba(255, 0, 0, 0.5)').classe, 'serializacao');
  assert.equal(compararCorEfetiva('color-mix(in srgb, rgb(255, 0, 0), transparent)', 'rgba(127, 0, 0, 0.5)').classe, 'correcao');
});

test('número/ângulo com sufixo ou lixo lança em vez de aceitar o prefixo (parseFloat estrito)', () => {
  for (const valor of [
    'oklab(0.64071x 0.185849 -0.003597 / 0.16)',
    'oklab(0.64071 0.185849 -0.003597 / 0.16 lixo)',
    'oklab(0.64071 0.185849 -0.003597 / 0.16 %)',
    'oklch(0.6 0.1 90deg lixo)',
    'oklch(0.6 0.1 90x)',
    'color-mix(in srgb, rgb(255 0 0) 50x%, rgb(0 0 255))',
  ]) {
    assert.throws(() => converterCorEfetiva(valor), (erro) => {
      assert.ok(erro instanceof Error, `${valor} deve lançar`);
      assert.match(erro.message, /não suportado|esperado/);
      return true;
    }, valor);
  }
  assert.equal(converterCorEfetiva('oklab(0.6 0 0 / 50%)').alfa, 0.5);
  assert.equal(converterCorEfetiva('oklch(0.6 0.1 90deg)').r, converterCorEfetiva('oklch(0.6 0.1 0.25turn)').r);
});

test('par realmente diferente é classificado correcao (controle negativo da ferramenta)', () => {
  const comparacao = compararCorEfetiva('oklab(0.5 0.1 0)', 'oklab(0.5 0.2 0)');
  assert.equal(comparacao.classe, 'correcao');
  assert.ok(comparacao.deltas.r > 1 || comparacao.deltas.g > 1 || comparacao.deltas.b > 1);
});

test('pares reais do inventário (Chromium × WebKit, mesma cor com casas diferentes) são serializacao', () => {
  const spanClaro = compararCorEfetiva('oklab(0.999994 0.0000455677 0.0000200868 / 0.86)', 'oklab(1 0 0 / 0.86)');
  assert.equal(spanClaro.classe, 'serializacao');
  assert.deepEqual([spanClaro.deltas.r, spanClaro.deltas.g, spanClaro.deltas.b, spanClaro.deltas.alfa8], [0, 0, 0, 0]);
  const monogramaEscuro = compararCorEfetiva('oklab(0.849313 -0.130016 0.161481 / 0.16)', 'oklab(0.849315 -0.13006 0.161475 / 0.16)');
  assert.equal(monogramaEscuro.classe, 'serializacao');
  assert.ok(Math.abs(monogramaEscuro.fiel.alfa8 - 40.8) < 1e-9);
});

test('valor fora dos formatos suportados lança erro com o valor recebido, nunca vira match', () => {
  assert.throws(() => converterCorEfetiva('hsl(210 50% 50%)'), (erro) => {
    assert.ok(erro instanceof Error);
    assert.match(erro.message, /hsl\(210 50% 50%\)/);
    assert.match(erro.message, /esperado/);
    return true;
  });
  assert.throws(() => converterCorEfetiva(''), /vazio|null|esperado|não suportado/);
});

test('analisarFalhaEstilo extrai seletor, propriedade e os dois valores (inclusive linha de JSON)', () => {
  const linha = 'ESTILO body>main>div:nth-of-type(4)>button:nth-of-type(3) background-color: fiel=oklab(0.309184 0.000014022 0.00000619888 / 0.11) porte=oklab(0.309186 0 0 / 0.11)';
  assert.deepEqual(analisarFalhaEstilo(linha), {
    seletor: 'body>main>div:nth-of-type(4)>button:nth-of-type(3)',
    propriedade: 'background-color',
    fiel: 'oklab(0.309184 0.000014022 0.00000619888 / 0.11)',
    porte: 'oklab(0.309186 0 0 / 0.11)',
  });
  const linhaJson = '"linha": "ESTILO body>x span:nth-of-type(1) ::placeholder-color: fiel=rgb(22, 22, 22) porte=oklch(0.5 0 0)"';
  assert.equal(analisarFalhaEstilo(linhaJson).porte, 'oklch(0.5 0 0)');
  assert.equal(analisarFalhaEstilo('CAIXA body>x [1,2,3,4]: fiel=[1,2,3,4] porte=[1,2,3,4]'), null);
});

test('a varredura de capturas classifica os pares, reporta truncadas e ignora falha de cor comum', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'prova-oklab-'));
  const capturas = path.join(pasta, 'capturas-prova');
  fs.mkdirSync(capturas);
  fs.writeFileSync(path.join(capturas, 'par-oklab.txt'), [
    'falhas: 3',
    'ESTILO body>div:nth-of-type(4)>button:nth-of-type(3) background-color: fiel=oklab(0.309184 0.000014022 0.00000619888 / 0.11) porte=oklab(0.309186 0 0 / 0.11)',
    'ESTILO body>div:nth-of-type(4)>button:nth-of-type(3) background-color: fiel=oklab(0.309184 0.000014022 0.00000619888 / 0.11) porte=oklab(0.5 0 0 / 0.11)',
    'ESTILO body>div>button:nth-of-type(5) background-color: fiel=rgb(255, 255, 255) porte=rgb(82, 82, 82)',
    '  ESTILO-OUTRO: ESTILO body>div>span:nth-of-type(1) color: fiel=oklab(0.5 0.1 0)',
  ].join('\n'));
  try {
    const inventario = coletarFalhasEstiloCor(pasta);
    const classes = inventario.ocorrencias.map((o) => o.classe);
    assert.deepEqual(classes, ['serializacao', 'correcao']);
    assert.equal(inventario.truncadas.length, 1);
    assert.match(inventario.truncadas[0].trecho, /span:nth-of-type\(1\) color: fiel=oklab\(0.5 0.1 0\)$/);
    assert.equal(inventario.ocorrencias[0].arquivo, 'capturas-prova/par-oklab.txt');
  } finally {
    fs.rmSync(pasta, {recursive: true, force: true});
  }
});

test('CLI --conta mostra a conta e a classe de um par real', () => {
  const cli = spawnSync(process.execPath, [path.join(RAIZ, 'scripts', 'comparar-cor-efetiva.mjs'), '--conta', 'oklab(0.309184 0.000014022 0.00000619888 / 0.11)', 'oklab(0.309186 0 0 / 0.11)'], {encoding: 'utf8'});
  assert.equal(cli.status, 0);
  assert.match(cli.stdout, /rgb\(\d+, \d+, \d+\)/);
  assert.match(cli.stdout, /classe: serializacao/);
});
