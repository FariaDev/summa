// @ts-check
/* Harness de janela do app Tauri empacotado (Etapa A.2): sobe o .app por
   processo, dirige por env (REGRAS.md + SUMMA_NATIVO_DEBUG=1), lê eventos
   do stdout e retratos do stderr e prova a pintura por pixel. Sem driver
   no macOS (TENTATIVA-DRIVER.md). `npm run test:janela`; sai 0 só se todos passarem. */

import {spawn, execFile} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from '../scripts/isolamento-captura.mjs';
import {INSTANTE_CONGELADO_MS} from '../scripts/semente-estado-travado.mjs';
import {compararLojasBoot, semearLojasBoot} from './lojas-boot.mjs';

const DIR_TESTES = dirname(fileURLToPath(import.meta.url));
const DIR_TAURI = resolve(DIR_TESTES, '..');
const SAIDA = process.env.SUMMA_TESTE_SAIDA ?? join(DIR_TESTES, 'saida');
const iso = criarBaseIsolada('testes-janela');
const BIN = process.env.SUMMA_TESTE_BIN ??
  join(homedir(), 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos/Summa.app/Contents/MacOS/summa-nativo-tauri');
const PDF = process.env.SUMMA_TESTE_PDF ?? '/tmp/summa-nativo-1000.pdf';
const JANELA_SWIFT = join(DIR_TAURI, 'scripts', 'janela.swift');
const ATIVAR_SWIFT = join(DIR_TAURI, 'scripts', 'ativar-app.swift');
const PIXEL_SWIFT = join(DIR_TESTES, 'pixel.swift');
const GESTOS_SWIFT = join(DIR_TAURI, 'scripts', 'gestos.swift');

/* Regiões (frações da imagem) para o pixel.swift: a barra logo abaixo da
   titlebar vale para o tema (254 claro × 32 escuro); as demais são as fatias. */
const REGIOES = {
  barra: 'barra:0.30,0.045,0.40,0.055',
  pagina: 'pagina:0.05,0.18,0.50,0.65',
  chat: 'chat:0.70,0.16,0.27,0.65',
  geogebra: 'geogebra:0.69,0.14,0.28,0.70',
  /* B.11 fatia 19: centro da mesa da casca; calibrada na rodada verde. */
  livre: 'livre:0.35,0.20,0.30,0.55',
};

/* Frações da janela (medidas em 1200x700/1191x763) para os gestos reais dos
   seis fluxos do verify:flow. */
const FRACOES_CASCA = {
  setupNext: [0.877, 0.924],
  setupPick: [0.667, 0.435],
  settingsAvisos: [0.10, 0.425],
  composer: [0.84, 0.78],
};

/** Envia uma mensagem pelo gesto real no campo do tutor. @param {SessaoApp} s @param {string} texto */
async function enviarPrompt(s, texto) {
  await s.gesto('activate', 'click', String(FRACOES_CASCA.composer[0]), String(FRACOES_CASCA.composer[1]), 'wait', '500',
    'typekey', texto, 'wait', '300', 'key', 'return');
}

/** Semeia o runtime isolado de um caso casca (config.json + estado.json do tema).
    Bounds forçados em 1191×763 lógicos (2382×1526 retina) — padrão dos dois
    lados — porque 1600×1020 nascia cortado pela área útil (1600×803).
    @param {string} dir @param {string} temaEnv */
function semearCascaJanela(dir, temaEnv) {
  rmSync(dir, {recursive: true, force: true});
  mkdirSync(join(dir, 'curso-b1', 'material'), {recursive: true});
  mkdirSync(join(dir, 'estudo'), {recursive: true});
  writeFileSync(join(dir, 'config.json'), `${JSON.stringify({
    vaultPath: '', runtimePath: dir, piPath: '', claudePath: '', xournalPath: '',
    opencodePath: '', courses: [{id: 'curso-b1', name: 'Cálculo ILucas', path: join(dir, 'curso-b1'), color: '#graphite'}],
    hiddenCourses: [],
  })}\n`);
  writeFileSync(join(dir, 'estado.json'), `${JSON.stringify({
    theme: temaEnv === 'escuro' ? 'dark' : 'light',
    /* Locale travado (paridade com provar-tauri-b6.mjs): sem uiLanguage, o
       resolvido vem do sistema (AppleLanguages en-BR + LANG C.UTF-8 aqui)
       e a casca nasce em inglês via ?lang=en; o salvo manda na resolução. */
    uiLanguage: 'pt-BR',
    chatWidth: 390, pdfSplit: 0.5, releaseNotesSeen: '1.5.3',
    bounds: {x: 69, y: 49, width: 1191, height: 763},
  })}\n`);
  conferirSementeSintetica(dir, 'Cálculo ILucas');
}

/** Semeia um runtime de tutor na casca com a seleção salva no `modelDefault`
    do estado (o `desk.json` da fiel): é dele que a conversa nova tira o
    modelo (`openCodeDefault`, `tutor-engine-host.cjs:136-139`).
    @param {string} dir @param {string} [selecao] @param {string} [temaEnv] */
function semearCascaTutor(dir, selecao = '', temaEnv = 'claro') {
  semearCascaJanela(dir, temaEnv);
  if (selecao) {
    const arquivoEstado = join(dir, 'estado.json');
    const estado = JSON.parse(readFileSync(arquivoEstado, 'utf8'));
    const corte = selecao.indexOf('/');
    estado.modelDefault = {provider: selecao.slice(0, corte), id: selecao.slice(corte + 1)};
    writeFileSync(arquivoEstado, `${JSON.stringify(estado)}\n`);
  }
}

/** O descritor da única conversa nativa do runtime, onde mora o modelo dela.
    @param {string} dir @returns {Record<string, any>} */
function lerDescritorUnico(dir) {
  const pasta = join(dir, 'conversations');
  const nomes = readdirSync(pasta).filter((nome) => /^opencode-[0-9a-f-]{36}\.json$/.test(nome));
  afirmar(nomes.length === 1, nomes, 'um descritor opencode-<uuid>.json');
  return JSON.parse(readFileSync(join(pasta, nomes[0]), 'utf8'));
}

/** Primeira abertura: estado sem config.json, cofre do Obsidian no HOME
    isolado e pasta de PDFs sintética escolhida pela costura do diálogo.
    @param {string} dir */
function prepararPrimeiraAberturaCasca(dir) {
  rmSync(dir, {recursive: true, force: true});
  mkdirSync(dir, {recursive: true});
  writeFileSync(join(dir, 'estado.json'), `${JSON.stringify({
    theme: 'light', uiLanguage: 'pt-BR',
    bounds: {x: 40, y: 50, width: 1200, height: 700},
  })}\n`);
  const obsidian = join(iso.homeIso, 'Documents', 'Obsidian Vault');
  mkdirSync(join(obsidian, 'Courses', 'Cálculo'), {recursive: true});
  writeFileSync(join(obsidian, 'Courses', 'Cálculo', '_state.md'), '---\ncourse: Cálculo\n---\n');
  const pdfs = join(dir, 'pdfs');
  mkdirSync(pdfs, {recursive: true});
  writeFileSync(join(pdfs, 'Lista 1.pdf'), '%PDF-1.4\n%%EOF\n');
}

class FalhaCaso extends Error {}

/**
 * Afirma com mensagem legível: o que veio e o que se esperava.
 * @param {boolean} condicao
 * @param {unknown} recebido
 * @param {unknown} esperado
 */
function afirmar(condicao, recebido, esperado) {
  if (!condicao) {
    throw new FalhaCaso(`recebido ${JSON.stringify(recebido)}; esperado ${JSON.stringify(esperado)}`);
  }
}

/** @returns {Promise<void>} */
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/* B.11 janela-isolamento (merge GGB-04, 8/10 só em sequência): sondar até
   ESRCH no pid e no grupo antes do próximo lançamento; erro legível no prazo. */
/** @param {number|undefined} pid @param {number} prazoMs @param {string} rotulo @returns {Promise<void>} */
async function aguardarProcessoMorto(pid, prazoMs, rotulo) {
  if (pid === undefined) return;
  /** @param {number} alvo @returns {boolean} */
  const existe = (alvo) => { try { process.kill(alvo, 0); return true; } catch (erro) { return (/** @type {{code?: string}} */ (erro))?.code === 'EPERM'; } };
  const fim = Date.now() + prazoMs;
  for (;;) {
    if (!existe(pid) && !existe(-pid)) return;
    if (Date.now() >= fim) throw new FalhaCaso(`recebido pid/grupo ${pid} vivo após ${(prazoMs / 1000).toFixed(0)} s (${rotulo}); esperado ESRCH (kill(pid,0) falhando) antes do próximo lançamento`);
    await dormir(200);
  }
}

/**
 * @param {string} cmd @param {string[]} args @param {number} timeoutMs
 * @returns {Promise<{stdout: string, stderr: string}>}
 */
function rodarComando(cmd, args, timeoutMs) {
  return new Promise((resolvePromise, reject) => {
    const filho = execFile(cmd, args, {timeout: timeoutMs}, (erro, stdout, stderr) => {
      if (erro) reject(new Error(`${cmd} ${args.join(' ')}: ${erro.message}; stdout=${JSON.stringify(stdout.slice(0, 300))}`));
      else resolvePromise({stdout, stderr});
    });
    filho.on('error', reject);
  });
}

/**
 * Uma subida do app empacotado: processo destacado (grupo próprio para o
 * kill), stdout de eventos do contrato, stderr com o espelho de estado.
 */
class SessaoApp {
  /** @param {Record<string, string>} envExtra @param {string[]} [args] @param {(dir: string) => void} [preparar] */
  constructor(envExtra, args = ['--pdf', PDF], preparar) {
    this.inicioMs = Date.now();
    this.eventos = [];
    /* B.11 fatia 19: linhas SUMMA_CASCA do stderr — sem espelho na fatia,
       o boot da casca se prova por esta linha + pixel. */
    this.casacaLinhas = [];
    /** @type {{estado?: string, pagina?: string, contador?: string, tema?: string, chatFormulas?: number, chatTrechoFinal?: boolean, ggbPronto?: boolean|null}|null} */
    this.retrato = null;
    this.nRetratos = 0;
    /** @type {Record<string, any>} */
    this.espelhoUi = {};
    /** @type {Record<string, any>} */
    this.espelhoTurno = {};
    /** @type {Record<string, any>} */
    this.espelhoMensagens = {};
    this.bufferStdout = '';
    this.bufferStderr = '';
    this.morto = false;
    this.cascaDir = '';
    this.lojasBootAntes = null;

    if (envExtra.SUMMA_NATIVO_CASCA_DIR) {
      /* boot-sem-regravar: a pasta isolada nasce do estado travado
         (montarEstadoTravado, semente só no módulo compartilhado) e os
         bytes das lojas ficam guardados para o caso conferir depois;
         caso com `preparar` próprio usa o dele; nos demais, a semente
         própria da janela. */
      this.cascaDir = envExtra.SUMMA_NATIVO_CASCA_DIR;
      if (typeof preparar === 'function') {
        preparar(envExtra.SUMMA_NATIVO_CASCA_DIR);
      } else if (envExtra.SUMMA_NATIVO_SEMENTE_BOOT === 'plano-congelado') {
        this.lojasBootAntes = semearLojasBoot(envExtra.SUMMA_NATIVO_CASCA_DIR);
      } else {
        semearCascaJanela(envExtra.SUMMA_NATIVO_CASCA_DIR, envExtra.SUMMA_NATIVO_TEMA ?? '');
      }
    }
    /* R16: casca real é o default; fatia pede opt-out `=0` e pasta tmp.
       União com a guarda: ambienteIsolado por baixo. O marcador da
       semeadura não chega ao app (só decide qual semente sobe aqui). */
    const env = ambienteIsolado(iso, {
      SUMMA_NATIVO_MEDIR: '1',
      SUMMA_NATIVO_DEBUG: '1',
      SUMMA_NATIVO_CASCA: '0',
      SUMMA_NATIVO_CASCA_DIR: join(SAIDA, 'fatia-run'),
      /* Locale travado nos três canais que o produto honra (precedente
         provar-tauri-b6/b7 e varredura G2): o argv vira a 1ª língua
         preferida do SO no Rust, o LANG move o navigator do WKWebView;
         o parser do app ignora o -AppleLanguages e segue achando o --pdf. */
      LANG: 'pt_BR.UTF-8',
      LC_ALL: 'pt_BR.UTF-8',
      ...envExtra,
      SUMMA_NATIVO_SEMENTE_BOOT: undefined,
    });
    this.filho = lancarAppIsolado(iso, BIN, ['-AppleLanguages', '(pt-BR)', ...args], {env, detached: true, stdio: ['ignore', 'pipe', 'pipe']});
    this.pid = this.filho.pid;
    this.filho.stdout.setEncoding('utf8');
    this.filho.stderr.setEncoding('utf8');
    this.filho.stdout.on('data', (chunk) => {
      this.bufferStdout += chunk;
      let i;
      while ((i = this.bufferStdout.indexOf('\n')) >= 0) {
        const linha = this.bufferStdout.slice(0, i).trim();
        this.bufferStdout = this.bufferStdout.slice(i + 1);
        if (!linha) continue;
        try {
          const ev = JSON.parse(linha);
          if (ev && typeof ev.evento === 'string') this.eventos.push(ev);
        } catch { /* linha que não é do contrato: ignora */ }
      }
    });
    this.filho.stderr.on('data', (chunk) => {
      this.bufferStderr += chunk;
      let i;
      while ((i = this.bufferStderr.indexOf('\n')) >= 0) {
        const linha = this.bufferStderr.slice(0, i);
        this.bufferStderr = this.bufferStderr.slice(i + 1);
        if (linha.includes('SUMMA_CASCA ')) this.casacaLinhas.push(linha.trim());
        const espelho = /SUMMA_CASCA REAL desk\.espelho(Ui|Turno|Mensagens) (\{.*\})/.exec(linha);
        if (espelho) {
          try {
            const destino = espelho[1] === 'Ui' ? this.espelhoUi : espelho[1] === 'Turno' ? this.espelhoTurno : this.espelhoMensagens;
            Object.assign(destino, JSON.parse(espelho[2]));
          } catch { /* espelho truncado no meio: o próximo publicar vem */ }
        }
        const marca = 'SUMMA_TESTE_ESTADO ';
        const pos = linha.indexOf(marca);
        if (pos < 0) continue;
        try {
          this.retrato = JSON.parse(linha.slice(pos + marca.length));
          this.nRetratos += 1;
        } catch { /* retrato truncado no meio: o próximo publicar vem */ }
      }
    });
    this.filho.on('exit', () => { this.morto = true; });
  }
  /** @param {string} nome @returns {boolean} */
  temEvento(nome) { return this.eventos.some((e) => e.evento === nome); }
  /** @param {string} trecho @returns {boolean} */
  temLinhaCasca(trecho) { return this.casacaLinhas.some((l) => l.includes(trecho)); }
  /** @param {string} nome @returns {number|undefined} */
  epochEvento(nome) {
    const ev = this.eventos.find((e) => e.evento === nome);
    return ev ? Number(ev.epoch_ms) : undefined;
  }

  /** Espera sondando até o predicado valer ou o prazo cair; a falha carrega retrato e eventos.
   * @template T @param {(s: SessaoApp) => T} pred @param {number} timeoutMs @param {string} esperado @returns {Promise<T>} */
  async aguardar(pred, timeoutMs, esperado) {
    const fim = Date.now() + timeoutMs;
    for (;;) {
      const valor = pred(this);
      if (valor) return valor;
      if (this.morto) {
        throw new FalhaCaso(`processo morreu (pid ${this.pid}) antes de ${esperado}; eventos=${JSON.stringify(this.eventos)} retrato=${JSON.stringify(this.retrato)}`);
      }
      if (Date.now() > fim) {
        throw new FalhaCaso(`após ${(timeoutMs / 1000).toFixed(0)} s sem ${esperado}; eventos=${JSON.stringify(this.eventos)} retrato=${JSON.stringify(this.retrato)} (retratos recebidos: ${this.nRetratos})`);
      }
      await dormir(250);
    }
  }

  /** Captura só a janela do pid (mesmo caminho de scripts/capturar.sh). */
  async fotografar(nomeCaso) {
    await dormir(800); // assenta o último quadro antes da foto
    const caminho = join(SAIDA, `${nomeCaso}.png`);
    let ultimoErro = '';
    for (let tentativa = 1; tentativa <= 4; tentativa++) {
      try {
        /* Fatia curta: ativa o app antes da foto — com a janela oculta o
           WKWebView não pinta e o screencapture sai preto. */
        await rodarComando('swift', [ATIVAR_SWIFT, String(this.pid)], 30000).catch(() => null);
        await dormir(500);
        const {stdout} = await rodarComando('swift', [JANELA_SWIFT, String(this.pid)], 30000);
        const linha = stdout.trim().split('\n')[0] ?? '';
        const wid = linha.split(' ')[0];
        afirmar(/^\d+$/.test(wid), linha, 'janela.swift devolve "<window id> x,y,w,h" para o pid');
        await rodarComando('screencapture', ['-x', '-o', '-l', wid, caminho], 30000);
        afirmar(existsSync(caminho), caminho, 'arquivo PNG da captura existe');
        return caminho;
      } catch (erro) {
        ultimoErro = erro instanceof Error ? erro.message : String(erro);
        await dormir(1000);
      }
    }
    throw new FalhaCaso(`sem captura após 4 tentativas: ${ultimoErro}; esperado janela do pid ${this.pid} capturável`);
  }

  /** Estatísticas de pixel das regiões pedidas na captura. @param {string} caminho @param {string[]} nomes */
  async pixels(caminho, nomes) {
    const spec = nomes.map((n) => REGIOES[n]).join(';');
    afirmar(spec.length > 0, nomes, 'regiões conhecidas do harness');
    const {stdout} = await rodarComando('swift', [PIXEL_SWIFT, caminho, spec], 30000);
    /** @type {Map<string, {media: number, desvio: number}>} */
    const mapa = new Map();
    for (const linha of stdout.trim().split('\n')) {
      if (!linha) continue;
      const r = JSON.parse(linha);
      mapa.set(r.nome, {media: r.media, desvio: r.desvio});
    }
    return mapa;
  }
  /* B.11 janela-isolamento: a foto ~1,3 s após o boot pegava a mesa ainda
     uniforme em sequência; sondar a região livre até ela pintar. */
  /** @param {string} nomeCaso @returns {Promise<void>} */
  async aguardarMesaPintada(nomeCaso) {
    const fim = Date.now() + 30000;
    let ultimoDesvio = -1;
    let ultimoErro = '';
    for (;;) {
      if (this.morto) throw new FalhaCaso(`processo morreu (pid ${this.pid}) antes da mesa pintar; esperado desvio > 3 na região livre`);
      try {
        const px = await this.pixels(await this.fotografar(`${nomeCaso}-sonda`), ['livre']);
        ultimoDesvio = px.get('livre')?.desvio ?? -1;
        if (ultimoDesvio > 3) return;
      } catch (erro) { ultimoErro = erro instanceof Error ? erro.message : String(erro); }
      if (Date.now() >= fim) throw new FalhaCaso(`recebido livre desvio=${ultimoDesvio}${ultimoErro ? `; última sonda: ${ultimoErro}` : ''} após 30 s; esperado desvio > 3 antes da foto definitiva de ${nomeCaso}`);
      await dormir(500);
    }
  }
  /** Gesto real na janela (gestos.swift): cliques/teclas por fração da janela. @param {...string} ops */
  async gesto(...ops) {
    await rodarComando('swift', [GESTOS_SWIFT, String(this.pid), ...ops], 30000);
  }

  async matar() {
    if (!this.pid) return;
    /** @param {'SIGTERM'|'SIGKILL'} sinal */
    const sinalizar = (sinal) => {
      try { process.kill(-this.pid, sinal); }
      catch { try { this.filho.kill(sinal); } catch { /* já foi */ } }
    };
    sinalizar('SIGTERM');
    try { await aguardarProcessoMorto(this.pid, 3000, 'após SIGTERM'); return; }
    catch { /* segue vivo: escala */ }
    sinalizar('SIGKILL');
    try { await aguardarProcessoMorto(this.pid, 5000, 'após SIGKILL'); }
    catch { /* vivo ainda: o portão pré-lançamento acusa antes de subir o próximo caso */ }
  }
}

/** @typedef {{nome: string, env: Record<string, string>, args?: string[], correr: (s: SessaoApp) => Promise<string>}} Caso */

/** @type {Caso[]} */
const CASOS = [
  {
    nome: 'boot-eventos',
    env: {},
    correr: async (s) => {
      await s.aguardar((x) => x.temEvento('primeira_pintura') && x.temEvento('primeira_pagina_pdf'), 30000, 'eventos primeira_pintura e primeira_pagina_pdf no stdout');
      const pintura = s.epochEvento('primeira_pintura');
      const pagina = s.epochEvento('primeira_pagina_pdf');
      afirmar(pintura !== undefined && pagina !== undefined && pintura <= pagina, {primeira_pintura: pintura, primeira_pagina_pdf: pagina}, 'primeira_pintura ≤ primeira_pagina_pdf (epoch_ms)');
      const foto = await s.fotografar('boot-eventos');
      const px = await s.pixels(foto, ['pagina']);
      const p = px.get('pagina');
      afirmar(p !== undefined && p.media > 180, p, 'região da página clara (media > 180)');
      afirmar(p !== undefined && p.desvio > 8, p, 'página com texto desenhado (desvio > 8; casca vazia é uniforme)');
      return `pintura→página ${pagina - pintura} ms; página media=${p.media} desvio=${p.desvio}`;
    },
  },
  {
    nome: 'primeira-pagina',
    env: {},
    correr: async (s) => {
      await s.aguardar((x) => x.temEvento('primeira_pagina_pdf'), 30000, 'evento primeira_pagina_pdf (PDF de 1000 pp. aberto)');
      const r = await s.aguardar((x) => (x.retrato?.pagina ?? '').includes('física 1 de 1000') ? x.retrato : null, 15000, 'retrato com pagina "física 1 de 1000"');
      afirmar((r?.pagina ?? '').includes('impressa i'), r?.pagina, 'página física 1 com impressa "i" (prefácio i–x)');
      return `pagina=${JSON.stringify(r?.pagina)}`;
    },
  },
  {
    nome: 'salto-impressa-700',
    env: {SUMMA_NATIVO_IR_IMPRESSA: '700'},
    correr: async (s) => {
      const r = await s.aguardar((x) => (x.retrato?.pagina ?? '').includes('física 710 de 1000') ? x.retrato : null, 30000, 'retrato com pagina "física 710 de 1000" após SUMMA_NATIVO_IR_IMPRESSA=700');
      afirmar((r?.pagina ?? '').includes('impressa 700'), r?.pagina, 'impressa 700 exibida junto da física 710');
      const foto = await s.fotografar('salto-impressa-700');
      const px = await s.pixels(foto, ['pagina']);
      const p = px.get('pagina');
      afirmar(p !== undefined && p.desvio > 8, p, 'página 710 pintada na tela (desvio > 8)');
      return `pagina=${JSON.stringify(r?.pagina)} pagina_px desvio=${p.desvio}`;
    },
  },
  {
    nome: 'busca-contador',
    env: {SUMMA_NATIVO_BUSCAR: 'quaterniao'},
    correr: async (s) => {
      const r = await s.aguardar((x) => (x.retrato?.contador === '1 de 3') ? x.retrato : null, 60000, 'contador "1 de 3" para o termo quaterniao (3 ocorrências no PDF sintético)');
      afirmar(r?.contador === '1 de 3', r?.contador, '"1 de 3" exato');
      const foto = await s.fotografar('busca-contador');
      const px = await s.pixels(foto, ['pagina']);
      const p = px.get('pagina');
      afirmar(p !== undefined && p.desvio > 8, p, 'página da ocorrência pintada com destaque (desvio > 8)');
      return `contador=${JSON.stringify(r?.contador)} pagina=${JSON.stringify(r?.pagina)}`;
    },
  },
  {
    nome: 'chat-formulas',
    env: {},
    correr: async (s) => {
      const r = await s.aguardar((x) => (x.retrato?.chatTrechoFinal && (x.retrato?.chatFormulas ?? 0) >= 5) ? x.retrato : null, 30000, 'streaming do chat completo (trecho final presente) com ≥ 5 fórmulas KaTeX renderizadas');
      const foto = await s.fotografar('chat-formulas');
      const px = await s.pixels(foto, ['chat']);
      const c = px.get('chat');
      afirmar(c !== undefined && c.desvio > 4, c, 'painel do chat com texto e fórmulas pintados (desvio > 4)');
      return `fórmulas KaTeX=${r?.chatFormulas} chat_px media=${c.media} desvio=${c.desvio}`;
    },
  },
  {
    nome: 'geogebra-carregado',
    env: {SUMMA_NATIVO_CAPTURA_ABA: 'geogebra'},
    correr: async (s) => {
      const r = await s.aguardar((x) => x.retrato?.ggbPronto === true ? x.retrato : null, 45000, 'ggbPronto=true (appletOnLoad do ggb.html, precisa de rede na 1ª abertura)');
      afirmar(r?.ggbPronto === true, r?.ggbPronto, 'true');
      const foto = await s.fotografar('geogebra-carregado');
      const px = await s.pixels(foto, ['geogebra']);
      const g = px.get('geogebra');
      afirmar(g !== undefined && g.desvio > 6 && g.media > 180, g, 'applet desenhado na aba lateral (desvio > 6 e media > 180; carregamento é quase uniforme)');
      return `ggbPronto=${r?.ggbPronto} geogebra_px media=${g.media} desvio=${g.desvio}`;
    },
  },
  {
    nome: 'tema-claro',
    env: {SUMMA_NATIVO_TEMA: 'claro'},
    correr: async (s) => {
      const r = await s.aguardar((x) => (x.retrato?.tema === 'claro' && x.temEvento('primeira_pagina_pdf')) ? x.retrato : null, 30000, 'retrato tema=claro com o PDF aberto');
      afirmar(r?.tema === 'claro', r?.tema, '"claro"');
      const foto = await s.fotografar('tema-claro');
      const px = await s.pixels(foto, ['barra']);
      const b = px.get('barra');
      afirmar(b !== undefined && b.media > 150, b, 'barra do app clara (media > 150; --superficie claro = 255)');
      return `tema=${r?.tema} barra media=${b.media}`;
    },
  },
  {
    /* B.11 fatia 19: boot na aba Livre (CASCA_LIVRE=1, D1), sem --pdf.
       Prova: linha REAL do boot livre no stderr + mesa pintada. */
    nome: 'casca-livre',
    env: {
      SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_CASCA_LIVRE: '1',
      SUMMA_NATIVO_CASCA_DIR: join(SAIDA, 'casca-livre-run'),
      SUMMA_NATIVO_TEMA: 'claro', SUMMA_NATIVO_TUTOR_FAKE: '1',
    },
    args: [],
    correr: async (s) => {
      await s.aguardar((x) => x.temLinhaCasca('REAL desk.livre.boot') ? x.casacaLinhas : null, 60000, 'linha SUMMA_CASCA REAL desk.livre.boot no stderr (boot da aba Livre)');
      afirmar(s.temLinhaCasca('lang=pt-BR'), s.casacaLinhas.slice(0, 3), 'boot em pt-BR (redirect ?lang=pt-BR na linha desk.endereco; sem a trava nascia ?lang=en e a foto saía em inglês)');
      const linha = s.casacaLinhas.find((l) => l.includes('REAL desk.livre.boot')) ?? '';
      await s.aguardarMesaPintada('casca-livre');
      const foto = await s.fotografar('casca-livre');
      const px = await s.pixels(foto, ['livre', 'barra']);
      const m = px.get('livre');
      const b = px.get('barra');
      afirmar(m !== undefined && m.desvio > 3, m, 'mesa da aba Livre pintada (desvio > 3; casca vazia é uniforme)');
      afirmar(b !== undefined && b.media > 150, b, 'barra do app clara (media > 150)');
      return `${linha.trim()} livre_px media=${m.media} desvio=${m.desvio} barra media=${b.media}`;
    },
  },
  {
    /* Contraste em curso (mesma semente, sem env livre): sem linha livre.boot. */
    nome: 'casca-curso',
    env: {
      SUMMA_NATIVO_CASCA: '1',
      SUMMA_NATIVO_CASCA_DIR: join(SAIDA, 'casca-curso-run'),
      SUMMA_NATIVO_TEMA: 'claro', SUMMA_NATIVO_TUTOR_FAKE: '1',
    },
    args: [],
    correr: async (s) => {
      await s.aguardar((x) => x.casacaLinhas.some((l) => /REAL desk\./.test(l)) ? x.casacaLinhas : null, 60000, 'alguma linha SUMMA_CASCA REAL desk.* no stderr (boot da casca em curso)');
      afirmar(s.temLinhaCasca('lang=pt-BR'), s.casacaLinhas.slice(0, 3), 'boot em pt-BR (redirect ?lang=pt-BR na linha desk.endereco; sem a trava nascia ?lang=en e a foto saía em inglês)');
      afirmar(!s.temLinhaCasca('livre.boot'), s.casacaLinhas.filter((l) => l.includes('livre')).length, 'sem boot livre no modo curso (0 linhas livre.boot)');
      await s.aguardarMesaPintada('casca-curso');
      const foto = await s.fotografar('casca-curso');
      const px = await s.pixels(foto, ['livre', 'barra']);
      const m = px.get('livre');
      const b = px.get('barra');
      afirmar(m !== undefined && m.desvio > 3, m, 'mesa do curso pintada (desvio > 3)');
      afirmar(b !== undefined && b.media > 150, b, 'barra do app clara (media > 150)');
      return `linhas casca=${s.casacaLinhas.length} livre_px media=${m.media} desvio=${m.desvio} barra media=${b.media}`;
    },
  },
  {
    /* Boot não regrava as lojas (Duet 17/12 05:21 item 2): com o estado
       travado plano-congelado na pasta isolada e o relógio congelado, o
       boot + o primeiro batimento não mexem em review-schedule.json e
       deixam study-stats.json igual salvo CAMPOS_DE_BOOT e os voláteis de
       processo (testes-janela/lojas-boot.mjs); o espelho de DOM do Caderno
       (SUMMA_NATIVO_AUTOTESTE_CADERNO=1 + SUMMA_NATIVO_DEBUG=1 + relógio de
       prova) publica os 4 itens / 2 para hoje — a regressão do Caderno
       vazio. Só este caso define o sinal explícito; os outros casos e o
       isolamento não o herdam. A conferência de dados reais da suíte não
       vê isto: o app isolado nunca toca a pasta real. */
    nome: 'boot-sem-regravar',
    env: {
      SUMMA_NATIVO_CASCA: '1',
      SUMMA_NATIVO_CASCA_DIR: join(SAIDA, 'boot-sem-regravar-run'),
      SUMMA_NATIVO_TEMA: 'claro', SUMMA_NATIVO_TUTOR_FAKE: '1',
      SUMMA_NATIVO_SEMENTE_BOOT: 'plano-congelado',
      SUMMA_NATIVO_RELOGIO_PROVA: String(INSTANTE_CONGELADO_MS),
      SUMMA_NATIVO_AUTOTESTE_CADERNO: '1',
    },
    args: [],
    correr: async (s) => {
      const espelho = await s.aguardar(
        (x) => x.casacaLinhas.find((l) => l.includes('REAL desk.caderno.boot')) ?? null,
        60000,
        'linha SUMMA_CASCA REAL desk.caderno.boot no stderr (espelho de DOM do Caderno com SUMMA_NATIVO_AUTOTESTE_CADERNO=1, SUMMA_NATIVO_DEBUG=1 e relógio de prova)',
      );
      const total = Number(/total=(\d+)/.exec(espelho)?.[1] ?? -1);
      const hoje = Number(/hoje=(\d+)/.exec(espelho)?.[1] ?? -1);
      const selo = Number(/selo=(\d+)/.exec(espelho)?.[1] ?? -1);
      afirmar(total === 4, espelho, 'Caderno com 4 itens (regressão do Caderno vazio: 0)');
      afirmar(hoje === 2, espelho, 'Caderno com 2 itens para hoje');
      afirmar(selo === 2, espelho, 'selo da aba Caderno com 2');
      const vistos = await s.aguardar(() => {
        try {
          const store = JSON.parse(readFileSync(join(s.cascaDir, 'estudo', 'study-stats.json'), 'utf8'));
          return Array.isArray(store.meta?.seen) && store.meta.seen.length >= 2 ? store.meta.seen.length : null;
        } catch { return null; }
      }, 45000, 'primeiro batimento gravado no study-stats.json (meta.seen com o id do show e o do batimento)');
      afirmar(s.lojasBootAntes !== null, s.lojasBootAntes, 'bytes das lojas guardados antes do boot pela semeadura do caso');
      const {detalhe} = compararLojasBoot(s.lojasBootAntes, s.cascaDir);
      return `${detalhe}; caderno total=4 hoje=2 selo=2 seen=${vistos}`;
    },
  },
  {
    nome: 'tema-escuro',
    env: {SUMMA_NATIVO_TEMA: 'escuro'},
    correr: async (s) => {
      const r = await s.aguardar((x) => (x.retrato?.tema === 'escuro' && x.temEvento('primeira_pagina_pdf')) ? x.retrato : null, 30000, 'retrato tema=escuro com o PDF aberto');
      afirmar(r?.tema === 'escuro', r?.tema, '"escuro"');
      const foto = await s.fotografar('tema-escuro');
      const px = await s.pixels(foto, ['barra']);
      const b = px.get('barra');
      afirmar(b !== undefined && b.media < 110, b, 'barra do app escura (media < 110; --superficie escuro ≈ 34)');

      return `tema=${r?.tema} barra media=${b.media}`;
    },
  },
  {
    /* verify:flow primeira-abertura: wizard com nome, pasta escolhida,
       cofre do Obsidian como opção e pasta das notas em ~/Documents/Summa. */
    nome: 'primeira-abertura',
    env: {
      SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_CASCA_VIRGEM: '1',
      SUMMA_NATIVO_CASCA_DIR: join(SAIDA, 'primeira-abertura-run'),
      SUMMA_NATIVO_CASCA_ESCOLHA: join(SAIDA, 'primeira-abertura-run', 'pdfs'),
      SUMMA_NATIVO_TEMA: 'claro',
    },
    args: [],
    preparar: prepararPrimeiraAberturaCasca,
    correr: async (s) => {
      await s.aguardar((x) => x.espelhoUi.firstRun === true, 30000, 'primeira abertura (body[data-first-run])');
      for (let i = 0; i < 12; i++) {
        if (s.espelhoUi.step === 'name') break;
        await s.gesto('click', String(FRACOES_CASCA.setupNext[0]), String(FRACOES_CASCA.setupNext[1]), 'wait', '700');
        await dormir(250);
      }
      await s.aguardar((x) => x.espelhoUi.step === 'name', 10000, 'passo do nome');
      await s.gesto('typekey', 'Calculo I', 'wait', '500', 'key', 'return', 'wait', '700');
      await s.aguardar((x) => x.espelhoUi.step === 'folder', 10000, 'passo dos PDFs');
      await s.gesto('click', String(FRACOES_CASCA.setupPick[0]), String(FRACOES_CASCA.setupPick[1]), 'wait', '900');
      await s.aguardar((x) => x.espelhoUi.folder === true && x.espelhoUi.nextDis === false, 10000, 'pasta escolhida com Próximo habilitado');
      for (let i = 0; i < 4; i++) {
        if (s.espelhoUi.step === 'ready') break;
        await s.gesto('click', String(FRACOES_CASCA.setupNext[0]), String(FRACOES_CASCA.setupNext[1]), 'wait', '700');
        await dormir(250);
      }
      const ui = await s.aguardar((x) => x.espelhoUi.step === 'ready' ? x.espelhoUi : null, 10000, 'passo Pronto (setup-card[data-step=ready])');
      const esperado = join(iso.homeIso, 'Documents', 'Summa');
      afirmar(ui.dataPath === esperado, ui.dataPath, `pasta das notas ${esperado}`);
      afirmar(ui.obs === true, ui.obs, 'opção do cofre do Obsidian presente');
      return `passo=${ui.step} pasta=${ui.dataPath} obsidian=${ui.obs}`;
    },
  },
  {
    /* verify:flow configuracoes: ⌘, abre as Configurações e a seção Avisos. */
    nome: 'configuracoes',
    env: {
      SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_CASCA_DIR: join(SAIDA, 'configuracoes-run'),
      SUMMA_NATIVO_TEMA: 'claro', SUMMA_NATIVO_TUTOR_FAKE: '1',
    },
    args: [],
    preparar: (dir) => semearCascaTutor(dir, '', 'claro'),
    correr: async (s) => {
      await s.aguardar((x) => x.espelhoUi.tutorOn === true, 30000, 'tutor online (statusOnline)');
      await s.gesto('activate', 'cmd', '43', 'wait', '1200');
      await s.aguardar((x) => x.espelhoUi.setOpen === true, 10000, 'diálogo de Configurações aberto');
      await s.gesto('click', String(FRACOES_CASCA.settingsAvisos[0]), String(FRACOES_CASCA.settingsAvisos[1]), 'wait', '800');
      const ui = await s.aguardar((x) => x.espelhoUi.setSec === 'avisos' ? x.espelhoUi : null, 10000, 'seção Avisos visível');
      return `config aberto secao=${ui.setSec}`;
    },
  },
  {
    /* verify:flow modelo-recusado (#577): turno recusado pelo modelo da
       conta; a marca entra no diário com a frase do padrão aplicado. */
    nome: 'modelo-recusado',
    env: {
      SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_CASCA_DIR: join(SAIDA, 'modelo-recusado-run'),
      SUMMA_NATIVO_TEMA: 'claro', SUMMA_NATIVO_TUTOR_FAKE: '1', FAKE_OPENCODE_FAIL: 'model-not-found',
    },
    args: [],
    preparar: (dir) => semearCascaTutor(dir, 'openai/gpt-6.2-astra', 'claro'),
    correr: async (s) => {
      await s.aguardar((x) => x.espelhoUi.tutorOn === true, 30000, 'tutor online');
      await enviarPrompt(s, 'Responda apenas ok.');
      const turno = await s.aguardar((x) => /Turno interrompido/.test(x.espelhoTurno.title || '')
        && String(x.espelhoTurno.text || '').includes('Modelo indisponível; voltou para o padrão. Envie de novo.') ? x.espelhoTurno : null,
      60000, 'turno recusado com a frase do modelo indisponível');
      await s.aguardar((x) => x.espelhoTurno.stopHidden === true, 10000, '#stop oculto');
      const dir = join(SAIDA, 'modelo-recusado-run');
      const {model} = lerDescritorUnico(dir);
      afirmar(model === 'opencode/deepseek-v4.1-flash-free', model, 'seleção trocada para o padrão do servidor');
      return `titulo=${JSON.stringify(turno.title)} selecao=${model}`;
    },
  },
  {
    /* verify:flow conta-recusada (#577): xAI invalid_grant pede reconexão
       do Grok na frase do catálogo. */
    nome: 'conta-recusada',
    env: {
      SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_CASCA_DIR: join(SAIDA, 'conta-recusada-run'),
      SUMMA_NATIVO_TEMA: 'claro', SUMMA_NATIVO_TUTOR_FAKE: '1', FAKE_OPENCODE_FAIL: 'auth-invalid-grant',
    },
    args: [],
    preparar: (dir) => semearCascaTutor(dir, 'xai/grok-4.7', 'claro'),
    correr: async (s) => {
      await s.aguardar((x) => x.espelhoUi.tutorOn === true, 30000, 'tutor online');
      await enviarPrompt(s, 'Responda apenas ok.');
      const turno = await s.aguardar((x) => /Turno interrompido/.test(x.espelhoTurno.title || '')
        && String(x.espelhoTurno.text || '').includes('Reconecte o Grok em Configurações → Pastas e programas e envie de novo.') ? x.espelhoTurno : null,
      60000, 'turno recusado com a frase de reconexão do Grok');
      await s.aguardar((x) => x.espelhoTurno.stopHidden === true, 10000, '#stop oculto');
      return `titulo=${JSON.stringify(turno.title)}`;
    },
  },
  {
    /* verify:flow erro-generico (#577): falha do provedor sem classe
       conhecida mostra a frase curta, sem o texto cru na conversa. */
    nome: 'erro-generico',
    env: {
      SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_CASCA_DIR: join(SAIDA, 'erro-generico-run'),
      SUMMA_NATIVO_TEMA: 'claro', SUMMA_NATIVO_TUTOR_FAKE: '1',
    },
    args: [],
    preparar: (dir) => semearCascaTutor(dir, '', 'claro'),
    correr: async (s) => {
      await s.aguardar((x) => x.espelhoUi.tutorOn === true, 30000, 'tutor online');
      await enviarPrompt(s, 'falha do provedor');
      const turno = await s.aguardar((x) => /Turno interrompido/.test(x.espelhoTurno.title || '')
        && String(x.espelhoTurno.text || '').includes('O OpenCode não respondeu neste turno.') ? x.espelhoTurno : null,
      60000, 'turno com a frase de falha do provedor');
      await s.aguardar((x) => x.espelhoTurno.stopHidden === true, 10000, '#stop oculto');
      const mensagens = await s.aguardar((x) => String(x.espelhoMensagens.text || '').includes('O OpenCode não respondeu neste turno.')
        ? x.espelhoMensagens : null, 10000, 'frase na conversa');
      afirmar(!String(mensagens.text || '').includes('Erro de teste do provedor.'), mensagens.text, 'sem texto cru do provedor na conversa');
      return `titulo=${JSON.stringify(turno.title)}`;
    },
  },
  {
    /* verify:flow compactacao-falha (#599): a compactação automática falhou
       e deixa uma linha no diário com a saída, sem toast repetindo a frase e
       sem o texto cru do provedor no histórico. */
    nome: 'compactacao-falha',
    env: {
      SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_CASCA_DIR: join(SAIDA, 'compactacao-falha-run'),
      SUMMA_NATIVO_TEMA: 'claro', SUMMA_NATIVO_TUTOR_FAKE: '1',
      FAKE_OPENCODE_AUTO_COMPACT: 'failed', FAKE_OPENCODE_AUTO_COMPACT_AFTER: '1',
      FAKE_OPENCODE_AUTO_COMPACT_MESSAGE: 'insufficient credits zzz',
      FAKE_OPENCODE_REPLY: 'Resposta de verificação de fluxo.',
    },
    args: [],
    preparar: (dir) => semearCascaTutor(dir, '', 'claro'),
    correr: async (s) => {
      await s.aguardar((x) => x.espelhoUi.tutorOn === true, 30000, 'tutor online');
      await enviarPrompt(s, 'ola');
      await s.aguardar((x) => String(x.espelhoMensagens.text || '').includes('Resposta de verificação de fluxo.'),
        60000, 'resposta do turno bom');
      const turno = await s.aguardar((x) => String(x.espelhoTurno.text || '').includes('O OpenCode não conseguiu compactar o contexto. Abra uma sessão nova para continuar.')
        ? x.espelhoTurno : null, 60000, 'linha da compactação que falhou no diário');
      await s.aguardar((x) => x.espelhoTurno.stopHidden === true, 10000, '#stop oculto');
      const mensagens = s.espelhoMensagens;
      const frase = 'O OpenCode não conseguiu compactar o contexto. Abra uma sessão nova para continuar.';
      afirmar(!(Array.isArray(mensagens.toasts) ? mensagens.toasts : []).some((texto) => String(texto).includes(frase)),
        mensagens.toasts, 'frase da compactação fora do toast');
      afirmar(!String(mensagens.text || '').includes('insufficient credits zzz'), mensagens.text, 'sem texto cru do provedor no histórico');
      afirmar(!String(turno.text || '').includes('insufficient credits zzz'), turno.text, 'sem texto cru no diário');
      return `titulo=${JSON.stringify(turno.title)} works=${turno.works}`;
    },
  },
];

async function garantirPdf() {
  if (existsSync(PDF)) return;
  const gerador = join(DIR_TAURI, '..', 'comum', 'gerar_pdf.py');
  console.log(`PDF ausente em ${PDF}; gerando com ${gerador}…`);
  await rodarComando('python3', ['-I', gerador, PDF], 30000);
}

async function principal() {
  mkdirSync(SAIDA, {recursive: true});
  console.log(`binário: ${BIN}`);
  console.log(`pdf:     ${PDF}`);
  console.log(`saída:   ${SAIDA}`);
  const carga = process.env.SUMMA_TESTE_CARGA ?? '';
  if (carga) console.log(`carga:   ${carga}`);

  if (!existsSync(BIN)) {
    console.log('\nFALHA preflight: binário release não encontrado.');
    console.log('Build de prova pela trava (a partir de app/), com');
    console.log('--features prova-harness e SUMMA_SHIM_PROVA=1 já fixados pelo ponto único:');
    console.log('  sh scripts/construir-prova-harness.sh');
    console.log('ou aponte SUMMA_TESTE_BIN para o binário do .app com harness.');
    process.exit(1);
  }
  await garantirPdf();

  const soCasos = (process.env.SUMMA_TESTE_SO ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  const casos = soCasos.length ? CASOS.filter((c) => soCasos.includes(c.nome)) : CASOS;
  afirmar(casos.length > 0, soCasos, 'nomes de caso conhecidos: ' + CASOS.map((c) => c.nome).join(', '));

  let passaram = 0;
  const falhas = [];
  const inicioTotal = Date.now();
  /** @type {number|undefined} */ let pidAnterior;
  for (const caso of CASOS) {
    if (!casos.includes(caso)) continue;
    const inicio = Date.now();
    /* B.11 janela-isolamento: portão pré-lançamento — sem ESRCH do caso
       anterior, este caso nem sobe (falha legível, nenhuma foto alheia). */
    try { await aguardarProcessoMorto(pidAnterior, 10000, `antes de ${caso.nome}`); }
    catch (erro) {
      const msg = erro instanceof Error ? erro.message : String(erro);
      falhas.push(`${caso.nome}: ${msg}`);
      console.log(`✗ ${caso.nome} (${((Date.now() - inicio) / 1000).toFixed(1)} s): ${msg}`);
      continue;
    }
    const sessao = new SessaoApp(caso.env, caso.args, caso.preparar);
    pidAnterior = sessao.pid;
    let detalhe = '';
    try {
      afirmar(sessao.pid !== undefined, sessao.pid, 'pid do app empacotado');
      detalhe = await caso.correr(sessao);
      passaram += 1;
      console.log(`✓ ${caso.nome} (${((Date.now() - inicio) / 1000).toFixed(1)} s) ${detalhe}`);
    } catch (erro) {
      const msg = erro instanceof Error ? erro.message : String(erro);
      falhas.push(`${caso.nome}: ${msg}`);
      console.log(`✗ ${caso.nome} (${((Date.now() - inicio) / 1000).toFixed(1)} s): ${msg}`);
    } finally {
      await sessao.matar();
      await dormir(400);
    }
  }

  console.log(`\n${passaram}/${casos.length} casos passaram em ${((Date.now() - inicioTotal) / 1000).toFixed(1)} s; fotos em ${SAIDA}`);
  if (falhas.length) {
    console.log('FALHAS:');
    for (const f of falhas) console.log(`  - ${f}`);
    process.exit(1);
  }
}

principal().catch((erro) => {
  console.log(`FALHA do harness: ${erro instanceof Error ? erro.message : String(erro)}`);
  process.exit(1);
});
