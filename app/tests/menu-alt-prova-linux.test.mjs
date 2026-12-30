// @ts-check
/* B.11 N36: prova ao vivo do menu Alt no Linux/Xvfb. Aqui fixa-se a parte
   pura (diferença de linhas da captura X11 para achar o deslocamento do
   conteúdo, barra visível/oculta e clique no conteúdo) e confere-se que o
   script de CI já roda os seis passos (autoHideMenuBar fiel:
   `desk-menu.cjs:122`, `main.cjs:181`, `sidechat-window-host.cjs:121,198`)
   na principal e na lateral solta, medindo pixels e não só o log. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {
  ALTURA_MAXIMA_BARRA, ALTURA_MINIMA_BARRA, LINHAS_TOPO_COMPARACAO, MINIMO_LINHAS_INFORMATIVAS,
  PASSOS_MENU_ALT, coordenadaCliqueConteudo, contarLinhasInformativas,
  descreverCaptura, encontrarDeslocamentoConteudo, interpretarGeometriaXwininfo,
  normalizarIdX11, validarBarraOculta, validarBarraVisivel,
} from '../scripts/menu-alt-prova-linux.mjs';

const RAIZ_PORT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const SAIDA_XWININFO = [
  '',
  'xwininfo: Window id: 0x3e00003 "Summa"',
  '',
  '  Absolute upper-left X:  1940',
  '  Absolute upper-left Y:  20',
  '  Relative upper-left X:  0',
  '  Relative upper-left Y:  0',
  '  Width:  1000',
  '  Height:  700',
  '  Map State: IsViewable',
  '',
].join('\n');

/**
 * Captura sintética: linhas informativas com hashes estáveis por posição;
 * as demais são uniformes (hash do fundo) e não participam da medida.
 * @param {number} largura @param {number} altura
 * @param {Record<number, string>} informativas hash por y informativo
 * @returns {import('../scripts/menu-alt-prova-linux.mjs').CapturaJanela}
 */
function captura(largura, altura, informativas) {
  return {
    largura,
    altura,
    linhas: Array.from({length: altura}, (_, y) => (
      informativas[y] !== undefined
        ? {h: String(informativas[y]), u: false}
        : {h: 'fundo0', u: true}
    )),
  };
}

/**
 * Desloca o conteúdo para baixo por `delta` px (a barra ocupa 0..delta-1)
 * e pode refluir/alterar o rodapé (linhas >= limiteRodape).
 * @param {ReturnType<typeof captura>} oculta
 * @param {number} delta
 * @param {Record<number, string>} [rodape]
 * @returns {ReturnType<typeof captura>}
 */
function comBarraVisivel(oculta, delta, rodape = {}) {
  const {largura, altura} = oculta;
  const linhas = [];
  for (let y = 0; y < altura; y++) {
    if (y < delta) {
      const barra = y === 3 ? {h: 'barra-item3', u: false} : {h: 'barra', u: y === 0 ? false : true};
      linhas.push(barra);
      continue;
    }
    const origem = y - delta;
    const linha = oculta.linhas[origem];
    if (rodape[origem] !== undefined) linhas.push({h: String(rodape[origem]), u: false});
    else if (linha) linhas.push({...linha});
    else linhas.push({h: 'fundo0', u: true});
  }
  return {largura, altura, linhas};
}

/** Captura oculta de 100×200 com 10 linhas informativas na faixa do topo (<40) e 2 no rodapé. */
function ocultaBase() {
  return captura(100, 200, {
    2: 'linha-2', 6: 'linha-6', 10: 'linha-10', 14: 'linha-14',
    18: 'linha-18', 22: 'linha-22', 26: 'linha-26', 30: 'linha-30',
    34: 'linha-34', 38: 'linha-38', 42: 'linha-42',
    150: 'rodape-150', 170: 'rodape-170',
  });
}

