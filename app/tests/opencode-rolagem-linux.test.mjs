// @ts-check
/* Guardas do harness Linux da barra fina do popover de modelos (19296505 +
   condição 2 do Duet 20/12 09:21 BRT na Opção A do scrollbar Linux): o
   harness do porte mede larguraLista/larguraLinha/larguraBarra/
   paddingHorizontalLista com o padding computado de medirTextoLinhasModelos
   (shim .model-list 16px no Linux → 4+16=20); o harness irmão da fiel 1.5.3
   Linux Electron mede o mesmo .model-list no mesmo dispatch; o workflow só
   liga os dois no dispatch manual `medir_rolagem_linux` e compartilha o
   checkout/preparo da fiel com o gate do tutor (OR, sem baixar 2×). */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';

import {
  PADDING_HORIZONTAL_LISTA, decodificarKeptRolagem, larguraDaBarra,
  lerArgumentosRolagemLinux, paddingHorizontalDaLista, resumirLargurasRolagem,
} from '../scripts/provar-tauri-opencode-rolagem-linux.mjs';
import {
  BOUNDS_ROLAGEM, DPR_FIEL_ROLAGEM, MODELOS_FAKE_ROLAGEM,
  lerArgumentosFielRolagemLinux,
} from '../scripts/capturar-153-opencode-rolagem-linux.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAIZ_REPO = path.resolve(RAIZ, '..');
const ler = (/** @type {string} */ relativo) => readFileSync(path.join(RAIZ, relativo), 'utf8').replace(/\r\n/g, '\n');
const workflow = readFileSync(path.join(RAIZ_REPO, '.github/workflows/app-testes.yml'), 'utf8').replace(/\r\n/g, '\n');

test('harness rolamento Linux: argumentos, kept e resumo da barra com padding medido (puro)', () => {
  const opcoes = lerArgumentosRolagemLinux(['--binario', '/tmp/porte', '--tema', 'escuro', '--saida', 'saida-x']);
  assert.equal(opcoes.binario, path.resolve('/tmp/porte'));
  assert.equal(opcoes.tema, 'escuro');
  assert.equal(opcoes.saida, path.resolve('saida-x'));
  assert.equal(opcoes.timeoutMs, 240000);
  assert.equal(lerArgumentosRolagemLinux(['--binario', '/tmp/porte']).tema, 'claro', 'tema padrão claro');
  assert.throws(() => lerArgumentosRolagemLinux([]), /--binario=null; esperado o binário do porte/);
  assert.throws(() => lerArgumentosRolagemLinux(['--binario', '/tmp/porte', '--tema', 'azul']), /--tema="azul"; esperado claro\|escuro/);
  assert.throws(() => lerArgumentosRolagemLinux(['--binario', '/tmp/porte', '--timeout-ms', '0']), /--timeout-ms="0"; esperado número de ms > 0/);

  const despejo = {linhas: [{caminho: 'body', attrs: {role: 'listbox'}, rect: [773, 133, 314, 321]}]};
  const metricas = {listRect: [773, 133, 314, 321], textoLinhas: {caixaLista: [773, 133, 314, 321], linhas: []}};
  const b64 = (/** @type {unknown} */ valor) => Buffer.from(JSON.stringify(valor)).toString('base64');
  assert.deepEqual(
    decodificarKeptRolagem(JSON.stringify([{b64: b64(despejo)}, {b64: b64(metricas)}]), 'topo'),
    {despejo, metricas},
  );
  assert.throws(() => decodificarKeptRolagem('[]', 'topo'), /topo: item 0 sem b64/);
  assert.throws(() => decodificarKeptRolagem(JSON.stringify([{b64: b64(despejo)}]), 'topo'), /topo: item 1 sem b64/);
  assert.throws(() => decodificarKeptRolagem(JSON.stringify([{b64: b64(despejo)}, {b64: Buffer.from('nope').toString('base64')}]), 'topo'),
    /topo: item 1 b64 não decodifica em JSON/);
  assert.throws(() => decodificarKeptRolagem(JSON.stringify([{b64: b64(despejo)}, {b64: b64([1])}]), 'topo'),
    /topo: item 1 recebido \[1\]; esperado objeto de métricas/);

  assert.equal(PADDING_HORIZONTAL_LISTA, 10, 'padding horizontal do .model-list na fiel (--space-1 4 + --space-2 6)');
  assert.equal(larguraDaBarra(314, 293), 11, 'fiel/macOS histórico: 314 − 10 − 293 = 11');
  assert.equal(larguraDaBarra(314, 294, 10), 10, 'fiel Linux clássico: 314 − 10 − 294 = 10');
  assert.equal(larguraDaBarra(314, 294, 20), 0, 'porte com shim 16px e overlay: 314 − 20 − 294 = 0');

  const semPadding = resumirLargurasRolagem({
    listRect: [773, 133, 314, 321],
    textoLinhas: {caixaLista: [773, 133, 314, 321], linhas: [{rect: [777, 137, 293, 48]}]},
  });
  assert.equal(semPadding.paddingHorizontalLista, 10, 'sem padding medido cai no CSS da fiel (fallback de fixture)');
  assert.equal(semPadding.paddingHorizontalMedido, false);
  assert.deepEqual(paddingHorizontalDaLista({}), {padding: 10, medido: false});

  const fiel = resumirLargurasRolagem({
    listRect: [773, 133, 314, 321],
    textoLinhas: {
      caixaLista: [773, 133, 314, 321], paddingLeft: 4, paddingRight: 6, paddingHorizontal: 10,
      linhas: [{rect: [777, 137, 294, 48]}, {rect: [777, 201, 294, 48]}],
    },
  });
  assert.equal(fiel.larguraLista, 314);
  assert.equal(fiel.larguraLinha, 294, 'linha da fiel Linux medida no run (clássico 10px)');
  assert.equal(fiel.paddingHorizontalLista, 10);
  assert.equal(fiel.paddingHorizontalMedido, true);
  assert.equal(fiel.larguraBarra, 10, 'barra derivada = 314 − 10 − 294');
  assert.equal(fiel.linhasVisiveis, 2);
  assert.deepEqual(fiel.largurasLinhas, [294]);

  const porte = resumirLargurasRolagem({
    listRect: [773, 133, 314, 298],
    textoLinhas: {
      caixaLista: [773, 133, 314, 298], paddingLeft: 4, paddingRight: 16,
      linhas: [{rect: [777, 137, 294, 48]}, {rect: [777, 201, 294, 64]}, {rect: [777, 265, 294, 48]}],
    },
  });
  assert.equal(porte.paddingHorizontalLista, 20, '4 + 16 (shim do .model-list no Linux)');
  assert.equal(porte.paddingHorizontalMedido, true, 'soma paddingLeft+paddingRight quando não vem somado');
  assert.equal(porte.larguraLinha, 294);
  assert.equal(porte.larguraBarra, 0, 'overlay do WebKitGTK: 314 − 20 − 294 = 0');
  assert.equal(porte.linhasVisiveis, 3);

  assert.throws(() => resumirLargurasRolagem({listRect: [773, 133, 314, 321], textoLinhas: {linhas: []}}),
    /esperado ao menos uma \.model-row visível/);
  assert.throws(() => resumirLargurasRolagem({}), /esperado caixa da lista com largura > 0/);
});

