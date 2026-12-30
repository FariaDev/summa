// @ts-check
/* Regressão das revisões (Testes A1/A2/M5, Shim 2.1/2.2/2.3):
   sondas que logavam "NÃO" e fechavam 0 passam a sair 1; o webdriver
   exige o marcador sintético na página antes do screenshot; b6/b7/b6b
   sobem com o runtime sob a iso da execução, nunca em pasta fixa. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const ler = (/** @type {string} */ rel) => readFileSync(join(RAIZ, rel), 'utf8');

test('f10/f14/f15/f16 acumulam desfechos e saem 1 com a lista de falhas', () => {
  for (const nome of ['provar-tauri-b11f10', 'provar-tauri-b11f14', 'provar-tauri-b11f15', 'provar-tauri-b11f16']) {
    const fonte = ler(`scripts/${nome}.mjs`);
    assert.match(fonte, /const falhas = \[\]/, `${nome}: deve declarar o acumulador de falhas`);
    assert.match(fonte, /process\.exit\(1\)/, `${nome}: deve sair 1 quando há falhas`);
    assert.match(fonte, /FALHOU \(\$\{falhas\.length\}\)/, `${nome}: deve imprimir a lista de falhas`);
  }
});

test('f15: principal Cmd+=/p.12 que falha não é absolvido pelo fallback', () => {
  const fonte = ler('scripts/provar-tauri-b11f15.mjs');
  assert.match(fonte, /falhas\.push\('zoom-tecla: gesto principal Cmd\+= falhou/);
  assert.match(fonte, /falhas\.push\('sumário: principal p\.12 falhou/);
  assert.doesNotMatch(fonte, /fecharApp\(filho\)/, 'fecharApp era indefinido (Shim 2.8)');
});

test('webdriver: semente conferida antes da sessão e marcador exigido antes do screenshot', () => {
  const fonte = ler('scripts/capturar-tauri-webdriver.mjs');
  const idxSemente = fonte.indexOf('conferirSementeSintetica(iso.runtimeDir');
  const idxSessao = fonte.indexOf("'/session'");
  const idxGuarda = fonte.indexOf('exigirMateriaSintetica(fonte');
  const idxFoto = fonte.indexOf('/screenshot`, {}');
  assert.ok(idxSemente >= 0 && idxSemente < idxSessao, 'a semente é conferida antes de criar a sessão');
  assert.ok(idxGuarda >= 0 && idxGuarda < idxFoto, 'o marcador é exigido antes de qualquer screenshot');
  assert.doesNotMatch(fonte, /setTimeout\(resolve, 3000\)/, 'o sleep fixo de 3 s sai; a espera é por sondagem');
});

test('sonda do lateral: clique de envio repetido até o turno ocupar', () => {
  const fonte = ler('casca-real/shim-boot.mjs');
  const idxPreenche = fonte.indexOf("preencherCampoSonda(caixa, 'o que é limite?')");
  const idxEnvio = fonte.indexOf('envio tentativas=');
  const idxLiquidado = fonte.indexOf("'turno do lateral liquidado'");
  assert.ok(idxPreenche >= 0 && idxEnvio > idxPreenche, 'o envio é sondado depois de preencher');
  assert.ok(idxLiquidado > idxEnvio, 'a liquidação só vem depois do envio confirmado');
  /* 16/12 (tutor-real-tela-inteira): o laço também para quando o turno já
     pintou (`!turnoPintado()`), evitando reenvios empilhados quando o fake
     liquida entre sondagens; o teto de 12 cliques continua obrigatório. */
  assert.match(fonte, /while \(enviosLateral < 12 && !lateral\.tradutorOcupado\(\)/, 'máximo de 12 cliques, sem laço infinito');
  /* Varredura G3 (14/12): sair quando a caixa esvazia absolvía o turno
     perdido na troca de sessão do connect (mensagens=0) — o laço só
     sai ocupado, re-preenchendo a caixa que um clique tiver esvaziado. */
  assert.doesNotMatch(fonte, /tradutorOcupado\(\) \|\| !textoCaixa\(/, 'não sai só porque a caixa esvaziou');
  assert.match(fonte, /if \(!textoCaixa\(caixa\)\.includes\('o que é limite\?'\)\)/, 're-preenche a caixa esvaziada sem ocupar');
  assert.doesNotMatch(fonte, /document\.querySelector\('#sidechat-send'\)\?\.click\(\);\n  \/\* Sonda de DOM/, 'o clique único de 300 ms não volta');
});

test('b6/b7/b6b: runtime sob a iso, nunca na pasta fixa casca-bN-prova/virgem', () => {
  for (const nome of ['provar-tauri-b6', 'provar-tauri-b7', 'provar-tauri-b6b']) {
    const fonte = ler(`scripts/${nome}.mjs`);
    assert.match(fonte, /iso\.runtimeDir/, `${nome}: deve derivar o runtime da iso`);
    assert.match(fonte, /conferirSementeSintetica\(/, `${nome}: deve conferir a semente antes do spawn`);
    assert.doesNotMatch(fonte, /join\((BASE|PROVA), 'virgem'\)/, `${nome}: sem pasta virgem fixa fora da iso`);
  }
});
