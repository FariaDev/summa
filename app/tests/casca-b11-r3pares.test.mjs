// @ts-check
/* B.11 par visual R3 (backup/share): a sonda `backuppar` do porte e os
   roteiros fiel×porte do par 2382×1526. O comportamento dos 16 métodos
   desk.* já está coberto em casca-b11-r3-backup.test.mjs; aqui só a
   fiação de prova da fatia de capturas (modo na allowlist Rust,
   dispatch no shim, artefato embutido e guarda de isolamento nos dois
   roteiros). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {modoDeProvaAceito} from './apoio-modos-prova.mjs';
import {analisarJanelasAlerta, fecharDialogoConfirmarPendente, selecionarJanelaNova} from '../scripts/provar-tauri-r3par.mjs';

test('sonda backuppar: Rust aceita o modo, shim despacha e o artefato carrega a sonda', () => {
  assert.ok(modoDeProvaAceito('backuppar'), 'lado_prova_de aceita backuppar');
  const shim = fs.readFileSync(new URL('../casca-real/shim-boot.mjs', import.meta.url), 'utf8');
  assert.match(shim, /modo === 'backuppar'/, 'o dispatch chama a sonda');
  assert.match(shim, /sondarProvaBackupPar/, 'a sonda existe no shim');
  assert.match(shim, /guarda sintetica visivel=/, 'a sonda guarda a matéria sintética antes de clicar');
  const cascaHtml = fs.readFileSync(new URL('../casca.html', import.meta.url), 'utf8');
  assert.match(cascaHtml, /sondaBackupPar/, 'bloco embutido carrega a sonda');
});

test('roteiros do par R3: os dois passam pela guarda de isolamento com o mesmo rótulo', () => {
  for (const nome of ['capturar-153-r3par.mjs', 'provar-tauri-r3par.mjs']) {
    const fonte = fs.readFileSync(new URL(`../scripts/${nome}`, import.meta.url), 'utf8');
    assert.match(fonte, /criarBaseIsolada\('r3par'\)/, `${nome} cria a base isolada com o rótulo do par`);
    assert.match(fonte, /exigirMateriaSintetica/, `${nome} exige matéria sintética antes de fotografar`);
    assert.match(fonte, /2382×1526|1191, height: 763|width: 1191/, `${nome} semeia a janela do par (1191×763)`);
  }
});

test('sonda backuppar não roda fora de prova: o dispatch só chama com o modo exato', () => {
  const shim = fs.readFileSync(new URL('../casca-real/shim-boot.mjs', import.meta.url), 'utf8');
  assert.match(shim, /else if \(modo === 'backuppar'\) await sondarProvaBackupPar\(\);/, 'dispatch por modo exato');
});

test('janelas.swift --alerta: lista a UserNotificationCenter, filtra o pidDono opcional e o parser ignora área 0', () => {
  const fonte = fs.readFileSync(new URL('../scripts/janelas.swift', import.meta.url), 'utf8');
  assert.match(fonte, /let modoAlerta = argumentos\.contains\("--alerta"\)/, 'o modo --alerta existe (antes ou depois do pidDono)');
  assert.match(fonte, /NSRunningApplication\.runningApplications\(withBundleIdentifier:\s*"com\.apple\.UserNotificationCenter"\)/,
    'seleciona as janelas de com.apple.UserNotificationCenter');
  assert.match(fonte, /var filtroAlerta: Int32\? = nil/, 'pidDono opcional ao lado de --alerta');
  assert.match(fonte, /if let filtro = filtroAlerta, dono != filtro \{ continue \}/,
    'o filtro restringe à UserNotificationCenter dona (janelas.swift <pidDono> --alerta)');
  assert.match(fonte, /kCGWindowOwnerPID/, 'o modo <pid> segue filtrando pelo dono');
  assert.match(fonte, /Int32\(argumentos\[0\]\)/, 'o modo <pid> segue aceitando o pid numérico');
  assert.deepEqual(
    analisarJanelasAlerta([
      '101 500 10,20,300,200',
      '102 500 0,0,0,0',
      '103 501 40,50,0,120',
      'lixo 502 1,2,3,4',
      '',
    ].join('\n')),
    [{id: 101, pidDono: 500, x: 10, y: 20, w: 300, h: 200}],
    'formato "<numero> <pidDono> x,y,w,h" com janela de área 0 fora',
  );
});

test('esperarJanelaNova: aceita janela nova do app ou da UserNotificationCenter com pidDono', () => {
  const app = {id: 11, x: 1, y: 2, w: 100, h: 80};
  const alerta = {id: 22, pidDono: 999, x: 10, y: 20, w: 300, h: 200};
  assert.deepEqual(
    selecionarJanelaNova({pid: 77, idsAntes: new Set([1]), janelasApp: [app]}),
    {...app, pidDono: 77},
    'janela nova do app volta com o pid do app em pidDono',
  );
  assert.deepEqual(
    selecionarJanelaNova({pid: 77, idsAntes: new Set([1]), idsAlertaAntes: new Set([20]), janelasAlerta: [alerta]}),
    alerta,
    'janela nova da UserNotificationCenter volta com o pidDono dela',
  );
  assert.equal(
    selecionarJanelaNova({pid: 77, idsAntes: new Set([11]), idsAlertaAntes: new Set([22]), janelasApp: [app], janelasAlerta: [alerta]}),
    null,
    'janelas já vistas (app ou alerta) não contam',
  );
  assert.equal(
    selecionarJanelaNova({
      pid: 77, idsAntes: new Set(),
      janelasApp: [{id: 12, x: 0, y: 0, w: 0, h: 50}],
      janelasAlerta: [{id: 23, pidDono: 999, x: 0, y: 0, w: 50, h: 0}],
    }),
    null,
    'área 0 nunca é escolhida',
  );
});

test('ax-pressionar.swift: modos de alerta AX (--default-title/--default/--cancel) preservam o uso antigo', () => {
  const fonte = fs.readFileSync(new URL('../scripts/ax-pressionar.swift', import.meta.url), 'utf8');
  assert.match(fonte, /"--default-title"/, 'modo que imprime o título do AXDefaultButton');
  assert.match(fonte, /"--default"/, 'modo que confere o AXDefaultButton e dispara AXPress');
  assert.match(fonte, /"--cancel"/, 'modo kAXCancelAction (Esc)');
  assert.match(fonte, /"AXDefaultButton" as CFString/, 'lê AXDefaultButton da janela do alerta');
  assert.match(fonte, /kAXPressAction as CFString/, 'AXPress no botão padrão (Enter)');
  assert.match(fonte, /kAXCancelAction as CFString/, 'kAXCancelAction na janela do alerta (Esc)');
  assert.match(fonte, /guard tituloPadrao == esperado else/, 'só pressiona o botão padrão com o título esperado ("Cancelar")');
  assert.match(fonte, /kAXWindowsAttribute as CFString/, 'janelas AX do alerta vêm de kAXWindowsAttribute');
  assert.match(fonte, /let trecho = CommandLine\.arguments\[2\]/, 'uso antigo <pid> <trechoDoTitulo> intacto');
  assert.match(fonte, /CommandLine\.arguments\[3\] == "contar"/, 'modo contar intacto');
  assert.match(fonte, /CommandLine\.arguments\[3\] == "retangulo"/, 'modo retangulo intacto');
});

test('provar-tauri-r3par: alerta dirigido pelo pidDono, DEC 35 e Restaurar por AX, limpeza no finally', () => {
  const fonte = fs.readFileSync(new URL('../scripts/provar-tauri-r3par.mjs', import.meta.url), 'utf8');
  assert.match(fonte, /fotografarEtapa\('previa', 'previa'\);\r?\n\s*const idsAlertaAntes = new Set\(\(await janelasDoAlerta\(\)/,
    'snapshot idsAlertaAntes logo após fotografar a prévia');
  assert.match(fonte, /const alertaConfirmar = await esperarAlerta\(idsAlertaAntes, 30000\)/,
    'espera o alerta novo da UserNotificationCenter (não uma janela qualquer do app)');
  assert.match(fonte, /dialogoConfirmar = alertaConfirmar;[\s\S]*fotoJanelaId\(dialogoConfirmar\.pidDono, dialogoConfirmar\.id/,
    'rastreia dialogoConfirmar (id, pidDono) assim que o alerta aparece e fotografa pelo pidDono');
  assert.doesNotMatch(fonte, /gestosPid\(dialogoConfirmar\.pidDono, 'key'/,
    'Enter/Esc não posta tecla HID cega na UserNotificationCenter (.accessory ignora activate)');
  assert.doesNotMatch(fonte, /gestosPid\(dialogoConfirmar\.pidDono, 'clickabs'/,
    'confirmar não clica em fração cega da janela do alerta');
  assert.match(fonte, /axPressionar\(dialogoConfirmar\.pidDono, '--default-title', '--quadro', quadroConfirmar\)/,
    'Enter lê o AXDefaultButton da janela do alerta');
  assert.match(fonte, /if \(tituloPadrao !== 'Cancelar'\) \{/,
    'Enter afirma AXDefaultButton === "Cancelar" (DECISÃO nº 35)');
  assert.match(fonte, /axPressionar\(dialogoConfirmar\.pidDono, '--default', 'Cancelar', '--quadro', quadroConfirmar\)/,
    'Enter dispara AXPress no botão padrão "Cancelar"');
  assert.match(fonte, /axPressionar\(dialogoConfirmar\.pidDono, '--cancel', '--quadro', quadroConfirmar\)/,
    'Esc dispara kAXCancelAction na janela do alerta');
  assert.match(fonte, /const rotulo = PARAR_APOS === 'enter' \? 'rotulo=Some\("Cancelar"\)' : 'rotulo=None'/,
    'DEC 35 segue conferindo o rótulo registrado pelo app');
  assert.match(fonte, /axPressionar\(dialogoConfirmar\.pidDono, 'Restaurar'\)/,
    'fluxo completo pressiona "Restaurar" via AX');
  assert.doesNotMatch(fonte, /CONFIRMAR_FRACAO/, 'fração cega antiga saiu (errava o alvo entre boots)');
  assert.doesNotMatch(fonte, /\bpastaImportada\b/, 'sem variável indefinida');
  assert.match(fonte, /dirigirPicker\(pid, paths\.importada\)/, '2º picker aponta para a pasta sintética');
  assert.match(fonte, /let dialogoConfirmar = null;/, 'diálogo rastreado desde o início do tema');
  const iLimpeza = fonte.indexOf('await fecharDialogoConfirmarPendente(dialogoConfirmar)');
  const iDerrubar = fonte.indexOf('await derrubarFilho(', iLimpeza);
  assert.ok(iLimpeza > 0 && iDerrubar > iLimpeza, 'finally fecha o diálogo pendente antes de derrubarFilho');
  assert.doesNotMatch(fonte, /\bpkill\b|\bkillall\b|pgrep/, 'nunca mata processo por nome');
});

test('limpeza do diálogo: confere janelas.swift <pidDono> --alerta, pressiona AX "Cancelar" e faz poll até o id sumir', async () => {
  const janelaAberta = {id: 77, pidDono: 500, x: 10, y: 20, w: 300, h: 200};
  const pressionados = [];
  let listagens = 0;
  const desfecho = await fecharDialogoConfirmarPendente(
    {id: 77, pidDono: 500},
    {
      listarAlerta: async (pidDono) => {
        assert.equal(pidDono, 500, 'lista só os alertas do pidDono do diálogo');
        listagens++;
        return listagens <= 2 ? [janelaAberta] : [];
      },
      pressionarCancelar: async (pidDono) => { pressionados.push(pidDono); },
      dormir: async () => {},
      avisar: () => { throw new Error('não deveria avisar quando o diálogo some'); },
      intervaloMs: 10, limiteMs: 100,
    },
  );
  assert.equal(desfecho, 'fechado');
  assert.deepEqual(pressionados, [500], 'AX "Cancelar" uma vez no pidDono do alerta');
  assert.equal(listagens, 3, 'primeira listagem acha, pressiona, e o poll confirma o id fora');
});

test('limpeza do diálogo: já fechado ou id de outro pidDono não dispara AX', async () => {
  const pressionados = [];
  const opcoes = {
    pressionarCancelar: async (pidDono) => { pressionados.push(pidDono); },
    dormir: async () => {},
    avisar: () => {},
  };
  assert.equal(await fecharDialogoConfirmarPendente(null, opcoes), 'sem-dialogo');
  assert.equal(
    await fecharDialogoConfirmarPendente({id: 77, pidDono: 500}, {
      ...opcoes,
      listarAlerta: async () => [{id: 77, pidDono: 999}],
    }),
    'ja-fechado',
    'id igual em outro pidDono não é o diálogo aberto por esta prova',
  );
  assert.equal(
    await fecharDialogoConfirmarPendente({id: 77, pidDono: 500}, {...opcoes, listarAlerta: async () => []}),
    'ja-fechado',
  );
  assert.deepEqual(pressionados, [], 'nada de AX em diálogo ausente');
});

test('limpeza do diálogo: AX falho ou id teimoso avisa no log e o poll respeita o teto', async () => {
  const avisos = [];
  let dormidas = 0;
  const desfecho = await fecharDialogoConfirmarPendente({id: 77, pidDono: 500}, {
    listarAlerta: async () => [{id: 77, pidDono: 500}],
    pressionarCancelar: async () => { throw new Error('AX "Cancelar" indisponível'); },
    dormir: async () => { dormidas++; },
    avisar: (mensagem) => { avisos.push(mensagem); },
    intervaloMs: 10, limiteMs: 30,
  });
  assert.equal(desfecho, 'persistiu');
  assert.equal(dormidas, 2, '3 listagens (teto 30/intervalo 10) e 2 esperas');
  assert.ok(avisos.some((m) => m.includes('AX "Cancelar" falhou') && m.includes('77') && m.includes('500')),
    'avisa a falha do AX nomeando o diálogo e o pidDono');
  assert.ok(avisos.some((m) => m.includes('continua') && m.includes('77') && m.includes('500')),
    'avisa quando o id não some depois do teto');
});

test('limpeza do diálogo: erro de listagem avisa e não pressiona; corpo só usa AX, nunca mata processo', async () => {
  const avisos = [];
  let pressionou = false;
  const desfecho = await fecharDialogoConfirmarPendente({id: 77, pidDono: 500}, {
    listarAlerta: async () => { throw new Error('swift janelas falhou'); },
    pressionarCancelar: async () => { pressionou = true; },
    dormir: async () => {},
    avisar: (mensagem) => { avisos.push(mensagem); },
  });
  assert.equal(desfecho, 'erro-listagem');
  assert.equal(pressionou, false, 'sem listagem confiável não dispara AX');
  assert.ok(avisos.some((m) => m.includes('swift janelas falhou')), 'avisa o erro da listagem');

  const fonte = fs.readFileSync(new URL('../scripts/provar-tauri-r3par.mjs', import.meta.url), 'utf8');
  const fonteLf = fonte.replaceAll('\r\n', '\n');
  const inicio = fonteLf.indexOf('export async function fecharDialogoConfirmarPendente');
  assert.ok(inicio > 0, 'função de limpeza exportada existe');
  const fim = fonteLf.indexOf('\n}\n', inicio);
  assert.ok(fim > inicio, 'fim do corpo da função encontrado com LF normalizado');
  const corpo = fonteLf.slice(inicio, fim);
  assert.match(corpo, /axPressionar\(pidDono, 'Cancelar'\)/, 'fecha via ax-pressionar.swift <pidDono> "Cancelar"');
  assert.match(corpo, /listarAlerta\(pidDono\)/, 'confere o id em janelas.swift <pidDono> --alerta');
  assert.doesNotMatch(corpo, /process\.kill|SIGKILL|SIGTERM|\bpkill\b|\bkillall\b/, 'limpeza nunca mata processo');
});