test('menu-alt: normalizarIdX11 iguala o decimal do xdotool ao hex do xwininfo', () => {
  assert.equal(normalizarIdX11('0x3E00003'), '0x3e00003');
  assert.equal(normalizarIdX11('65011715'), '0x3e00003');
  assert.equal(normalizarIdX11(String(0x3e00003)), '0x3e00003');
  assert.equal(normalizarIdX11('nome-qualquer'), 'nome-qualquer');
});

test('menu-alt: xwininfo -id vira geometria absoluta e Map State, com erro nomeado', () => {
  assert.deepEqual(interpretarGeometriaXwininfo(SAIDA_XWININFO, '0x3e00003'), {
    x: 1940, y: 20, width: 1000, height: 700, mapState: 'IsViewable',
  });
  assert.throws(
    () => interpretarGeometriaXwininfo('xwininfo: Window id: 0x1', '0x1'),
    /xwininfo -id 0x1 recebido sem Absolute upper-left X.*esperado saída completa do xwininfo/,
  );
});

test('menu-alt: contarLinhasInformativas ignora as linhas uniformes', () => {
  const base = ocultaBase();
  assert.equal(contarLinhasInformativas(base), 13);
  assert.equal(contarLinhasInformativas({largura: 10, altura: 3, linhas: [{h: 'a', u: true}, {h: 'b', u: true}, {h: 'c', u: true}]}), 0);
  assert.match(descreverCaptura(base), /linhas=200 informativas=13 tamanho=100x200/);
});

test('menu-alt: encontrarDeslocamentoConteudo acha a altura da barra pelo deslocamento das linhas informativas', () => {
  const oculta = ocultaBase();
  for (const delta of [8, 25, 32, 47, ALTURA_MAXIMA_BARRA]) {
    const visivel = comBarraVisivel(oculta, delta);
    const medida = encontrarDeslocamentoConteudo(oculta, visivel);
    assert.equal(medida.encontrado, true);
    assert.equal(medida.deslocamento, delta, `delta ${delta}`);
    assert.equal(medida.taxa, 1, `delta ${delta}: todas as linhas informativas do topo alinham`);
    assert.ok(medida.total >= MINIMO_LINHAS_INFORMATIVAS);
  }
  assert.equal(ALTURA_MINIMA_BARRA, 8);
  assert.equal(ALTURA_MAXIMA_BARRA, 80);
  assert.equal(LINHAS_TOPO_COMPARACAO, 40);
});

test('menu-alt: o rodapé que reflui ao encolher a área útil não interfere na medida do topo', () => {
  const oculta = ocultaBase();
  /* As linhas informativas do rodapé mudam (composer preso à base), mas a
     faixa do topo (LINHAS_TOPO_COMPARACAO=40) é a que mede o deslocamento
     em bloco do cabeçalho. */
  const visivel = comBarraVisivel(oculta, 25, {150: 'rodape-refluido', 170: 'rodape-refluido2'});
  const medida = encontrarDeslocamentoConteudo(oculta, visivel);
  assert.equal(medida.deslocamento, 25);
  assert.equal(medida.taxa, 1);
  /* Linhas informativas fora da faixa do topo não entram na conta. */
  assert.equal(medida.total, 10);
});

test('menu-alt: sem barra (ou com menos linhas informativas que o mínimo) não encontra deslocamento', () => {
  const oculta = ocultaBase();
  const semBarra = encontrarDeslocamentoConteudo(oculta, oculta);
  assert.equal(semBarra.encontrado, false);
  assert.ok(semBarra.taxa < 0.9 || !semBarra.encontrado);

  const vazia = captura(100, 200, {});
  const medidaVazia = encontrarDeslocamentoConteudo(vazia, comBarraVisivel(vazia, 25));
  assert.equal(medidaVazia.encontrado, false, 'janela em branco não mede nada');
  assert.equal(medidaVazia.total, 0);
});

