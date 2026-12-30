// @ts-check
/* Tela inteira do tutor (fatia tutor-real-tela-inteira): as sondas de
   prova `ladoestrutura`/`mesaestrutura` rodam o turno real e despejam
   a estrutura NA MESMA execução — sem o relançamento sobre o runtime
   liquidado que restaurava o rascunho do composer e o foco do
   textarea no despejo do porte (artefato medido na varredura G3 e na
   fatia tutor-bolhas-g3: 10 ESTILO do botão enviar + ATTR value).
   O despejo+gravação mora num helper único usado também pela sonda
   `estrutura`; os modos passam pela whitelist do Rust
   (`lado_prova_de`), senão o shim nunca os recebe. Sem a fiação este
   teste falha; o comportamento (caixas iguais nos dois temas) é
   provado pelas recapturas da fatia, não por este arquivo. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {modoDeProvaAceito} from './apoio-modos-prova.mjs';

const shim = readFileSync(new URL('../casca-real/shim-boot.mjs', import.meta.url), 'utf8');
const casca = readFileSync(new URL('../casca.html', import.meta.url), 'utf8');

test('dispatch roteia ladoestrutura e mesaestrutura para turno + despejo na mesma execução', () => {
  assert.ok(shim.includes("modo === 'ladoestrutura'"), 'dispatch conhece ladoestrutura');
  assert.ok(shim.includes("modo === 'mesaestrutura'"), 'dispatch conhece mesaestrutura');
  assert.ok(shim.includes("await sondarProvaLateral('lado')"), 'ladoestrutura roda o turno lateral real');
  assert.ok(shim.includes('await sondarProvaMesaUma()'), 'mesaestrutura roda um turno da conversa principal');
  assert.ok(shim.includes('function sondarProvaMesaUma()'), 'sonda da mesa definida');
});

test('despejo e gravação moram num helper único usado pela sonda estrutura', () => {
  assert.ok(shim.includes('async function despejarEGravarEstrutura()'), 'helper único definido');
  assert.ok((shim.match(/despejarEGravarEstrutura\(\)/g) || []).length >= 3,
    'helper chamado pela estrutura e pelos dois modos combinados');
});

test('whitelist do Rust aceita os dois modos', () => {
  assert.ok(modoDeProvaAceito('ladoestrutura'), 'janela.rs aceita ladoestrutura');
  assert.ok(modoDeProvaAceito('mesaestrutura'), 'janela.rs aceita mesaestrutura');
});

test('laços de envio param quando o turno pintou, sem depender só do ocupado', () => {
  /* Turno rápido do fake (decisões de ms) liquida entre duas sondagens
     de ocupado (200 ms): medido em 15/12 com 12 turnos empilhados no
     lateral. O laço para por ocupado OU por mensagens novas pintadas;
     na mesa, campo esvaziado também prova o envio. */
  assert.ok(shim.includes('turnoPintado'), 'lateral observa mensagens pintadas');
  assert.ok(shim.includes('mensagensAntes'), 'lateral mede a base antes do envio');
  assert.ok(shim.includes("querySelectorAll('#sidechat-messages .sidechat-msg')"), 'seletor das bolhas do lateral');
  assert.ok(shim.includes('consumiu'), 'mesa prova o envio pelo campo esvaziado');
});

test('sondas combinadas travam a rolagem ao fundo antes do despejo', () => {
  /* O rolamento automático pousa em frações diferentes por motor
     (Chromium fracionário, WebKit inteiro): medido dy uniforme +2 na
     subárvore rolada da lateral depois, sem mudar tamanho nenhum.
     Travamento de prova como o blur: mesmo gesto nos dois lados. */
  assert.ok(shim.includes('function rolarConversasAoFundo('), 'helper de rolagem definido');
  assert.ok(shim.includes("rolarConversasAoFundo(['#sidechat-messages'])"), 'lateral rola ao fundo');
  assert.ok(shim.includes("rolarConversasAoFundo(['#messages'])"), 'mesa rola ao fundo');
});

test('casca.html regenerado carrega a fiação das sondas', () => {
  assert.ok(casca.includes('ladoestrutura'), 'casca.html tem ladoestrutura');
  assert.ok(casca.includes('mesaestrutura'), 'casca.html tem mesaestrutura');
  assert.ok(casca.includes('despejarEGravarEstrutura'), 'casca.html tem o helper único');
});
