// @ts-check
/* Guardas da medição Linux/WebKitGTK (fatia tutor-linux-workflow, D2=b):
   o harness roda só no Linux, semeia pelo módulo travado (sem escrever
   estado no próprio roteiro), reusa a sonda `mesacorrecao`, exige DPR 2 e
   falha nomeada quando a medição/foto não sai; o workflow só liga os
   passos no dispatch manual (`medir_tutor_linux=true`), sem
   continue-on-error e sem afrouxar o passo existente do dois-monitores. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {PNG} from 'pngjs';

import {
  PAD_TITULO_BARRA, decodificarKeptUltimo, lerArgumentosTutorLinux,
  preencherBarraTitulo, resumirMedicao,
} from '../scripts/provar-tauri-tutormesa-linux.mjs';

const RAIZ = new URL('..', import.meta.url);
const RAIZ_REPO = new URL('../../', import.meta.url);
const ler = (/** @type {string} */ relativo) => readFileSync(new URL(relativo, RAIZ), 'utf8').replace(/\r\n/g, '\n');
const fonteHarness = ler('scripts/provar-tauri-tutormesa-linux.mjs');
const fonteTraco = ler('scripts/analisar-traco-pre-mono.mjs');
const workflow = readFileSync(new URL('.github/workflows/app-testes.yml', RAIZ_REPO), 'utf8').replace(/\r\n/g, '\n');

test('harness Linux: argumentos, kept e resumo da medição (puro)', () => {
  const opcoes = lerArgumentosTutorLinux(['--binario', '/tmp/porte', '--tema', 'escuro', '--saida', 'saida-x']);
  assert.equal(opcoes.binario, path.resolve('/tmp/porte'));
  assert.equal(opcoes.tema, 'escuro');
  assert.equal(opcoes.saida, path.resolve('saida-x'));
  assert.equal(opcoes.timeoutMs, 240000);
  assert.equal(lerArgumentosTutorLinux(['--binario', '/tmp/porte']).tema, 'claro', 'tema padrão claro');
  assert.throws(() => lerArgumentosTutorLinux([]), /--binario=null; esperado o binário do porte/);
  assert.throws(() => lerArgumentosTutorLinux(['--binario', '/tmp/porte', '--tema', 'azul']), /--tema="azul"; esperado claro\|escuro/);
  assert.throws(() => lerArgumentosTutorLinux(['--binario', '/tmp/porte', '--timeout-ms', '0']), /--timeout-ms="0"; esperado número de ms > 0/);

  const b64 = Buffer.from(JSON.stringify({dom: {pre: {lineHeight: '23.75px'}}})).toString('base64');
  assert.deepEqual(decodificarKeptUltimo(JSON.stringify([{b64}]), 'medicao'), {dom: {pre: {lineHeight: '23.75px'}}});
  assert.throws(() => decodificarKeptUltimo('[]', 'medicao'), /medicao: última gravação sem b64/);
  assert.throws(() => decodificarKeptUltimo(JSON.stringify([{b64: Buffer.from('nope').toString('base64')}]), 'medicao'),
    /medicao: b64 não decodifica em JSON/);

  const resumo = resumirMedicao({
    fontes: {plexMono: ['IBM Plex Mono|400|normal|loaded', 'IBM Plex Mono|600|normal|loaded'], check: {plexMono600: true}},
    canvas: {plexMono600: {const: {largura: 45}}, menlo: {const: {largura: 45.1538, subida: 10.5322, descida: 0.2124}}},
    dom: {pre: {lineHeight: '23.75px', rect: [813, 356.6484, 364, 71.5]}, preTexto: [[1, 2, 3, 4], [1, 5, 3, 4]], constSpan: {rect: [825, 370.1484, 45, 19.5]}},
    katex: [{}, {}],
  });
  assert.deepEqual(resumo, {
    face600: true, check600: true, avancoConst: 45,
    menlo: {largura: 45.1538, subida: 10.5322, descida: 0.2124},
    linhaPre: '23.75px', alturaPre: 71.5, linhasPre: 2,
    constRect: [825, 370.1484, 45, 19.5], katex: 2,
  });
  assert.throws(() => resumirMedicao(null), /esperado o objeto de medirPreMono/);
});

test('faixa de 32 px CSS (64 px @2x) iguala a foto da fiel sem tocar no conteúdo', () => {
  const imagem = new PNG({width: 2, height: 2});
  imagem.data.fill(120);
  for (let i = 3; i < imagem.data.length; i += 4) imagem.data[i] = 255;
  const claro = PNG.sync.read(preencherBarraTitulo(PNG.sync.write(imagem), 'claro'));
  assert.equal(claro.height, 2 + PAD_TITULO_BARRA, 'altura cresce a faixa');
  assert.equal(claro.width, 2, 'largura preservada');
  assert.deepEqual([claro.data[0], claro.data[1], claro.data[2], claro.data[3]], [255, 255, 255, 255], 'faixa clara = fundo branco');
  const p = PAD_TITULO_BARRA * 2 * 4;
  assert.deepEqual([claro.data[p], claro.data[p + 1], claro.data[p + 2]], [120, 120, 120], 'conteúdo original começa depois da faixa');
  const escuro = PNG.sync.read(preencherBarraTitulo(PNG.sync.write(imagem), 'escuro'));
  assert.deepEqual([escuro.data[0], escuro.data[1], escuro.data[2]], [22, 22, 22], 'faixa escura = fundo do tema');
  assert.equal(PAD_TITULO_BARRA, 64, '32 px CSS × DPR 2');
});