test('menu-alt: validarBarraVisivel aceita a barra com conteúdo deslocado e reprova oculta ou sem deslocar', () => {
  const oculta = ocultaBase();
  const visivel = comBarraVisivel(oculta, 26);
  assert.deepEqual(validarBarraVisivel(oculta, visivel), {deslocamento: 26, iguais: 10, total: 10, taxa: 1});
  assert.throws(
    () => validarBarraVisivel(oculta, oculta),
    /recebido .*"taxa":0.*esperado o conteúdo deslocado para baixo entre 8 e 80 px/,
  );
  assert.throws(
    () => validarBarraVisivel({...oculta, largura: 99}, visivel),
    /mesma janela nas duas capturas/,
  );
  const emBranco = captura(100, 200, {});
  assert.throws(
    () => validarBarraVisivel(emBranco, comBarraVisivel(emBranco, 25)),
    /0 linha\(s\) informativa\(s\) na captura oculta; esperado >= 5/,
  );
});

test('menu-alt: validarBarraOculta exige as linhas informativas na mesma posição e tolera só ruído pequeno', () => {
  const oculta = ocultaBase();
  assert.deepEqual(validarBarraOculta(oculta, oculta), {iguais: 10, total: 10, taxa: 1});
  /* Uma linha informativa diferente de 10 na faixa do topo: 9/10=0.900 < 0.95 → reprova. */
  const comUmaDiferenca = {...oculta, linhas: oculta.linhas.map((l, y) => (y === 22 ? {h: 'outro', u: false} : {...l}))};
  assert.throws(
    () => validarBarraOculta(oculta, comUmaDiferenca),
    /recebido iguais=9\/10 taxa=0\.900 linhasDivergentes=\[22\]; esperado >= 0\.95/,
  );
  const barra = comBarraVisivel(oculta, 25);
  assert.throws(() => validarBarraOculta(oculta, barra), /esperado >= 0\.95 das linhas informativas coincidindo/);
  /* 40 linhas informativas na faixa do topo com 1 diferença: 39/40=0.975 >= 0.95 → passa (ruído de cursor). */
  /** @type {Record<number, string>} */
  const muitas = {};
  for (let y = 0; y < 40; y++) muitas[y] = `texto-${y}`;
  const a = captura(100, 120, muitas);
  const b = captura(100, 120, {...muitas, 15: 'cursor-piscando'});
  const tolerada = validarBarraOculta(a, b);
  assert.equal(tolerada.iguais, 39);
  assert.equal(tolerada.total, 40);
  assert.ok(tolerada.taxa > 0.95);
  const c = captura(100, 120, {...muitas, 15: 'x', 20: 'y', 25: 'z', 30: 'w'});
  assert.throws(() => validarBarraOculta(a, c), /iguais=36\/40 taxa=0\.900/);
});

test('menu-alt: coordenadaCliqueConteudo mira o meio do conteúdo visível abaixo da barra e recusa inválidos', () => {
  assert.deepEqual(coordenadaCliqueConteudo(1000, 700, 25), {x: 500, y: 363});
  assert.deepEqual(coordenadaCliqueConteudo(1100, 700, 26), {x: 550, y: 363});
  assert.deepEqual(coordenadaCliqueConteudo(400, 800, 24), {x: 200, y: 412});
  assert.throws(() => coordenadaCliqueConteudo(1000, 700, 0), /deslocamento=0; esperado janela positiva/);
  assert.throws(() => coordenadaCliqueConteudo(0, 700, 25), /largura=0/);
  assert.throws(() => coordenadaCliqueConteudo(1000, 700, 700), /deslocamento=700/);
});

test('menu-alt: PASSOS_MENU_ALT lista os seis passos exigidos do autoHideMenuBar', () => {
  assert.deepEqual([...PASSOS_MENU_ALT], [
    'barra oculta ao nascer',
    'Alt solto mostra',
    'Alt de novo esconde',
    'Alt+outra tecla não mostra',
    'com a barra visível, clique no conteúdo esconde',
    'com a barra visível, perda de foco esconde',
  ]);
});