test('harness fiel 1.5.3 Linux do popover: argumentos, constantes e fonte (puro)', () => {
  const opcoes = lerArgumentosFielRolagemLinux(['--desk', '/tmp/ref153', '--tema', 'escuro', '--saida', 'saida-x']);
  assert.equal(opcoes.desk, path.resolve('/tmp/ref153'));
  assert.equal(opcoes.tema, 'escuro');
  assert.equal(opcoes.saida, path.resolve('saida-x'));
  assert.equal(opcoes.timeoutMs, 240000);
  assert.equal(lerArgumentosFielRolagemLinux(['--desk', '/tmp/ref153']).tema, 'claro', 'tema padrão claro');
  assert.throws(() => lerArgumentosFielRolagemLinux([]), /--desk=null; esperado a cópia isolada da 1\.5\.3/);
  assert.throws(() => lerArgumentosFielRolagemLinux(['--desk', '/tmp/ref153', '--tema', 'azul']), /--tema="azul"; esperado claro\|escuro/);
  assert.throws(() => lerArgumentosFielRolagemLinux(['--desk', '/tmp/ref153', '--timeout-ms', '0']), /--timeout-ms="0"; esperado número de ms > 0/);

  assert.deepEqual(BOUNDS_ROLAGEM, {x: 40, y: 50, width: 1100, height: 700}, 'mesma janela do harness do porte');
  assert.equal(DPR_FIEL_ROLAGEM, 1, 'DPR 1 como o Xvfb :95 do porte');
  assert.equal(MODELOS_FAKE_ROLAGEM, '60', 'catálogo fake largo o bastante para rolar');

  const fonte = ler('scripts/capturar-153-opencode-rolagem-linux.mjs');
  assert.match(fonte, /process\.platform !== 'linux'/, 'recusa fora do Linux');
  assert.match(fonte, /process\.env\.DISPLAY/, 'exige DISPLAY do Xvfb');
  assert.match(fonte, /montarEstadoTravado\('opencode-host'/, 'semente travada (guarda-sementes)');
  assert.match(fonte, /lado: 'fiel'/, 'semente do lado fiel');
  assert.match(fonte, /FAKE_OPENCODE_MANY_MODELS: MODELOS_FAKE_ROLAGEM/, 'catálogo fake com linhas suficientes');
  assert.match(fonte, /criarBaseIsolada\(/, 'base isolada comum');
  assert.match(fonte, /lancarAppIsolado\(/, 'lançamento pela função única');
  assert.match(fonte, /argumentosElectronIsolados\(iso\)/, '--user-data-dir temporário obrigatório');
  assert.match(fonte, /Emulation\.setDeviceMetricsOverride/, 'viewport lógico por CDP');
  assert.match(fonte, /width: BOUNDS_ROLAGEM\.width, height: BOUNDS_ROLAGEM\.height/, '1100×700 CSS (mesma janela)');
  assert.match(fonte, /deviceScaleFactor: DPR_FIEL_ROLAGEM/, 'DPR 1');
  assert.match(fonte, /exigirMateriaSintetica/, 'guarda da matéria sintética');
  assert.match(fonte, /medirTextoLinhasModelos/, 'mesma função de medição do porte');
  assert.match(fonte, /resumirLargurasRolagem/, 'mesmo resumo de larguras do porte');
  assert.match(fonte, /#model-indicator/, 'chip do modelo na fiel');
  assert.match(fonte, /#model-pop \.model-list/, 'lista do popover');
  assert.match(fonte, /Input\.dispatchMouseEvent/, 'clique de mouse real pelo CDP');
  assert.match(fonte, /#model-pop-connect/, 'botão real de conectar quando o tutor está offline');
  assert.match(fonte, /encerrarArvoreDoFilho/, 'encerra só a árvore do pid lançado');
  assert.match(fonte, /fiel-resumo-\$\{tema\}\.json/, 'grava o resumo da fiel');
  assert.match(fonte, /fiel-metricas-\$\{tema\}\.json/, 'grava as métricas cruas da fiel');
  assert.ok(!/writeFileSync\([^)]*(desk|config|estado|review|tutor-sessoes)\.json/.test(fonte),
    'harness não escreve estado de estudo no próprio roteiro');
  assert.ok(!/\bswift\b|screencapture|pbpaste|pbcopy/.test(fonte), 'sem ferramenta só-macOS no harness Linux');
  assert.ok(!/\bpkill\b|\bkillall\b|pgrep\s+-f/.test(fonte), 'sem kill por nome/pattern');
});

test('harness rolamento Linux: porte usa a sonda modelosrolagem, semente travada, X11 e fake (sem kill por nome)', () => {
  const fonte = ler('scripts/provar-tauri-opencode-rolagem-linux.mjs');
  assert.match(fonte, /montarEstadoTravado\('opencode-host'/, 'semente vem do módulo travado (guarda-sementes)');
  assert.match(fonte, /SUMMA_NATIVO_LADO_PROVA: 'modelosrolagem'/, 'reusa a sonda modelosrolagem (janela.rs + shim-boot)');
  assert.match(fonte, /SUMMA_NATIVO_TUTOR_FAKE: '1'/, 'tutor fake mora no próprio harness');
  assert.match(fonte, /FAKE_OPENCODE_MANY_MODELS: MODELOS_FAKE/, 'catálogo fake com linhas suficientes para rolar');
  assert.match(fonte, /criarBaseIsolada\(/, 'base isolada comum');
  assert.match(fonte, /lancarAppIsolado\(/, 'lançamento pela função única');
  assert.match(fonte, /'xdotool'/, 'clique/geometria por xdotool (Xvfb)');
  assert.match(fonte, /process\.platform !== 'linux'/, 'recusa fora do Linux');
  assert.match(fonte, /process\.env\.DISPLAY/, 'exige DISPLAY do Xvfb');
  assert.ok(!/\bpkill\b|\bkillall\b|pgrep\s+-f/.test(fonte), 'sem kill por nome/pattern');
  assert.ok(!fonte.includes('prova-zen'), 'não usa a feature prova-zen (build debug do job)');
  assert.ok(!/writeFileSync\([^)]*tutor-sessoes\.json/.test(fonte), 'harness não escreve estado de estudo no próprio roteiro');
  const janelaRs = ler('src-tauri/src/janela.rs');
  const shim = ler('casca-real/shim-boot.mjs');
  assert.match(janelaRs, /"modelosrolagem"/, 'allowlist do Rust aceita modelosrolagem');
  assert.match(shim, /modo === 'modelosrolagem'\) await sondarProvaRolagem\(\)/, 'despacho do shim chama a sonda');
  const shimModelos = ler('casca-real/modelos-rolagem-shim.mjs');
  assert.match(shimModelos, /paddingHorizontal: Math\.round\(\(paddingLeft \+ paddingRight\) \* 100\) \/ 100/,
    'medirTextoLinhasModelos devolve o padding horizontal computado (usado pelos dois harnesses)');
});

test('workflow: medição da barra fina só no dispatch manual, com a fiel 1.5.3 no mesmo job e sem baixar 2×', () => {
  assert.match(workflow, /medir_rolagem_linux:\n\s+description:[\s\S]*?default: false/,
    'entrada do dispatch nasce desligada (push não paga)');
  assert.match(workflow, /medir_tutor_linux:\n\s+description:[\s\S]*?default: false/, 'entrada do tutor intacta');
  const gate = /if: \$\{\{ (?:(?:success|always)\(\) && )?github\.event_name == 'workflow_dispatch' && inputs\.medir_rolagem_linux == true \}\}/g;
  assert.equal((workflow.match(gate) || []).length, 3, 'medição do porte, medição da fiel 1.5.3 e artefato no gate manual');
  const gateFiel = /if: \$\{\{ github\.event_name == 'workflow_dispatch' && \(inputs\.medir_tutor_linux == true \|\| inputs\.medir_rolagem_linux == true\) \}\}/g;
  assert.equal((workflow.match(gateFiel) || []).length, 2,
    'checkout/preparo da fiel 1.5.3 compartilhados pelos dois gates (uma cópia por run, com ou sem medir_tutor_linux)');
  assert.match(workflow, /node scripts\/provar-tauri-opencode-rolagem-linux\.mjs --binario "\$BIN" --tema "\$tema" --saida provas-rolagem-linux/,
    'passo chama o harness Linux do porte');
  assert.match(workflow, /node scripts\/capturar-153-opencode-rolagem-linux\.mjs --desk "\$DESK" --tema "\$tema" --saida provas-rolagem-linux/,
    'passo chama o harness Linux da fiel 1.5.3 no mesmo gate');
  assert.match(workflow, /Xvfb :95 -screen 0 1600x1000x24 -dpi 96/, 'Xvfb próprio da medição do porte (:95, sem colidir com o :97 da fiel do tutor)');
  assert.match(workflow, /Xvfb :96 -screen 0 1600x1000x24 -dpi 96/, 'Xvfb próprio da medição da fiel');
  assert.match(workflow, /cat provas-rolagem-linux\/resumo-\*\.json >> "\$GITHUB_STEP_SUMMARY"/, 'resumo do porte no sumário');
  assert.match(workflow, /cat provas-rolagem-linux\/fiel-resumo-\*\.json >> "\$GITHUB_STEP_SUMMARY"/, 'resumo da fiel no sumário');
  assert.match(workflow, /name: rolagem-linux-webkitgtk/, 'artefato com a medição dos dois lados');
  assert.match(workflow, /path: app\/provas-rolagem-linux\//, 'artefato da pasta da prova');
  assert.match(workflow, /node scripts\/prova-dois-monitores-linux\.mjs/, 'prova existente dos dois monitores intacta');
  assert.ok(!workflow.includes('GTK_OVERLAY_SCROLLING'), 'sem GTK_OVERLAY_SCROLLING (regime overlay default)');
  const inicioJob = workflow.indexOf('dois-monitores-linux:');
  for (const nome of [
    'Medir barra fina do popover de modelos Linux/WebKitGTK (Xvfb)',
    'Medir fiel 1.5.3 do popover de modelos no Linux (Xvfb + DPR 1)',
    'Artefato medição barra fina Linux (WebKitGTK × fiel 1.5.3)',
  ]) {
    const pos = workflow.indexOf(nome);
    assert.ok(pos > inicioJob, `${nome}: mora no job dois-monitores-linux`);
    const fim = workflow.indexOf('\n      - name:', pos + nome.length);
    const bloco = workflow.slice(pos, fim > pos ? fim : undefined);
    assert.ok(!bloco.includes('continue-on-error'), `${nome}: hard-fail`);
  }
  const inicioFiel = workflow.indexOf('Medir fiel 1.5.3 do popover de modelos no Linux (Xvfb + DPR 1)');
  const fimFiel = workflow.indexOf('\n      - name:', inicioFiel + 10);
  const blocoFiel = workflow.slice(inicioFiel, fimFiel > inicioFiel ? fimFiel : undefined);
  assert.match(blocoFiel, /for tema in claro escuro/, 'dois temas da fiel no popover');
  assert.match(blocoFiel, /test -f "\$DESK\/main\.cjs"/, 'falha nomeada se a cópia da fiel não foi preparada');
});
