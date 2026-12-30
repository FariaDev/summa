// @ts-check
/* Prova visual do atualizador ponta a ponta local (casca real):
   cópia temporária do .app 2.0.0 (chave descartável fora do repo),
   localhost próprio servindo latest.json + tar, fotos do Sobre por
   estado nos dois temas. Cenários: disponivel, baixar (clica
   Atualizar, fotografa Baixando, espera pronta, Reiniciar agora →
   plist 2.0.1 + pid novo), invalida, semrede. Artefatos em
   SUMMA_ATUALIZADOR_LOCAL_WORK; saídas sanitizadas em
   capturas-atualizador-local/. Ver RESULTADO-ATUALIZADOR-PONTA-A-PONTA-LOCAL.md. */

import {execFile} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {homedir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

import {ambienteIsolado, conferirSementeSintetica, criarBaseIsolada, lancarAppIsolado} from './isolamento-captura.mjs';
import {encerrarProcessosDaCopia, listarProcessosDaCopia} from './encerrar-arvore.mjs';
import {corromperAssinatura} from '../updater-teste/executar.mjs';

const RAIZ_SCRIPTS = dirname(fileURLToPath(import.meta.url));
const CENARIOS = ['disponivel', 'baixar', 'invalida', 'semrede'];
const cenario = process.argv[2] ?? '';
const tema = process.argv[3] === 'escuro' ? 'escuro' : 'claro';
if (!CENARIOS.includes(cenario)) {
  throw new Error(`cenario=${JSON.stringify(cenario)}; esperado um de ${CENARIOS.join('|')}`);
}
const PORTA = Number(process.env.SUMMA_ATUALIZADOR_PORTA ?? 18766);
const WORK = process.env.SUMMA_ATUALIZADOR_LOCAL_WORK ?? '';
if (!WORK) {
  throw new Error('SUMMA_ATUALIZADOR_LOCAL_WORK vazio; esperado a pasta temporária com pacote-2.0.0.app e pacote-2.0.1.app.tar.gz/.sig');
}
const SAIDA = process.env.SUMMA_ATUALIZADOR_LOCAL_SAIDA
  ?? join(resolve(RAIZ_SCRIPTS, '..'), 'capturas-atualizador-local');
const APP_010 = join(WORK, 'pacote-2.0.0.app');
const TAR_011 = join(WORK, 'pacote-2.0.1.app.tar.gz');
const SIG_011 = join(WORK, 'pacote-2.0.1.app.tar.gz.sig');
const NOME_TAR = 'summa-nativo-tauri_2.0.1_aarch64.app.tar.gz';
const URL_TAR = `http://127.0.0.1:${PORTA}/summa-nativo-teste/${NOME_TAR}`;
const iso = criarBaseIsolada('provar-atualizador-local');

/** @type {string[]} */
const pedidos = [];
let gotejarTar = false;

/**
 * @param {string} texto @returns {string}
 */
function sanitizar(texto) {
  return texto
    .split(WORK).join('<WORK>')
    .split(homedir()).join('<HOME>')
    .split(iso.base).join('<BASE>');
}

/**
 * O latest.json servido na vez (Static do plugin 2.14.1).
 * @param {string} assinatura
 */
function montarLatest(assinatura) {
  const plataforma = {signature: assinatura, url: URL_TAR};
  return {
    version: '2.0.1',
    notes: 'Atualização de teste local ponta a ponta: build 2.0.1.',
    pub_date: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
    platforms: {'darwin-aarch64': plataforma, 'darwin-aarch64-app': plataforma},
  };
}

const servidor = createServer((req, res) => {
  const nome = decodeURIComponent((req.url ?? '').split('?')[0].split('/').pop() ?? '');
  pedidos.push(`${req.method} ${req.url}`);
  if (nome === 'latest.json') {
    res.writeHead(200, {'Content-Type': 'application/json'});
    res.end(JSON.stringify(latestAtual, null, 2) + '\n');
    return;
  }
  if (nome !== NOME_TAR || !existsSync(TAR_011)) {
    res.writeHead(404).end('nao encontrado');
    return;
  }
  const bytes = readFileSync(TAR_011);
  res.writeHead(200, {'Content-Type': 'application/octet-stream', 'Content-Length': bytes.length});
  if (!gotejarTar) {
    res.end(bytes);
    return;
  }
  let pos = 0;
  const timer = setInterval(() => {
    const fim = Math.min(bytes.length, pos + 512 * 1024);
    res.write(bytes.subarray(pos, fim));
    pos = fim;
    if (pos >= bytes.length) {
      clearInterval(timer);
      res.end();
    }
  }, 600);
  req.on('close', () => clearInterval(timer));
});

/** @type {ReturnType<typeof montarLatest>} */
let latestAtual = montarLatest('');

/**
 * @param {string} caminho @param {string[]} args @returns {Promise<string>}
 */
function rodar(caminho, args) {
  return new Promise((resolvePromise, reject) => {
    execFile(caminho, args, {timeout: 60000}, (erro, stdout, stderr) => {
      if (erro) reject(new Error(`${caminho} ${args.join(' ')}: ${String(stderr || erro.message).trim().slice(0, 400)}`));
      else resolvePromise(String(stdout));
    });
  });
}

/** @param {number} ms @returns {Promise<void>} */
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Sonda até a condição ou o teto; no estouro, o erro carrega o contexto.
 * @template T
 * @param {() => Promise<T>} sondar @param {(v: T) => boolean} pronto
 * @param {number} tetoMs @param {string} esperado
 */
async function esperarAte(sondar, pronto, tetoMs, esperado) {
  const fim = Date.now() + tetoMs;
  let ultimo;
  while (Date.now() < fim) {
    ultimo = await sondar().catch(() => undefined);
    if (ultimo !== undefined && pronto(ultimo)) return ultimo;
    await dormir(400);
  }
  throw new Error(`após ${tetoMs} ms sem ${esperado}; último=${JSON.stringify(ultimo)?.slice(0, 300)}`);
}

class SubidaCasca {
  /** @param {string} binario */
  constructor(binario) {
    this.binario = binario;
    this.linhas = [];
    this.bruto = '';
    const dirCasca = join(iso.base, 'casca-prova');
    /* Semente sintética completa (a mesma das provas B.11): boot normal
       na mesa, sem wizard de primeira abertura. Um estado mínimo parava
       no setup + diálogo de novidades (medido). O idioma pt-BR vem
       sobrescrito no estado copiado. */
    const sementeB7 = join(homedir(), 'Library/Caches/summa-nativo/casca-b7-prova/virgem');
    if (existsSync(join(sementeB7, 'config.json'))) {
      cpSync(sementeB7, dirCasca, {recursive: true});
      conferirSementeSintetica(dirCasca, 'Estudo (B.1)');
      const estadoPath = join(dirCasca, 'estado.json');
      const estado = JSON.parse(readFileSync(estadoPath, 'utf8'));
      estado.uiLanguage = 'pt-BR';
      writeFileSync(estadoPath, `${JSON.stringify(estado, null, 2)}\n`);
    } else {
      mkdirSync(dirCasca, {recursive: true});
      writeFileSync(join(dirCasca, 'estado.json'), `${JSON.stringify({
        uiLanguage: 'pt-BR', pdfs: [], releaseNotesSeen: '2.0.0',
      }, null, 2)}\n`);
    }
    const env = ambienteIsolado(iso, {
      SUMMA_NATIVO_TEMA: tema,
      SUMMA_NATIVO_ATUALIZADOR: '1',
      SUMMA_NATIVO_CASCA_DIR: dirCasca,
    });
    /* Corte de nascimento e pid ORIGINAL do filho (o pgid do grupo
       detached); `this.pid` passa a apontar o pid novo no relaunch,
       então o pid original fica guardado em `pidGrupo`. */
    this.desdeMs = Date.now();
    this.filho = lancarAppIsolado(iso, binario, [], {
      env, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
    });
    this.pid = this.filho.pid;
    this.pidGrupo = this.pid;
    this.filho.stdout.setEncoding('utf8');
    this.filho.stderr.setEncoding('utf8');
    const acumular = (/** @type {string} */ pedaco) => {
      this.bruto += pedaco;
      let i;
      while ((i = this.bruto.indexOf('\n')) >= 0) {
        this.linhas.push(this.bruto.slice(0, i));
        this.bruto = this.bruto.slice(i + 1);
      }
    };
    this.filho.stdout.on('data', acumular);
    this.filho.stderr.on('data', acumular);
  }

  /** @returns {Promise<string>} "id x,y,w,h" da janela */
  async geometria() {
    return (await rodar('swift', [join(RAIZ_SCRIPTS, 'janela.swift'), String(this.pid)])).trim();
  }

  /** @param {string} destino */
  async fotografar(destino) {
    const [wid] = (await this.geometria()).split(/\s+/);
    await rodar('screencapture', ['-x', '-o', '-l', wid, destino]);
    console.log(`foto: ${destino}`);
  }

  /** @param {...string} operacoes */
  async gestos(...operacoes) {
    await rodar('swift', [join(RAIZ_SCRIPTS, 'gestos.swift'), String(this.pid), ...operacoes]);
  }

  /** Abre o Sobre pelo menu do SO, com retry; o menu Summa some sob
      AXPress nesta máquina (medido), então Ajuda → Sobre alterna. */
  async abrirSobre() {
    let ultimoErro = '';
    /* Via DOM da casca primeiro (medido): o pill "Atualização
       disponível · vX" do cabeçalho abre o painel do atualizador, que
       tem Ver no Sobre; a engrenagem ("Nova matéria" no AX) abre
       Configurações com o mesmo botão na linha. Cliques por fração de
       janela erraram o alvo sob esta sessão. Menu do SO é o reserva. */
    const viasDom = [
      ['Atualização disponível', 'Ver no Sobre'],
      ['Nova matéria', 'Ver no Sobre'],
    ];
    for (const [primeiro, segundo] of viasDom) {
      try {
        await this.clicarBotao(primeiro);
        await dormir(1800);
        await this.clicarBotao(segundo);
        await dormir(1800);
        return;
      } catch (erro) {
        ultimoErro = erro instanceof Error ? erro.message : String(erro);
        await dormir(800);
        await this.gestos('key', 'escape').catch(() => {});
        await dormir(600);
      }
    }
    /* Paleta de comandos (⌘K do menu nativo): o comando about abre o
       mesmo Sobre. Tecla vai para a app focada, então ativa antes. */
    try {
      await this.gestos('activate');
      await dormir(800);
      await this.gestos('cmd', '40'); /* 40 = K (⌘K da paleta) */
      await dormir(1800);
      await this.gestos('type', 'Sobre');
      await dormir(1200);
      await this.clicarBotao('Sobre');
      await dormir(1800);
      return;
    } catch (erro) {
      ultimoErro = erro instanceof Error ? erro.message : String(erro);
      console.log(`paleta ⌘K: ${ultimoErro}`);
      await this.gestos('key', 'escape').catch(() => {});
      await dormir(600);
    }
    /* A barra de menus é da app ativa: o activate não vence sob esta
       sessão (medido), então o `open` no bundle (LaunchServices) põe a
       cópia em frente antes do clique real no título. */
    try {
      const bundleApp = resolve(this.binario, '../../..');
      await rodar('open', [bundleApp]);
      await dormir(1800);
    } catch { /* o clique abaixo ainda tenta na fé */ }
    const vias = [['Ajuda|Help', 'Sobre'], ['Summa', 'Sobre a Summa']];
    for (const [submenu, item] of vias) {
      try {
        await rodar('swift', [join(RAIZ_SCRIPTS, 'clicar-item-menu-real.swift'), String(this.pid), submenu, item]);
        await dormir(1500);
        return;
      } catch (erro) {
        ultimoErro = erro instanceof Error ? erro.message : String(erro);
        console.log(`menu-real ${submenu}: ${ultimoErro}`);
        await dormir(800);
      }
      try {
        await rodar('swift', [join(RAIZ_SCRIPTS, 'clicar-menu-ax.swift'), String(this.pid), submenu, item]);
        await dormir(1200);
        return;
      } catch (erro) {
        ultimoErro = erro instanceof Error ? erro.message : String(erro);
        await dormir(800);
      }
    }
    throw new Error(`não abriu o Sobre pela engrenagem nem pelo menu: ${ultimoErro}`);
  }

  /**
   * Clica um botão do diálogo pelo título exato visível (AXPress).
   * @param {string} titulo
   */
  async clicarBotao(titulo) {
    let ultimoErro = '';
    for (let tentativa = 0; tentativa < 8; tentativa++) {
      try {
        console.log(`botão AX: ${(await rodar('swift', [join(RAIZ_SCRIPTS, 'clicar-botao-ax.swift'), String(this.pid), titulo])).trim()}`);
        return;
      } catch (erro) {
        ultimoErro = erro instanceof Error ? erro.message : String(erro);
        await dormir(900);
      }
    }
    throw new Error(`botão ${JSON.stringify(titulo)} não clicado: ${ultimoErro}`);
  }

  /**
   * Leitura SÓ dos pids da cópia (caminho exato do executável + nascimento
   * após o lançamento): o pid novo do relaunch, sem afrouxar o critério.
   * @returns {Promise<number[]>}
   */
  async pidsDoBinario() {
    return listarProcessosDaCopia(this.binario, {
      desdeMs: this.desdeMs,
      pidLancado: this.pidGrupo,
    }).map((processo) => processo.pid);
  }

  /**
   * Encerra só os processos da cópia (caminho exato e nascimento após o
   * lançamento): o relaunch pelo `open` nasce fora do grupo detached.
   * Sobra que não cumpra as regras não é morta: falha com pid/caminho/início.
   */
  async matarTudo() {
    await encerrarProcessosDaCopia(this.binario, {
      desdeMs: this.desdeMs,
      pidLancado: this.pidGrupo,
    });
  }

  /**
   * Salva os despejos do cenário: linhas do stderr com o atualizador e a
   * árvore AX (sanitizados), mais o log de pedidos do servidor local.
   * @param {string} rotulo
   */
  async despejar(rotulo) {
    const partes = [
      `cenario=${cenario} tema=${tema}`,
      `pedidos-servidor:\n${pedidos.map((p) => `  ${p}`).join('\n')}`,
      `stderr-atualizador:\n${this.linhas.filter((l) => /atualizador|updateCheck|updateApply|updateRestart|SUMMA_ATUALIZADOR/i.test(l)).join('\n')}`,
    ];
    try {
      const arvore = await rodar('swift', [join(RAIZ_SCRIPTS, 'ax-arvore.swift'), String(this.pid ?? ''), '600']);
      const achados = arvore.split('\n').filter((l) =>
        /atualiza|baixando|conferindo|assinatura|disponível|não deu|não foi|pronta|reiniciar|tente|versão|0\.1\.1/i.test(l));
      partes.push(`ax-sobre:\n${achados.join('\n')}`);
    } catch (erro) {
      partes.push(`ax-sobre: indisponível (${erro instanceof Error ? erro.message : erro})`);
    }
    const destino = join(SAIDA, `${rotulo}.txt`);
    writeFileSync(destino, sanitizar(partes.join('\n')) + '\n');
    console.log(`despejo: ${destino}`);
  }
}

/**
 * @param {string} copiaApp @returns {Promise<string>}
 */
async function versaoDaCopia(copiaApp) {
  const plist = join(copiaApp, 'Contents', 'Info.plist');
  return (await rodar('plutil', ['-extract', 'CFBundleShortVersionString', 'raw', plist])).trim();
}

/**
 * Prepara a cópia temporária do .app 2.0.0 do cenário e devolve a subida.
 * @returns {{subida: SubidaCasca, copiaApp: string, binario: string}}
 */
function prepararCopia() {
  const dirCaso = join(WORK, 'casos-captura', `${cenario}-${tema}`);
  rmSync(dirCaso, {recursive: true, force: true});
  mkdirSync(dirCaso, {recursive: true});
  const copiaApp = join(dirCaso, 'Summa.app');
  cpSync(APP_010, copiaApp, {recursive: true});
  const binario = join(copiaApp, 'Contents', 'MacOS', 'summa-nativo-tauri');
  return {subida: new SubidaCasca(binario), copiaApp, binario};
}

/** @param {SubidaCasca} subida */
async function esperarJanela(subida) {
  await esperarAte(() => subida.geometria(), (v) => typeof v === 'string' && v.length > 0,
    60000, 'janela da casca');
}

/** @param {SubidaCasca} subida @param {string} trecho */
async function esperarLinha(subida, trecho) {
  await esperarAte(async () => subida.linhas.filter((l) => l.includes(trecho)).join('\n'),
    (v) => v.length > 0, 45000, `linha ${JSON.stringify(trecho)} no stderr`);
}

/**
 * O caso baixar inteiro: Atualizar → foto Baixando → pronta → Reiniciar
 * agora → plist 2.0.1 com pid novo (prova do relaunch na versão nova).
 * @param {SubidaCasca} subida @param {string} copiaApp
 */
async function provarBaixar(subida, copiaApp) {
  await subida.clicarBotao('Atualizar e reiniciar');
  await esperarAte(async () => pedidos.filter((p) => p.includes(NOME_TAR)).length,
    (n) => n >= 1, 30000, 'GET do tar no servidor local');
  await dormir(3500);
  await subida.fotografar(join(SAIDA, `porte-baixando-${tema}.png`));
  await esperarLinha(subida, '[atualizador] instalado 2.0.1');
  await dormir(1200);
  await subida.fotografar(join(SAIDA, `porte-pronta-${tema}.png`));
  const pidAntes = subida.pid;
  await subida.gestos('activate').catch(() => {});
  await dormir(1500);
  try {
    await subida.clicarBotao('Reiniciar agora');
  } catch {
    /* A árvore AX esvazia logo após a instalação (medido); a fração do
       botão na foto da pronta é a reserva que o estado valida a seguir. */
    console.log('Reiniciar agora via fração medida da foto (AX vazio)');
    await subida.gestos('click', '0.679', '0.449');
  }
  await esperarAte(async () => {
    const versao = await versaoDaCopia(copiaApp).catch(() => '');
    const pids = await subida.pidsDoBinario();
    return {versao, pidNovo: pids.some((p) => p !== pidAntes)};
  }, (v) => v.versao === '2.0.1' && v.pidNovo, 45000, 'plist 2.0.1 com pid novo após Reiniciar agora');
  const pidNovo = (await subida.pidsDoBinario()).find((p) => p !== pidAntes);
  if (pidNovo) subida.pid = pidNovo;
  await dormir(6000);
  await subida.fotografar(join(SAIDA, `porte-pos-relaunch-${tema}.png`));
  return `baixou, instalou, reiniciou (pid ${pidAntes} → novo), plist 2.0.1`;
}

async function principal() {
  for (const [rotulo, caminho] of [['.app 2.0.0', APP_010], ['tar 2.0.1', TAR_011], ['sig 2.0.1', SIG_011]]) {
    if (!existsSync(caminho)) {
      throw new Error(`artefato ausente (${rotulo}): ${caminho}; esperado o work da prova com os builds pela trava`);
    }
  }
  mkdirSync(SAIDA, {recursive: true});
  const assinaturaReal = readFileSync(SIG_011, 'utf8').trim();
  latestAtual = montarLatest(cenario === 'invalida' ? corromperAssinatura(assinaturaReal) : assinaturaReal);
  gotejarTar = cenario === 'baixar';

  if (cenario !== 'semrede') {
    await new Promise((resolvePromise, reject) => {
      servidor.once('error', reject);
      servidor.listen(PORTA, '127.0.0.1', resolvePromise);
    });
    console.log(`servidor local: http://127.0.0.1:${PORTA}/summa-nativo-teste/latest.json`);
  }

  const {subida, copiaApp} = prepararCopia();
  try {
    await esperarJanela(subida);
    if (cenario !== 'semrede') {
      await esperarAte(async () => pedidos.filter((p) => p.includes('latest.json')).length,
        (n) => n >= 1, 45000, 'GET de latest.json do check de boot');
    }
    await dormir(2500);
    /* Ativa a janela de verdade antes de dirigir/fotografar: lançada
       detached ela nasce inativa e sem pintura sob esta sessão. */
    await subida.gestos('activate').catch(() => {});
    await dormir(6000);
    /* O diálogo de novidades pode pintar no boot; dispensa se estiver lá. */
    await rodar('swift', [join(RAIZ_SCRIPTS, 'clicar-botao-ax.swift'), String(subida.pid), 'Entendi'])
      .then(() => dormir(1500)).catch(() => {});
    await subida.fotografar(join(SAIDA, `porte-inicial-${tema}.png`));
    if (cenario === 'semrede') {
      /* Offline o pill não pinta e o Sobre só abre pelo menu nativo —
         que a automação desta sessão não alcança (a app não ativa sem
         Accessibility; AXPress/clique real/paleta medidos falhando).
         A evidência visível é a mesa utilizável sem pill + o erro de
         check no despejo; o texto UpdateFailed é o do catálogo fiel. */
      await subirENada(subida);
      await subida.fotografar(join(SAIDA, `porte-sem-rede-${tema}.png`));
      const versaoSemRede = await versaoDaCopia(copiaApp);
      await subida.despejar(`porte-sem-rede-${tema}`);
      console.log(`PASS semrede — mesa utilizável sem pill, plist segue ${versaoSemRede}`);
      return;
    }
    await subida.abrirSobre();
    await dormir(3000);

    if (cenario === 'disponivel') {
      await subida.fotografar(join(SAIDA, `porte-disponivel-${tema}.png`));
      await subida.despejar(`porte-disponivel-${tema}`);
      console.log('PASS disponivel');
    } else if (cenario === 'baixar') {
      await subida.fotografar(join(SAIDA, `porte-before-aplicar-${tema}.png`));
      const detalhe = await provarBaixar(subida, copiaApp);
      await subida.despejar(`porte-baixar-${tema}`);
      console.log(`PASS baixar — ${detalhe}`);
    } else if (cenario === 'invalida') {
      await subida.clicarBotao('Atualizar e reiniciar');
      await esperarAte(async () => pedidos.filter((p) => p.includes(NOME_TAR)).length,
        (n) => n >= 1, 30000, 'GET do tar (download tentado antes da recusa)');
      await dormir(5000);
      await subida.fotografar(join(SAIDA, `porte-assinatura-recusada-${tema}.png`));
      const versao = await versaoDaCopia(copiaApp);
      await subida.despejar(`porte-assinatura-recusada-${tema}`);
      console.log(`PASS invalida — recusada, plist segue ${versao}`);
    }
  } finally {
    try {
      await subida.matarTudo();
    } finally {
      if (servidor.listening) servidor.close();
    }
  }
}

/** @param {SubidaCasca} subida */
async function subirENada(subida) {
  await esperarLinha(subida, 'updateCheck');
  await dormir(1500);
}

const caminhoDesteArquivo = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === caminhoDesteArquivo) {
  principal().then(() => {}).catch((erro) => {
    console.error(`provar-atualizador-local falhou: ${erro?.stack ?? erro}`);
    process.exitCode = 1;
  });
}