test('menu-alt: o script de CI prova os seis passos capturando pixels no X11 e dirigindo xdotool à janela do pid', () => {
  const script = readFileSync(path.join(RAIZ_PORT, 'scripts/prova-dois-monitores-linux.mjs'), 'utf8');
  for (const frase of [
    'passo="barra oculta ao nascer"',
    'passo="Alt solto mostra"',
    'passo="Alt de novo esconde"',
    'passo="Alt+outra tecla não mostra"',
    'passo="clique no conteúdo esconde"',
    'passo="perda de foco esconde"',
  ]) {
    assert.ok(script.includes(frase), `o script de CI contém ${frase}`);
  }
  assert.match(script, /provarMenuAltJanelaPrincipal\(/);
  assert.match(script, /provarMenuAltJanelaSidechat\(/);
  assert.match(script, /SUMMA_NATIVO_LADO_PROVA:\s*'detach'/, 'a lateral solta abre pela sonda detach, sem novo workflow');
  assert.match(script, /SUMMA_SYSTEM_TITLEBAR:\s*'1'/, 'a prova da principal isola a barra nativa do Alt do menu ≡ do renderer');
  assert.match(script, /execFileSync\('xdotool', \['search', '--onlyvisible', '--pid'/, 'xdotool é filtrado pelo pid lançado');
  assert.match(script, /getwindowfocus recebido .*esperado a janela/, 'confere o foco na janela provada');
  assert.match(script, /mousemove', '--window', idJanela/, 'o clique é relativo à janela provada');
  assert.match(script, /x11-linhas-janela\.py/, 'mede os pixels da janela X11 (XGetImage), não só o log');
  assert.match(script, /validarBarraVisivel\(oculta, medida\.captura/, 'valida o deslocamento observável do conteúdo');
  assert.match(script, /await provarMenuAltLinux\(binario\)/, 'o caso roda no script que o workflow já chama');
  const py = readFileSync(path.join(RAIZ_PORT, 'scripts/x11-linhas-janela.py'), 'utf8');
  assert.match(py, /XGetImage/, 'o helper Python lê a imagem pela libX11');
  assert.match(py, /uniforme/, 'marca linhas uniformes para a medida não casar fundo com fundo');
});

test('menu-alt: recarga com menu aberto espera popup viewable+grab, diagnostica timeout e mantém os 5000 ms do marcador', () => {
  const script = readFileSync(path.join(RAIZ_PORT, 'scripts/prova-dois-monitores-linux.mjs'), 'utf8');
  const inicioRecarga = script.indexOf('async function provarRecargaComMenuAberto');
  const fimRecarga = script.indexOf('async function principal');
  assert.ok(inicioRecarga >= 0 && fimRecarga > inicioRecarga, 'achou provarRecargaComMenuAberto antes de principal');
  const recarga = script.slice(inicioRecarga, fimRecarga);

  /* Prontidão real do popup: Map State IsViewable + grab de teclado alheio
     (XGrabKeyboard → AlreadyGrabbed), desfazendo na hora com XUngrabKeyboard
     se o próprio processo conseguir o grab; 2 verificações consecutivas. */
  assert.match(script, /function sondarGrabTeclado\(/, 'sonda o grab de teclado de fora (libX11)');
  assert.match(script, /XGrabKeyboard/, 'consulta o grab via XGrabKeyboard');
  assert.match(script, /XUngrabKeyboard/, 'desfaz o grab de sonda se ele tiver sucesso');
  assert.match(script, /'if status == 0:',\r?\n\s+'    lib\.XUngrabKeyboard\(d, 0\)',/, 'GrabSuccess(0) é desfeito imediatamente');
  assert.match(script, /pronto: status === 1/, 'AlreadyGrabbed(1) confirma o grab do menu GTK');
  assert.match(script, /async function aguardarPopupPronto\(pid, rotulo, limiteMs = 3000\)/, 'prontidão tem limite próprio de 3000 ms');
  assert.match(script, /lida\.mapState === 'IsViewable'/, 'exige popup mapeado/viewable');
  assert.match(script, /consecutivas >= 2/, 'exige 2 verificações consecutivas de viewable+grab');
  assert.match(script, /if \(!aindaExiste\)/, 'confere que o popup continua existindo');

  /* Ordem: prontidão antes de Ctrl+Shift+R, revalidação 200 ms depois e
     antes de Ctrl+R; um único envio de cada tecla (sem retry cego). */
  const posPronto = recarga.indexOf("await aguardarPopupPronto(pid, 'após Alt', 3000)");
  const posShift = recarga.indexOf("xdotool(['key', 'ctrl+shift+r'])");
  const posEspera200 = recarga.indexOf('await esperar(200)', posShift);
  const posRevalidado = recarga.indexOf("await aguardarPopupPronto(pid, 'após Ctrl+Shift+R', 3000)");
  const posCtrlR = recarga.indexOf("xdotool(['key', 'ctrl+r'])");
  assert.ok(posPronto >= 0 && posShift > posPronto, 'prontidão após Alt vem antes de Ctrl+Shift+R');
  assert.ok(posEspera200 > posShift && posRevalidado > posEspera200, 'revalida viewable+grab 200 ms após Ctrl+Shift+R');
  assert.ok(posCtrlR > posRevalidado, 'Ctrl+R só sai depois da revalidação');
  assert.equal(recarga.split("xdotool(['key', 'ctrl+r'])").length - 1, 1, 'um único Ctrl+R, sem retry cego');
  assert.equal(recarga.split("xdotool(['key', 'ctrl+shift+r'])").length - 1, 1, 'um único Ctrl+Shift+R');

  /* Asserção de recarga intacta e com o mesmo limite de 5000 ms. */
  const padraoRecarga = '/\\[casca-barra\\] menu aberto[^\\n]*\\n[\\s\\S]*?\\[casca-menu\\] recarregar via=eval/';
  assert.ok(recarga.includes(padraoRecarga), 'regex original do fechamento antes da recarga preservado');
  assert.match(recarga, /'Ctrl\+R fecha o popup antes de disparar a recarga', 5000\);/,
    'limite de 5000 ms do marcador Ctrl+R inalterado');

  /* Diagnóstico no timeout (prontidão e marcador), sem apagar a mensagem original. */
  assert.match(script, /function diagnosticarRecargaComMenu\(pid, lerLogApp, runtime\)/);
  assert.match(script, /janelasVisiveis=\$\{JSON\.stringify\(janelas\)\}/);
  assert.match(script, /focoX=\$\{JSON\.stringify\(lerFocoX11\(\)\)\}/);
  assert.match(script, /grabTeclado=\$\{JSON\.stringify\(sondarGrabTeclado\(\)\)\}/);
  assert.match(script, /xwininfo', \['-root', '-tree'\]/, 'árvore X11 no diagnóstico');
  assert.match(script, /deskLogTail=\$\{JSON\.stringify\(deskLog\.slice\(-1200\)\)\}/);
  assert.match(script, /appLogTail=\$\{JSON\.stringify\(appLog\.slice\(-1200\)\)\}/);
  assert.match(recarga, /const diagnostico = diagnosticarRecargaComMenu\(pid, \(\) => estado\.log, iso\.runtimeDir\)/);
  assert.match(recarga, /console\.error\(`\[recarga-menu-linux\] FALHA diagnóstico: \$\{diagnostico\}`\)/);
  assert.match(recarga, /erro\.message = `\$\{erro\.message\} \[\$\{diagnostico\}\]`/, 'anexa diagnóstico sem apagar a mensagem original');
});
