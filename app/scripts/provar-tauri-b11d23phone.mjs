// @ts-check
/* B.11 D23 capturas — captura do PORTE do popover do celular e da
   página do telefone: o par fiel×porte nos dois temas, no MESMO
   tamanho (2382×1526), só janela do app. A sonda `phonepop`
   (shim-boot) clica o botão real `#phone-photo` sob guarda sintética;
   o popover fica aberto com o QR do servidor Rust, este roteiro
   fotografa a janela e abre a URL do QR num navegador headless
   (Helium, `--screenshot` 1191×763 ×2) com o servidor ainda no ar —
   a página que o celular veria. O endereço é forçado pela costura do
   porte (`SUMMA_NATIVO_PHONE_HOST=<en0>`, `phone.rs`) para os dois
   lados servirem na mesma interface; token e porta nascem aleatórios
   a cada start, como no produto. A mesa nasce limpa como a da fiel
   (semente-estado-travado), igual ao par do export-where.
   Isolamento obrigatório (scripts/isolamento-captura.mjs): base
   temporária própria (SUMMA_NATIVO_CASCA_DIR/HOME/TMPDIR temporários,
   cofre sintético) e guarda de matéria sintética antes do spawn e no
   desk.log da sonda. `SUMMA_D23_ISO_BASE` aponta a base para disco com
   folga; sem ela, base no cache do projeto.
   Bundle: SUMMA_D23_BUNDLE_APP (o .app assinado recém-buildado; o
   script copia para a base isolada, nunca muta o bundle).
   Saída: capturas-prova-b11d23phone/tauri-{claro,escuro}-phone-popover.png
   (+ -phone-pagina.png). Uso: node scripts/provar-tauri-b11d23phone.mjs [claro|escuro|ambos] */
import {execFile, spawn} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync} from 'node:fs';
import {networkInterfaces} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {lancarAppIsolado, 
  ambienteIsolado, conferirSementeSintetica, criarBaseIsolada, exigirMateriaSintetica,
} from './isolamento-captura.mjs';
import {presetB11d23phonePorte} from './semente-estado-travado.mjs';

const execFileP = promisify(execFile);
const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SAIDA = path.join(RAIZ, 'capturas-prova-b11d23phone');
const GESTOS = path.join(RAIZ, 'scripts/gestos.swift');
const HELIUM = '/Applications/Helium.app/Contents/MacOS/Helium';
const argTema = process.argv[2] || 'ambos';
/* A resolução de TEMAS e o endereço LAN moram em principal(): importar
   este módulo (teste da extração da URL) não pode sair com exit nem
   depender da rede — o node --test entra com argv próprio. */
const BUNDLE_APP = process.env.SUMMA_D23_BUNDLE_APP
  || path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos/Summa.app');
const NOME_CURSO = 'Estudo (B.1)';
const FAKE = path.join(RAIZ, 'testes-fakes/fake-opencode.mjs');
const inicioSessao = (() => {
  const d = new Date();
  d.setHours(5, 57, 0, 0);
  return d.getTime();
})();

/* Endereço IPv4 LAN real da máquina (o mesmo que a fiel forçou pela
   costura dela): os dois lados servem na mesma interface. */
/** @returns {string} */
function enderecoLan() {
  const ifaces = networkInterfaces();
  for (const preferido of ['en0', 'en1']) {
    for (const e of ifaces[preferido] || []) {
      if ((e.family === 'IPv4' || e.family === 4) && !e.internal) return e.address;
    }
  }
  for (const lista of Object.values(ifaces)) {
    for (const e of lista || []) {
      if ((e.family === 'IPv4' || e.family === 4) && !e.internal && /^192\.168\./.test(e.address)) return e.address;
    }
  }
  throw new Error(`endereço LAN não achado em ${JSON.stringify(Object.keys(ifaces))}; esperado um IPv4 não-interno (en0)`);
}
/* O endereço LAN é resolvido em principal() e passado a fotografarTema
   como `lan` — nada de rede no topo do módulo (ver argTema acima). */

/** @param {number} ms @returns {Promise<void>} */
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
/**
 * Maior janela do pid (op `janela` do gestos.swift da casa: id + retângulo).
 * @param {number} pid
 * @returns {Promise<{id: number, x: number, y: number, w: number, h: number}>}
 */
async function janelaDoPid(pid) {
  const {stdout} = await execFileP('/usr/bin/swift', [GESTOS, String(pid), 'janela'], {timeout: 30000});
  const [id, x, y, w, h] = stdout.trim().split(/\s+/).map(Number);
  return {id, x, y, w, h};
}