test('harness Linux: sonda existente, DPR 2, semente travada e foto X11 (sem kill por nome)', () => {
  assert.match(fonteHarness, /montarEstadoTravado\('plano-congelado'/,
    'semente vem do módulo travado (guarda-sementes), não de escrita local');
  assert.ok(!/writeFileSync\([^)]*tutor-sessoes\.json/.test(fonteHarness),
    'harness não escreve estado de estudo no próprio roteiro');
  assert.match(fonteHarness, /SUMMA_NATIVO_LADO_PROVA: 'mesacorrecao'/, 'reusa a sonda mesacorrecao');
  assert.match(fonteHarness, /GDK_SCALE: '2'/, 'DPR 2 como o par macOS');
  assert.match(fonteHarness, /sonda-pre-mono/, 'decodifica a medição pré-mono');
  assert.match(fonteHarness, /sonda-estrutura/, 'decodifica o despejo estrutural');
  assert.match(fonteHarness, /sonda-mensagens-sem-rolagem/, 'decodifica a medição SEM overflow do porte (condição 1)');
  assert.match(fonteHarness, /sem-rolagem-porte-\$\{tema\}\.json/, 'grava o estado sem rolagem do porte');
  assert.match(fonteHarness, /validarMedicaoSemRolagem\(semRolagem, 'porte'\)/, 'valida transborda=false antes de gravar');
  assert.match(fonteHarness, /execFileSync\('import'/, 'foto da janela por ImageMagick (X11)');
  assert.match(fonteHarness, /'xdotool'/, 'lê geometria/hover por xdotool');
  assert.match(fonteHarness, /criarBaseIsolada/, 'base isolada comum');
  assert.match(fonteHarness, /lancarAppIsolado/, 'lançamento pela função única');
  assert.match(fonteHarness, /process\.platform !== 'linux'/, 'recusa fora do Linux');
  assert.match(fonteHarness, /1190×731 CSS a DPR 2/, 'falha se o DPR não subir');
  assert.ok(!/\bpkill\b|\bkillall\b|pgrep\s+-f/.test(fonteHarness), 'sem kill por nome/pattern');
  assert.match(fonteTraco, /process\.argv\.indexOf\('--base'\)/, 'análise do traço aceita --base');
  assert.match(fonteTraco, /resolve\(process\.argv\[indiceBase \+ 1\]\)/, '--base resolve a pasta preparada');
});

test('workflow: medição só no dispatch manual, sem afrouxar o job existente', () => {
  assert.match(workflow, /medir_tutor_linux:\n\s+description:[\s\S]*?default: false/,
    'entrada do dispatch nasce desligada (push não paga)');
  const gate = /if: \$\{\{ (?:(?:success|always)\(\) && )?github\.event_name == 'workflow_dispatch' && inputs\.medir_tutor_linux == true \}\}/g;
  assert.equal((workflow.match(gate) || []).length, 5, 'medição, fiel, análise, comparação e artefato no gate manual do tutor');
  const gateFiel = /if: \$\{\{ github\.event_name == 'workflow_dispatch' && \(inputs\.medir_tutor_linux == true \|\| inputs\.medir_rolagem_linux == true\) \}\}/g;
  assert.equal((workflow.match(gateFiel) || []).length, 2,
    'checkout/preparo da fiel 1.5.3 compartilhados com o gate da medição do popover (uma cópia só)');
  assert.match(workflow, /"sem-rolagem-fiel-\$tema\.json" "sem-rolagem-porte-\$tema\.json"/,
    'comparação exige as medições SEM overflow dos dois lados (condição 1) no mesmo run');
  assert.match(workflow, /node scripts\/prova-dois-monitores-linux\.mjs --binario "\$GITHUB_WORKSPACE\/app\/src-tauri\/target\/debug\/summa-nativo-tauri"/,
    'prova existente dos dois monitores segue intacta');
  assert.match(workflow, /tutor-linux-workflow[\s\S]*provar-tauri-tutormesa-linux\.mjs/, 'passo chama o harness Linux');
  assert.match(workflow, /analisar-tutormesa-katex-codigo\.mjs --dir "\$D\/rodada2"/, 'reusa o comparador da mesa');
  assert.match(workflow, /analisar-traco-pre-mono\.mjs --base "\$D"/, 'reusa o analisador do traço');
  assert.match(workflow, /fixtures-capturas\/pre-linha-derivada\/fiel-mesa-\*\.json/, 'fiel versionado do último par');
  assert.match(workflow, /name: tutor-linux-webkitgtk/, 'artefato com medição/fotos');
  assert.match(workflow, /path: app\/provas-tutor-linux\//, 'artefato da pasta da prova');
  const inicio = workflow.indexOf('Medir Tutor real Linux/WebKitGTK (Xvfb + DPR 2)');
  const fimPasso = workflow.indexOf('\n      - name:', inicio);
  const bloco = workflow.slice(inicio, fimPasso > inicio ? fimPasso : undefined);
  assert.ok(inicio > workflow.indexOf('dois-monitores-linux:'), 'passo mora no job dois-monitores-linux');
  assert.ok(!bloco.includes('continue-on-error'), 'hard-fail: medição/foto ausente não é mascarada');
  assert.match(bloco, /Xvfb :98/, 'Xvfb próprio da medição');
  assert.match(bloco, /for tema in claro escuro/, 'dois temas');
});
