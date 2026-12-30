// @ts-check
/* Fatia acessibilidade-mac: foco inicial do compositor do chat lateral
   solto no bundle desta fatia. Duas soltações por tema, com reacoplamento
   entre elas, sem nenhum Tab antes de consultar AXFocusedUIElement.
   Uso: node scripts/provar-foco-lateral-mac.mjs <claro|escuro> <bundle.app> [saida.json] */
import {cpSync, existsSync, mkdirSync, rmSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {
  ambienteIsolado, conferirSementeSintetica, criarBaseIsolada, lancarAppIsolado,
} from './isolamento-captura.mjs';
import * as med from './medir-acessibilidade-mac.mjs';

const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const bundle = path.resolve(process.argv[3] || path.join(process.env.HOME || '',
  'Library/Caches/summa-nativo/target-tauri/release/bundle/macos/Summa.app'));
const saida = path.resolve(process.argv[4] || path.join(med.CAPTURAS, `foco-lateral-${tema}.json`));
if (!existsSync(bundle)) throw new Error(`bundle ausente: ${bundle}; esperado Summa.app`);
mkdirSync(path.dirname(saida), {recursive: true});
const esperar = med.esperar;

/** @param {any} no @returns {boolean} */
function visivel(no) {
  if (!no?.moldura) return false;
  const [, , largura, altura] = String(no.moldura).split(',').map(Number);
  return largura > 0 && altura > 0;
}

/** @param {any} no @param {RegExp} padrao @returns {boolean} */
function casa(no, padrao) {
  return padrao.test(`${no?.titulo || ''} ${no?.descricao || ''} ${no?.ajuda || ''}`);
}

/** @param {any[]} nos @param {string} domId @param {RegExp|null} titulo @returns {any|null} */
function achar(nos, domId, titulo = null) {
  const porId = nos.find((no) => no.domId === domId && visivel(no));
  if (porId) return porId;
  if (!titulo) return null;
  return nos.find((no) => /^AX(Button|PopUpButton|CheckBox|MenuItem)$/.test(no.papel || '')
    && casa(no, titulo) && visivel(no)) ?? null;
}

/** @param {number} pid @param {string} domId @param {RegExp|null} titulo @param {boolean} passivo @param {number} limiteMs=10000 @returns {Promise<any|null>} */
async function esperarNo(pid, domId, titulo, passivo, limiteMs = 10000) {
  const fim = Date.now() + limiteMs;
  while (Date.now() < fim) {
    const arvore = await med.axArvore(pid, 900, passivo);
    const achado = achar(arvore.nos, domId, titulo);
    if (achado) return achado;
    await esperar(300);
  }
  return null;
}

/** @param {number} pid @param {any} no @param {number} esperaMs @returns {Promise<void>} */
async function clicarNo(pid, no, esperaMs = 450) {
  const [x, y, largura, altura] = String(no.moldura).split(',').map(Number);
  await med.clicarAbs(pid, x + largura / 2, y + altura / 2, esperaMs);
}

/** @param {number} pid @returns {Promise<string[]>} */
async function titulosDasJanelas(pid) {
  const linhas = await med.axLinhas(pid, 'listar-janelas');
  return linhas.filter((item) => item.tipo === 'janela').map((item) => String(item.titulo || ''));
}

/** @param {any} foco @returns {string} */
function resumoFoco(foco) {
  if (!foco) return '(sem foco AX)';
  const erro = foco.erro ? ` erro=${foco.erro}` : '';
  return `${foco.papel} titulo=${foco.titulo} domId=${foco.domId} focado=${foco.focado} frente=${foco.frente ?? ''}${erro} valor=${foco.valor}`;
}

let filho = /** @type {any} */ (null);
const log = [];
const iso = criarBaseIsolada(`foco-lateral-${tema}`);
const semente = med.semearRuntime(iso, tema);
conferirSementeSintetica(semente.runtime, semente.marcador);
const saidaDados = {tema, data: new Date().toISOString(), bundle, solturas: [], reacoplamentos: []};
let totalTexto = 0;
try {
  await med.prepararBinarios();
  const app = path.join(iso.base, 'SummaFoco.app');
  cpSync(bundle, app, {recursive: true});
  filho = lancarAppIsolado(iso, path.join(app, 'Contents/MacOS/summa-nativo-tauri'), [], {
    env: ambienteIsolado(iso, {
      SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_CASCA_DIR: semente.runtime, SUMMA_NATIVO_TEMA: tema,
      SUMMA_NATIVO_TUTOR_FAKE: '1', SUMMA_NATIVO_FAKE_OPENCODE: semente.fake,
      SUMMA_NATIVO_LADO_PROVA: 'acessmac',
      FAKE_OPENCODE_LOG: path.join(iso.base, 'fake.log'),
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  filho.stdout.on('data', (/** @type {Buffer} */ d) => log.push(String(d)));
  filho.stderr.on('data', (/** @type {Buffer} */ d) => log.push(String(d)));
  const pid = filho.pid;
  const deskLog = med.caminhoDeskLog(semente.runtime);
  const fimPronto = Date.now() + 90000;
  let pronto = false;
  while (Date.now() < fimPronto && !pronto) {
    pronto = med.extrairSondaMac(med.lerMensagensLog(deskLog)).some((linha) => /pronto=1/.test(linha));
    if (!pronto) await esperar(400);
  }
  if (!pronto) throw new Error(`porte não ficou pronto (sonda acessmac); log: ${log.join('').slice(-600)}`);
  await esperar(800);
  const toggle = await esperarNo(pid, 'sidechat-toggle', /Chat lateral|Side chat/, true, 20000);
  if (!toggle) throw new Error(`chat lateral não apareceu na árvore AX; log: ${log.join('').slice(-800)}`);
  await med.ativarApp(pid);
  await esperar(300);
  const arvoreMain = await med.axArvore(pid, 900, true);
  const toggle2 = achar(arvoreMain.nos, 'sidechat-toggle', /Chat lateral|Side chat/);
  if (!toggle2) throw new Error('toggle do chat lateral sumiu da árvore AX');
  await clicarNo(pid, toggle2, 500);
  let more = await esperarNo(pid, 'sidechat-more', /Mais opções do chat lateral/, true, 15000);
  if (!more) throw new Error('painel do chat lateral não abriu (Mais opções ausente)');
  for (let ciclo = 1; ciclo <= 2; ciclo += 1) {
    const arvoreCiclo = await med.axArvore(pid, 900, true);
    more = achar(arvoreCiclo.nos, 'sidechat-more', /Mais opções do chat lateral/);
    if (!more) throw new Error(`soltura ${ciclo}: #sidechat-more ausente`);
    await clicarNo(pid, more, 500);
    const itemSoltar = await esperarNo(pid, 'sidechat-detach', /Soltar em outra janela|Open in new window/, true, 5000);
    if (!itemSoltar) throw new Error(`soltura ${ciclo}: item Soltar em outra janela ausente no menu`);
    await clicarNo(pid, itemSoltar, 120);
    /* Espera a janela nova aparecer pelo título nativo (sem ativar o app de novo). */
    const fimJanela = Date.now() + 12000;
    let titulos = await titulosDasJanelas(pid);
    while (Date.now() < fimJanela && !titulos.includes('Chat lateral')) {
      await esperar(120);
      titulos = await titulosDasJanelas(pid);
    }
    if (!titulos.includes('Chat lateral')) throw new Error(`soltura ${ciclo}: janela "Chat lateral" não abriu; janelas=${titulos.join('|')}; log=${log.join('').slice(-600)}`);
    const amostras = [];
    const atrasos = [250, 900, 1800];
    let decorrido = 0;
    for (const atraso of atrasos) {
      await esperar(atraso - decorrido);
      decorrido = atraso;
      const foco = await med.axFoco(pid, true);
      amostras.push({ms: atraso, papel: foco?.papel ?? '', domId: foco?.domId ?? '', titulo: foco?.titulo ?? '',
        focado: foco?.focado ?? '', frente: foco?.frente ?? '', erro: foco?.erro ?? '', valor: foco?.valor ?? ''});
    }
    const estavel = amostras.find((a) => a.ms === 1800) ?? amostras.at(-1);
    const focouCompositor = estavel?.papel === 'AXTextArea' && estavel?.domId === 'sidechat-prompt' && estavel?.focado === '1';
    if (focouCompositor) totalTexto += 1;
    saidaDados.solturas.push({
      ciclo, tema, titulosJanelas: titulos, amostras, focoEstavel: resumoFoco(estavel),
      compositorFocado: focouCompositor,
    });
    console.log(`soltura ${tema}/${ciclo}: ${focouCompositor ? 'FOCO compositor' : 'SEM foco'} — ${resumoFoco(estavel)}`);
    /* Trazer de volta à Mesa pelo botão da janela solta (sem ativar a principal). */
    const voltar = await esperarNo(pid, 'sidechat-return', /Trazer de volta à Mesa|Bring back/, true, 6000);
    if (!voltar) throw new Error(`soltura ${ciclo}: botão Trazer de volta à Mesa ausente`);
    await clicarNo(pid, voltar, 200);
    const fimVolta = Date.now() + 8000;
    let titulosVolta = await titulosDasJanelas(pid);
    while (Date.now() < fimVolta && titulosVolta.includes('Chat lateral')) {
      await esperar(150);
      titulosVolta = await titulosDasJanelas(pid);
    }
    await esperar(700);
    const focoVolta = await med.axFoco(pid, true);
    saidaDados.reacoplamentos.push({
      ciclo, tema, titulosJanelas: titulosVolta, foco: resumoFoco(focoVolta),
      compositorFocado: focoVolta?.papel === 'AXTextArea' && focoVolta?.domId === 'sidechat-prompt' && focoVolta?.focado === '1',
    });
    console.log(`reacoplado ${tema}/${ciclo}: ${resumoFoco(focoVolta)}`);
    await esperar(800);
  }
  saidaDados.totalSolturas = saidaDados.solturas.length;
  saidaDados.totalCompositorFocado = totalTexto;
  console.log(`RESULTADO foco lateral ${tema}: ${totalTexto}/${saidaDados.solturas.length} solturas com AXTextArea sidechat-prompt focado`);
  writeFileSync(saida, `${JSON.stringify(saidaDados, null, 2)}\n`);
  if (totalTexto !== saidaDados.solturas.length) process.exitCode = 1;
} catch (erro) {
  saidaDados.erro = erro instanceof Error ? erro.message : String(erro);
  writeFileSync(saida, `${JSON.stringify(saidaDados, null, 2)}\n`);
  console.error(`FALHOU foco lateral ${tema}: ${saidaDados.erro}`);
  console.error(log.join('').slice(-1500));
  process.exitCode = 1;
} finally {
  if (filho) {
    try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
    await esperar(900);
    if (filho.exitCode === null && filho.signalCode === null) {
      try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
      await esperar(300);
    }
  }
  try { rmSync(iso.base, {recursive: true, force: true}); } catch { /* base já limpa */ }
}