const LARGURA_FOTO = 2382;
const ALTURA_FOTO = 1526;

/**
 * Confere o tamanho exato da foto (2382×1526 nos dois lados do par).
 * @param {string} destino @param {string} saidaSips
 */
function conferirDimensoes(destino, saidaSips) {
  const m = /pixelWidth: (\d+)[\s\S]*?pixelHeight: (\d+)/.exec(saidaSips);
  const dims = m ? `${m[1]}×${m[2]}` : saidaSips.trim().split('\n').slice(1).join(' ');
  if (!m || Number(m[1]) !== LARGURA_FOTO || Number(m[2]) !== ALTURA_FOTO) {
    throw new Error(`foto fora do tamanho do par: recebido ${dims} em ${destino}; esperado ${LARGURA_FOTO}×${ALTURA_FOTO}`);
  }
  console.log(`[foto] ${destino} :: ${LARGURA_FOTO}×${ALTURA_FOTO}`);
}

/**
 * Fotografa a janela principal pelo id (screencapture -l, como a
 * fiel): só a janela do app entra na foto — Dock encostado ou diálogo
 * do sistema por cima não vazam (medido nesta fatia: o rect -R pegou o
 * Dock à esquerda e um diálogo de firewall de outra sessão no meio).
 * Ativa o app antes para o popover estar composto. 1191×763pt ×2.
 * @param {number} pid @param {{id: number, x: number, y: number, w: number, h: number}} janela @param {string} destino
 */
async function fotoArea(pid, janela, destino) {
  await execFileP('/usr/bin/swift', [path.join(RAIZ, 'scripts/ativar-app.swift'), String(pid)], {timeout: 30000}).catch(() => null);
  await dormir(800);
  await execFileP('/usr/sbin/screencapture', ['-l', String(janela.id), '-o', '-x', destino], {timeout: 30000});
  const {stdout} = await execFileP('/usr/bin/sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', destino], {timeout: 15000});
  conferirDimensoes(destino, stdout);
}

/**
 * Fotografa a página do telefone num navegador headless (Helium):
 * janela 1191×763 com fator 2 = 2382×1526, o mesmo tamanho do par.
 * @param {string} url @param {string} destino @param {string} perfilDir
 */
async function fotoPagina(url, destino, perfilDir) {
  mkdirSync(perfilDir, {recursive: true});
  /* Sem --virtual-time-budget: com ele, a navegação http://LAN pode
     expirar em tempo virtual e o Helium sai 0 sem escrever (ou com
     arquivo vazio) — medido nesta fatia. Conferimos o tamanho. */
  const {stdout: saidaHelium} = await execFileP(HELIUM, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars',
    '--force-device-scale-factor=2', '--window-size=1191,763',
    `--user-data-dir=${perfilDir}`,
    `--screenshot=${destino}`, url,
  ], {timeout: 90000});
  if (!existsSync(destino) || statSync(destino).size === 0) {
    throw new Error(`Helium não escreveu a foto da página: recebido destino ausente/vazio em ${destino}; saída=${saidaHelium.slice(-400)}`);
  }
  const {stdout} = await execFileP('/usr/bin/sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', destino], {timeout: 15000});
  conferirDimensoes(destino, stdout);
}

/**
 * Derruba o binário do porte pela árvore de processos (o filho sai junto).
 * @param {import('node:child_process').ChildProcessWithoutNullStreams | null} filho
 */
async function derrubarFilho(filho) {
  if (!filho?.pid) return;
  try {
    const {stdout} = await execFileP('/bin/ps', ['-o', 'pid=,ppid=', '-ax'], {timeout: 15000});
    const filhos = new Map();
    for (const linha of stdout.split('\n')) {
      const m = linha.trim().match(/^(\d+)\s+(\d+)$/);
      if (m) filhos.set(Number(m[2]), Number(m[1]));
    }
    const alvos = [filho.pid];
    let achou = true;
    while (achou) {
      achou = false;
      for (const [ppid, pid] of filhos) {
        if (alvos.includes(ppid) && !alvos.includes(pid)) { alvos.push(pid); achou = true; }
      }
    }
    for (const pid of alvos) { try { process.kill(pid, 'SIGKILL'); } catch { /* já morto */ } }
  } catch { /* ps falhou: mata o filho direto abaixo */ }
  try { filho.kill('SIGKILL'); } catch { /* já morto */ }
  await dormir(800);
}

/**
 * Extrai a URL do QR da linha da sonda. No desk.log a linha é JSON com
 * a mensagem escapada e sem espaço antes de `","ts":...` — a regex
 * precisa parar nos caracteres de JSON (`"`, `\`, `,`, `}`), senão o
 * token gruda o resto da linha (medido nesta fatia: `\S+` capturou
 * `.../token","ts":1797118798617}` e a fase página morreu).
 * @param {string} linha @returns {string}
 */
export function extrairUrlSonda(linha) {
  const m = /url=(http:\/\/[^\s"\\,}]+)/.exec(linha);
  return m?.[1] || '';
}

/**
 * Roda uma fase de um tema. Fase popover: host forçado no en0 real
 * pela costura do porte e foto da janela. Fase página: relança com
 * 127.0.0.1 forçado e fotografa a página no navegador — o hairpin
 * LAN→LAN deste Mac é inalcançável (curl/Helium/Firefox medidos), e
 * a página servida é a mesma função de tema+acento nos dois boots.
 * @param {string} bin @param {string} tema @param {'popover'|'pagina'} fase
 * @param {{base: string, runtimeDir: string}} iso
 * @param {{runtime: string}} paths @param {string} lan
 * @returns {Promise<{url: string}>}
 */
async function fotografarTema(bin, tema, fase, iso, paths, lan) {
  const env = ambienteIsolado(iso, {
    SUMMA_NATIVO_CASCA: '1',
    SUMMA_NATIVO_CASCA_DIR: paths.runtime,
    SUMMA_NATIVO_LADO_PROVA: 'phonepop',
    SUMMA_NATIVO_PHONE_HOST: fase === 'pagina' ? '127.0.0.1' : lan,
    SUMMA_NATIVO_TEMA: tema,
    SUMMA_NATIVO_TUTOR_FAKE: '1',
    SUMMA_NATIVO_FAKE_OPENCODE: FAKE,
    PATH: process.env.PATH || '/usr/bin:/bin:/usr/local/bin',
  });
  /* O desk.log é compartilhado entre as fases (mesmo runtime): cada
     fase lê só o que foi escrito depois do spawn — sem isso, a fase
     página casa com a linha velha do popover e pega a URL LAN errada
     (medido nesta fatia). */
  const caminhoDeskLog = path.join(paths.runtime, 'desk.log');
  const inicioDeskLog = existsSync(caminhoDeskLog) ? statSync(caminhoDeskLog).size : 0;
  const lerDeskLogNovo = () => {
    if (!existsSync(caminhoDeskLog)) return '';
    const buf = readFileSync(caminhoDeskLog);
    return buf.length > inicioDeskLog ? buf.subarray(inicioDeskLog).toString('utf8') : '';
  };
  const filho = lancarAppIsolado(iso, bin, [], {env, stdio: ['ignore', 'pipe', 'pipe']});
  let log = '';
  filho.stdout.on('data', (/** @type {Buffer} */ c) => { log += String(c); });
  filho.stderr.on('data', (/** @type {Buffer} */ c) => { log += String(c); });
  const saidaPop = path.join(SAIDA, `tauri-${tema}-phone-popover.png`);
  const saidaPag = path.join(SAIDA, `tauri-${tema}-phone-pagina.png`);
  try {
    const esperarNoLog = async (/** @type {string} */ trecho, /** @type {string} */ rotulo) => {
      const fim = Date.now() + 90000;
      while (Date.now() < fim) {
        const texto = lerDeskLogNovo() + log;
        if (texto.includes(trecho)) return texto;
        if (filho.exitCode !== null) break;
        await dormir(400);
      }
      const tail = lerDeskLogNovo().slice(-1500) || '(sem linhas novas no desk.log)';
      throw new Error(`timeout esperando ${rotulo} (${JSON.stringify(trecho)}); desk.log=${tail}; stdout=${log.slice(-800)}`);
    };
    const textoGuarda = await esperarNoLog('guarda sintetica visivel=', 'guarda de matéria da sonda');
    try {
      exigirMateriaSintetica(textoGuarda, 'guarda sintetica visivel=sim');
    } catch (erroGuarda) {
      const linhasSonda = textoGuarda.split('\n')
        .filter((l) => l.includes('sondaPhonePop') || l.includes('sondaDispatch'))
        .join('\n').slice(-2000);
      throw new Error(`${erroGuarda instanceof Error ? erroGuarda.message : String(erroGuarda)}; linhas da sonda:\n${linhasSonda}`);
    }
    const textoPop = await esperarNoLog('popover qr=', 'popover com QR da sonda');
    const linhaPop = textoPop.split('\n').filter((l) => l.includes('popover qr=')).pop() || '';
    console.log(`[tauri-${tema}] ${linhaPop.trim()}`);
    const url = extrairUrlSonda(linhaPop);
    if (!/^http:\/\//.test(url)) {
      const linhasPhone = textoPop.split('\n')
        .filter((l) => /phoneStart|phoneStop|\[phone\]|sondaPhonePop/.test(l))
        .join('\n').slice(-2000);
      throw new Error(`URL do QR inválida na sonda: recebido ${JSON.stringify(url)} (linha ${JSON.stringify(linhaPop)}); esperado url=http://<endereço>:<porta>/<token>; linhas phone:\n${linhasPhone}`);
    }
    await dormir(1200);
    if (fase === 'popover') {
      const pid = filho.pid;
      if (!pid) throw new Error('processo do porte sem pid para os gestos');
      const janela = await janelaDoPid(pid);
      await fotoArea(pid, janela, saidaPop);
      console.log(`[tauri-${tema}] janela principal: ${JSON.stringify(janela)}`);
    } else {
      if (!url.startsWith('http://127.0.0.1:')) {
        throw new Error(`URL da fase página fora do loopback: recebido ${JSON.stringify(url)}; esperado http://127.0.0.1:<porta>/<token>`);
      }
      await fotoPagina(url, saidaPag, path.join(iso.base, `helium-${tema}`));
    }
    return {url};
  } finally {
    await derrubarFilho(/** @type {import('node:child_process').ChildProcessWithoutNullStreams} */ (filho));
  }
}

async function principal() {
  const binOrigem = path.join(BUNDLE_APP, 'Contents/MacOS/summa-nativo-tauri');
  if (!existsSync(binOrigem)) {
    throw new Error(`bundle do porte ausente: ${binOrigem} esperado; recebido: sem o binário — build via scripts/build-macos-assinado.sh direto antes da captura`);
  }
  if (!existsSync(HELIUM)) {
    throw new Error(`navegador headless ausente: ${HELIUM} esperado; recebido: sem o binário`);
  }
  const TEMAS = argTema === 'ambos' ? ['claro', 'escuro']
    : (argTema === 'claro' || argTema === 'escuro') ? [argTema] : [];
  if (!TEMAS.length) {
    console.error(`tema=${JSON.stringify(argTema)}; esperado claro|escuro|ambos`);
    process.exit(2);
  }
  const enderecoLanReal = enderecoLan();
  const baseInformada = process.env.SUMMA_D23_ISO_BASE || null;
  if (baseInformada) mkdirSync(path.dirname(baseInformada), {recursive: true});
  const iso = criarBaseIsolada('provar-tauri-b11d23phone', baseInformada);
  const paths = presetB11d23phonePorte({...iso, opencodePath: FAKE, inicioSessao});
  console.log(`[semente] mesa limpa: plano só marcado; revisão due=${paths.mesaLimpa.due} (hoje=${paths.mesaLimpa.hoje})`);
  conferirSementeSintetica(paths.runtime, NOME_CURSO);
  const app = path.join(iso.base, 'bundle-meu.app');
  cpSync(BUNDLE_APP, app, {recursive: true});
  const bin = path.join(app, 'Contents/MacOS/summa-nativo-tauri');
  console.log(`[isolamento] base=${iso.base} casca=${paths.runtime} lan=${enderecoLanReal} (temporários, apagados no fim)`);
  mkdirSync(SAIDA, {recursive: true});
  try {
    for (const tema of TEMAS) {
      await fotografarTema(bin, tema, 'popover', iso, paths, enderecoLanReal);
      const {url} = await fotografarTema(bin, tema, 'pagina', iso, paths, enderecoLanReal);
      console.log(`[tauri-${tema}] página aberta de ${url}`);
    }
  } finally {
    rmSync(iso.base, {recursive: true, force: true});
    console.log('[isolamento] bases e cópia do bundle apagadas');
  }
}

/* Só roda como roteiro: importar o módulo (teste de extrairUrlSonda)
   não pode disparar a captura. */
const ehRoteiroPrincipal = !!process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (ehRoteiroPrincipal) {
  principal().catch((erro) => {
    console.error(`ERRO provar-tauri-b11d23phone: ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exit(1);
  });
}
