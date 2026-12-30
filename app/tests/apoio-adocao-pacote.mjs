// @ts-check
/* Bancada Node da adoção de pacote importado (`adopt-package.cjs` fiel):
   espelha em pasta temporária as regras dos comandos Rust `casca_adocao_*` e
   dos stores do runtime do porte (`estudo/review.json`, `estudo/pdf-notes.json`,
   `bookmarks.json`/`resume.json` na raiz, `conversations/`). Usada pelo teste
   do shim e pela prova contra a 1.5.3; só dados sintéticos em tmp. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {nucleos, ajudantes} from '../casca-real/nucleos-casca.mjs';

export const LOJAS_ADOCAO = ['review.json', 'bookmarks.json', 'resume.json', 'pdf-notes.json'];
export const MAX_LOJA_ADOCAO_BYTES = 8 * 1024 * 1024;
export const MAX_CONVERSA_ADOCAO_BYTES = 64 * 1024 * 1024;
export const MAX_ANEXO_ADOCAO_BYTES = 8 * 1024 * 1024;
const IMPORT_ID_RE = /^[0-9a-f]{32}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CONVERSA_NOME_RE = /^(claude|opencode)-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.json$/;
const ANEXO_ADOCAO_RE = /^[0-9a-f]{64}\.[a-z0-9]{1,8}$/;

/** `writeConfigPreservingExtras` fiel (`desk/config-write.cjs:13-33`), espelho do Rust `mesclar_extras_config`. */
export function mesclarExtrasConfigAdocao(raw, normalizado) {
  const plano = (/** @type {unknown} */ v) => !!v && typeof v === 'object' && !Array.isArray(v);
  if (!plano(raw)) return normalizado;
  const cru = /** @type {Record<string, any>} */ (raw);
  const norm = /** @type {Record<string, any>} */ (normalizado);
  const merged = {...cru, ...norm};
  if (plano(cru.desk)) {
    merged.desk = {...cru.desk, ...norm.desk};
    if (Array.isArray(cru.desk.panels)) {
      merged.desk.panels = norm.desk.panels.map((/** @type {any} */ painel, /** @type {number} */ indice) => ({
        ...((plano(cru.desk.panels[indice]) && cru.desk.panels[indice]) || {}),
        ...painel,
      }));
    }
  }
  if (Array.isArray(cru.courses)) {
    /** @type {Map<string, Record<string, any>>} */
    const extras = new Map();
    for (const item of cru.courses) if (plano(item) && typeof item.id === 'string') extras.set(item.id, item);
    merged.courses = norm.courses.map((/** @type {any} */ curso) => ({...(extras.get(curso.id) || {}), ...curso}));
  }
  return merged;
}

/** Caminho do store local no layout atual do porte. @param {string} dirCasca @param {string} nome */
export function caminhoLojaLocalAdocao(dirCasca, nome) {
  if (!LOJAS_ADOCAO.includes(nome)) {
    throw Error(`casca_adocao: recebido nome ${JSON.stringify(nome)}; esperado um de ${JSON.stringify(LOJAS_ADOCAO)}.`);
  }
  if (nome === 'review.json' || nome === 'pdf-notes.json') return path.join(dirCasca, 'estudo', nome);
  return path.join(dirCasca, nome);
}

/** Estado da transação de adoção (backups e conversas criadas). */
export function criarEstadoAdocaoNode() {
  return {ativa: false, backups: /** @type {Array<[string, Buffer | null]>} */ ([]), criadas: /** @type {string[]} */ ([])};
}

/** Estado do host para M4/M5: importId opaco -> destino canônico do import. */
export function criarEstadoPacoteAdocaoNode() {
  return {imports: new Map()};
}

/**
 * Host Node dos comandos de adoção (mesmo contrato do Rust e do adaptador do
 * shim `hostAdocaoTauri`), com escrita atômica e rollback em memória.
 * @param {{dirCasca: string, estado?: ReturnType<typeof criarEstadoAdocaoNode>, estadoPacote?: ReturnType<typeof criarEstadoPacoteAdocaoNode>}} opcoes
 */
export function criarHostAdocaoNode({
  dirCasca,
  estado = criarEstadoAdocaoNode(),
  estadoPacote = criarEstadoPacoteAdocaoNode(),
}) {
  const resolverImportId = (/** @type {unknown} */ importId, /** @type {string} */ comando) => {
    if (typeof importId !== 'string' || !IMPORT_ID_RE.test(importId)) {
      throw Error(`${comando}: importId inválido; esperado 32 caracteres hexadecimais minúsculos.`);
    }
    const destino = estadoPacote.imports.get(importId);
    if (typeof destino !== 'string') {
      throw Error(`${comando}: importId desconhecido; esperado o importId devolvido por casca_pacote_importar.`);
    }
    try {
      return fs.realpathSync(destino);
    } catch (erro) {
      throw Error(`${comando}: destino do import indisponível: ${/** @type {any} */ (erro)?.message || erro}.`);
    }
  };
  const resolverConversa = (/** @type {unknown} */ importId, /** @type {string} */ arquivo, /** @type {string} */ comando) => {
    const base = resolverImportId(importId, comando);
    if (path.isAbsolute(arquivo)) return {ok: false, motivo: 'fora'};
    const conversas = path.resolve(base, 'conversas');
    const fonte = path.resolve(base, arquivo);
    if (fonte === conversas || !fonte.startsWith(conversas + path.sep)) return {ok: false, motivo: 'fora'};
    let stConversas;
    try {
      stConversas = fs.lstatSync(conversas);
    } catch {
      return {ok: false, motivo: 'fora'};
    }
    if (stConversas.isSymbolicLink() || !stConversas.isDirectory()) return {ok: false, motivo: 'fora'};
    let conversasReal;
    try {
      conversasReal = fs.realpathSync(conversas);
    } catch {
      return {ok: false, motivo: 'fora'};
    }
    if (conversasReal !== conversas) return {ok: false, motivo: 'fora'};
    let st;
    try {
      st = fs.lstatSync(fonte);
    } catch {
      return {ok: false, motivo: 'fora'};
    }
    if (st.isSymbolicLink() || !st.isFile()) return {ok: false, motivo: 'fora'};
    if (st.size > MAX_CONVERSA_ADOCAO_BYTES) return {ok: false, motivo: 'teto'};
    let real;
    try {
      real = fs.realpathSync(fonte);
    } catch {
      return {ok: false, motivo: 'fora'};
    }
    if (real === conversasReal || !real.startsWith(conversasReal + path.sep)) return {ok: false, motivo: 'fora'};
    let stReal;
    try {
      stReal = fs.lstatSync(real);
    } catch {
      return {ok: false, motivo: 'fora'};
    }
    if (stReal.isSymbolicLink() || !stReal.isFile()) return {ok: false, motivo: 'fora'};
    if (stReal.size > MAX_CONVERSA_ADOCAO_BYTES) return {ok: false, motivo: 'teto'};
    return {ok: true, motivo: '', real};
  };
  return {
    estado,
    estadoPacote,
    registrarImport(/** @type {string} */ importId, /** @type {string} */ destino) {
      if (typeof importId !== 'string' || !IMPORT_ID_RE.test(importId)) {
        throw Error('casca_pacote_importar: importId inválido; esperado 32 caracteres hexadecimais minúsculos.');
      }
      if (typeof destino !== 'string' || !path.isAbsolute(destino)) {
        throw Error('casca_pacote_importar: destino do import inválido; esperado caminho absoluto.');
      }
      const real = fs.realpathSync(destino);
      estadoPacote.imports.set(importId, real);
      return real;
    },
    async iniciar() {
      estado.ativa = true;
      estado.backups = [];
      estado.criadas = [];
    },
    async lerLocal(nome) {
      const caminho = caminhoLojaLocalAdocao(dirCasca, nome);
      let st;
      try {
        st = fs.lstatSync(caminho);
      } catch {
        return {tipo: 'ausente'};
      }
      if (st.isSymbolicLink()) return {tipo: 'link'};
      if (!st.isFile()) return {tipo: 'nao_arquivo'};
      try {
        if (st.size > MAX_LOJA_ADOCAO_BYTES) return {tipo: 'ilegivel'};
        const bytes = fs.readFileSync(caminho);
        return {tipo: 'texto', texto: bytes.toString('utf8')};
      } catch {
        return {tipo: 'ilegivel'};
      }
    },
    async gravarLoja(nome, texto) {
      const caminho = caminhoLojaLocalAdocao(dirCasca, nome);
      if (Buffer.byteLength(texto) > MAX_LOJA_ADOCAO_BYTES) {
        throw Error(`casca_adocao_gravar_loja: recebido ${Buffer.byteLength(texto)} bytes em ${JSON.stringify(nome)}; esperado no máximo ${MAX_LOJA_ADOCAO_BYTES} bytes.`);
      }
      try {
        JSON.parse(texto);
      } catch (erro) {
        throw Error(`casca_adocao_gravar_loja: recebido JSON inválido (${erro}) em ${JSON.stringify(nome)}; esperado JSON válido.`);
      }
      if (!estado.ativa) { estado.ativa = true; estado.backups = []; estado.criadas = []; }
      if (!estado.backups.some(([n]) => n === nome)) {
        let backup = null;
        try {
          const st = fs.lstatSync(caminho);
          if (st.isSymbolicLink()) throw Error(`casca_adocao_gravar_loja: recebido ${JSON.stringify(nome)} como link simbólico; esperado arquivo regular.`);
          if (!st.isFile()) throw Error(`casca_adocao_gravar_loja: recebido ${JSON.stringify(nome)} ocupado por algo que não é arquivo.`);
          backup = fs.readFileSync(caminho);
        } catch (erro) {
          if (/** @type {any} */ (erro)?.code !== 'ENOENT') throw erro;
        }
        estado.backups.push([nome, backup]);
      }
      fs.mkdirSync(path.dirname(caminho), {recursive: true});
      const temporario = `${caminho}.${crypto.randomUUID()}.tmp`;
      try {
        fs.writeFileSync(temporario, texto, {flag: 'wx', mode: 0o600});
        fs.renameSync(temporario, caminho);
      } finally {
        try { fs.rmSync(temporario, {force: true}); } catch {}
      }
    },
    async lerLojaPacote(importId, nome) {
      const comando = 'casca_adocao_ler_loja_pacote';
      if (!LOJAS_ADOCAO.includes(nome)) {
        throw Error(`${comando}: recebido nome ${JSON.stringify(nome)}; esperado um de ${JSON.stringify(LOJAS_ADOCAO)}.`);
      }
      const base = resolverImportId(importId, comando);
      const mesa = path.join(base, 'mesa');
      let stMesa;
      try {
        stMesa = fs.lstatSync(mesa);
      } catch (erro) {
        if (/** @type {any} */ (erro)?.code === 'ENOENT') return {existe: false};
        throw Error(`${comando}: metadados de mesa/ falharam: ${/** @type {any} */ (erro)?.message || erro}.`);
      }
      if (stMesa.isSymbolicLink()) throw Error(`${comando}: recebido mesa/ como link simbólico; esperado diretório dentro do pacote.`);
      if (!stMesa.isDirectory()) throw Error(`${comando}: recebido mesa/ ocupado por algo que não é diretório.`);
      let mesaReal;
      try {
        mesaReal = fs.realpathSync(mesa);
      } catch (erro) {
        throw Error(`${comando}: pasta mesa/ indisponível: ${/** @type {any} */ (erro)?.message || erro}.`);
      }
      if (mesaReal !== mesa) throw Error(`${comando}: pasta mesa/ fora do destino do pacote; esperado diretório regular dentro do pacote.`);
      const origem = path.join(mesa, nome);
      let st;
      try {
        st = fs.lstatSync(origem);
      } catch (erro) {
        if (/** @type {any} */ (erro)?.code === 'ENOENT') return {existe: false};
        throw Error(`${comando}: metadados de ${JSON.stringify(nome)} falharam: ${/** @type {any} */ (erro)?.message || erro}.`);
      }
      if (st.isSymbolicLink()) throw Error(`${comando}: recebido ${JSON.stringify(nome)} como link simbólico; esperado arquivo regular em mesa/.`);
      if (!st.isFile()) throw Error(`${comando}: recebido ${JSON.stringify(nome)}; esperado arquivo regular em mesa/.`);
      if (st.size > MAX_LOJA_ADOCAO_BYTES) {
        throw Error(`${comando}: ${JSON.stringify(nome)} excede o teto de ${MAX_LOJA_ADOCAO_BYTES} bytes; recusado sem ler o conteúdo.`);
      }
      let origemReal;
      try {
        origemReal = fs.realpathSync(origem);
      } catch (erro) {
        throw Error(`${comando}: caminho de ${JSON.stringify(nome)} indisponível: ${/** @type {any} */ (erro)?.message || erro}.`);
      }
      if (origemReal === mesaReal || !origemReal.startsWith(mesaReal + path.sep)) {
        throw Error(`${comando}: ${JSON.stringify(nome)} fora de mesa/ do pacote; esperado arquivo dentro de mesa/.`);
      }
      const bytes = fs.readFileSync(origemReal);
      if (bytes.length > MAX_LOJA_ADOCAO_BYTES) {
        throw Error(`${comando}: ${JSON.stringify(nome)} excede o teto de ${MAX_LOJA_ADOCAO_BYTES} bytes; recusado sem ler o conteúdo.`);
      }
      return {existe: true, texto: bytes.toString('utf8')};
    },
    async conversaDentro(importId, arquivo) {
      const resultado = resolverConversa(importId, arquivo, 'casca_adocao_conversa_dentro');
      return resultado.ok === true;
    },
    async lerConversaPacote(importId, arquivo) {
      const comando = 'casca_adocao_ler_conversa_pacote';
      const resultado = resolverConversa(importId, arquivo, comando);
      if (!resultado.ok) {
        if (resultado.motivo === 'teto') {
          throw Error(`${comando}: conversa ${JSON.stringify(arquivo)} excede o teto de ${MAX_CONVERSA_ADOCAO_BYTES} bytes; recusada sem ler o conteúdo.`);
        }
        throw Error(`${comando}: conversa fora da pasta do pacote (conversas/).`);
      }
      const bytes = fs.readFileSync(resultado.real);
      if (bytes.length > MAX_CONVERSA_ADOCAO_BYTES) {
        throw Error(`${comando}: conversa ${JSON.stringify(arquivo)} excede o teto de ${MAX_CONVERSA_ADOCAO_BYTES} bytes; recusada sem ler o conteúdo.`);
      }
      return bytes.toString('utf8');
    },
    async criarConversa(texto) {
      let descritor;
      try { descritor = JSON.parse(texto); } catch (erro) {
        throw Error(`casca_adocao_criar_conversa: recebido JSON inválido (${erro}); esperado descritor JSON válido.`);
      }
      if (!descritor || typeof descritor !== 'object' || Array.isArray(descritor)) {
        throw Error('casca_adocao_criar_conversa: recebido descritor que não é objeto; esperado descritor JSON válido.');
      }
      const engine = descritor.engine === 'claude' || descritor.engine === 'opencode' ? descritor.engine : '';
      if (!engine) throw Error('casca_adocao_criar_conversa: recebido engine; esperado "claude" ou "opencode".');
      const id = typeof descritor.id === 'string' ? descritor.id : '';
      if (!UUID_RE.test(id)) throw Error(`casca_adocao_criar_conversa: recebido id ${JSON.stringify(id)}; esperado uuid minúsculo.`);
      const nome = `${engine}-${id}.json`;
      const pasta = path.join(dirCasca, 'conversations');
      fs.mkdirSync(pasta, {recursive: true});
      const caminho = path.join(pasta, nome);
      if (fs.existsSync(caminho)) throw Error(`casca_adocao_criar_conversa: recebido ${JSON.stringify(nome)}; esperado arquivo livre (já existe).`);
      fs.writeFileSync(caminho, texto);
      if (!estado.ativa) { estado.ativa = true; estado.backups = []; estado.criadas = []; }
      estado.criadas.push(nome);
      return {caminho};
    },
    async confirmar() {
      estado.ativa = false;
      estado.backups = [];
      estado.criadas = [];
    },
    async desfazer() {
      for (const [nome, bytes] of estado.backups) {
        try {
          const caminho = caminhoLojaLocalAdocao(dirCasca, nome);
          if (bytes === null) fs.rmSync(caminho, {force: true});
          else fs.writeFileSync(caminho, bytes);
        } catch {}
      }
      for (const nome of estado.criadas) {
        try {
          fs.rmSync(path.join(dirCasca, 'conversations', nome), {force: true});
          const id = nome.slice(0, -'.json'.length);
          fs.rmSync(path.join(dirCasca, 'conversations', 'attachments', id), {recursive: true, force: true});
        } catch {}
      }
      estado.ativa = false;
      estado.backups = [];
      estado.criadas = [];
    },
    async resolverCaminho(base, caminho) {
      return path.resolve(base || '', caminho);
    },
    async ehAbsoluto(caminho) {
      return path.isAbsolute(caminho);
    },
    async dentroRaizes(caminho, raizes) {
      const valor = path.resolve(caminho);
      return (Array.isArray(raizes) ? raizes : []).some((raiz) => {
        const base = path.resolve(raiz);
        return valor === base || valor.startsWith(base + path.sep);
      });
    },
    async estatistica(caminho) {
      try {
        const st = fs.statSync(caminho);
        return {tamanho: st.size, mtimeMs: st.mtimeMs, ehArquivo: st.isFile()};
      } catch {
        return null;
      }
    },
  };
}

/**
 * `__TAURI_INTERNALS__.invoke` falso sobre `dirCasca`: comandos de adoção
 * (host acima), stores do runtime, config/estado em arquivo e stubs mínimos
 * que o boot do shim consulta. `extras` cobre o que cada teste/prova precisa
 * (pacote, escolher, barra…).
 * @param {{dirCasca: string, extras?: Record<string, (args?: any) => any>, estado?: ReturnType<typeof criarEstadoAdocaoNode>, estadoPacote?: ReturnType<typeof criarEstadoPacoteAdocaoNode>}} opcoes
 */
export function criarFakeInvokeAdocaoNode({
  dirCasca,
  extras = {},
  estado = criarEstadoAdocaoNode(),
  estadoPacote = criarEstadoPacoteAdocaoNode(),
}) {
  const host = criarHostAdocaoNode({dirCasca, estado, estadoPacote});
  const exigirArgsAdocao = (/** @type {string} */ comando, /** @type {any} */ args, /** @type {string[]} */ esperadas) => {
    const chaves = Object.keys(args ?? {}).sort();
    const alvo = [...esperadas].sort();
    if (JSON.stringify(chaves) !== JSON.stringify(alvo)) {
      throw Error(`${comando}: argumentos fora do contrato curado (recebido ${chaves.join(',') || 'vazio'}; esperado ${alvo.join(',')}).`);
    }
  };
  const controle = {
    falharConfigGravar: false,
    gravacoesConfig: /** @type {number} */ (0),
    gravacoesEstado: /** @type {number} */ (0),
    gravacoesEstudo: /** @type {number} */ (0),
    chamadas: /** @type {string[]} */ ([]),
    logs: /** @type {Array<{area: string, level: string, mensagem: string}>} */ ([]),
  };
  const plataforma = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'macos' : 'linux';
  const lerTexto = (/** @type {string} */ rel) => {
    try { return fs.readFileSync(path.join(dirCasca, rel), 'utf8'); } catch { return null; }
  };
  const invocar = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    controle.chamadas.push(comando);
    if (comando.startsWith('casca_adocao_')) {
      switch (comando) {
        case 'casca_adocao_iniciar': await host.iniciar(); return null;
        case 'casca_adocao_ler_local': return host.lerLocal(args.nome);
        case 'casca_adocao_gravar_loja': await host.gravarLoja(args.nome, args.texto); return null;
        case 'casca_adocao_ler_loja_pacote':
          exigirArgsAdocao(comando, args, ['importId', 'nome']);
          return host.lerLojaPacote(args.importId, args.nome);
        case 'casca_adocao_conversa_dentro':
          exigirArgsAdocao(comando, args, ['importId', 'arquivo']);
          return host.conversaDentro(args.importId, args.arquivo);
        case 'casca_adocao_ler_conversa_pacote':
          exigirArgsAdocao(comando, args, ['importId', 'arquivo']);
          return host.lerConversaPacote(args.importId, args.arquivo);
        case 'casca_adocao_criar_conversa': return host.criarConversa(args.texto);
        case 'casca_adocao_confirmar': await host.confirmar(); return null;
        case 'casca_adocao_desfazer': await host.desfazer(); return null;
        case 'casca_adocao_resolver_caminho': return host.resolverCaminho(args.base || '', args.caminho || '');
        case 'casca_adocao_eh_absoluto': return host.ehAbsoluto(args.caminho);
        case 'casca_adocao_dentro_raizes': return host.dentroRaizes(args.caminho, args.raizes || []);
        default: throw Error(`comando de adoção fake inesperado: ${comando}`);
      }
    }
    if (extras && Object.prototype.hasOwnProperty.call(extras, comando)) {
      const resultado = await extras[comando](args);
      if (comando === 'casca_pacote_importar'
        && resultado && typeof resultado.importId === 'string' && typeof resultado.destination === 'string') {
        host.registrarImport(resultado.importId, resultado.destination);
      }
      return resultado;
    }
    switch (comando) {
      case 'casca_config':
        return {
          dir: dirCasca, platform: plataforma, estadoJson: lerTexto('estado.json') ?? '{}',
          medir: false, pdf: null, livre: false, virgem: false, tutorFake: false, tutorReal: false,
          tutorBinario: '', tutorVersaoAntiga: '', capturarDisponivel: false,
        };
      case 'casca_config_ler': {
        const texto = lerTexto('config.json');
        if (texto === null) return {existe: false, config: null, vault_existe: false, caminhos_cursos_existentes: []};
        const config = JSON.parse(texto);
        const caminhos = (Array.isArray(config?.courses) ? config.courses : [])
          .map((/** @type {any} */ c) => (typeof c?.path === 'string' ? c.path.trim() : ''))
          .filter((/** @type {string} */ p) => p && fs.existsSync(p));
        const vaultPath = typeof config?.vaultPath === 'string' ? config.vaultPath.trim() : '';
        return {existe: true, config, vault_existe: Boolean(vaultPath && fs.existsSync(vaultPath)), caminhos_cursos_existentes: caminhos};
      }
      case 'casca_config_gravar': {
        if (controle.falharConfigGravar) throw Error('falha sintética ao gravar a configuração');
        const valor = JSON.parse(args.configJson);
        const textoAntigo = lerTexto('config.json');
        /** @type {any} */
        let raw = null;
        try { raw = textoAntigo === null ? null : JSON.parse(textoAntigo); } catch { raw = null; }
        const merged = mesclarExtrasConfigAdocao(raw, valor);
        controle.gravacoesConfig += 1;
        fs.writeFileSync(path.join(dirCasca, 'config.json'), JSON.stringify(merged, null, 2));
        return merged;
      }
      case 'casca_cursos_descobrir': return {cursos: [], erro: ''};
      case 'casca_gravar_estado': {
        controle.gravacoesEstado += 1;
        fs.writeFileSync(path.join(dirCasca, 'estado.json'), String(args.estadoJson ?? '{}'));
        return null;
      }
      case 'casca_estudo_ler': {
        const nome = String(args.nome || '');
        if (!['pdf-notes.json', 'review.json', 'review-schedule.json', 'study-stats.json', 'cards.json', 'activities.json', 'tutor-sessoes.json', 'chat-library.json', 'activity-state.json', 'exam-rounds.json'].includes(nome)) {
          throw Error(`casca_estudo: recebido nome ${JSON.stringify(nome)}.`);
        }
        const caminho = path.join(dirCasca, 'estudo', nome);
        try {
          const st = fs.lstatSync(caminho);
          if (nome === 'pdf-notes.json' && st.isSymbolicLink()) throw Error('casca_estudo_ler: pdf-notes.json é um link simbólico.');
          return fs.readFileSync(caminho, 'utf8');
        } catch (erro) {
          if (/** @type {any} */ (erro)?.code === 'ENOENT') return null;
          throw erro;
        }
      }
      case 'casca_estudo_gravar': {
        const nome = String(args.nome || '');
        const caminho = path.join(dirCasca, 'estudo', nome);
        JSON.parse(String(args.texto ?? ''));
        controle.gravacoesEstudo += 1;
        fs.mkdirSync(path.dirname(caminho), {recursive: true});
        fs.writeFileSync(caminho, String(args.texto ?? ''));
        return null;
      }
      case 'casca_estudo_quarentenar': return null;
      case 'casca_bookmarks_ler': {
        const texto = lerTexto('bookmarks.json');
        if (texto === null) return {};
        try { const valor = JSON.parse(texto); return valor && typeof valor === 'object' && !Array.isArray(valor) ? valor : {}; } catch { return {}; }
      }
      case 'casca_bookmarks_gravar': {
        const valor = JSON.parse(String(args.store_json ?? '{}'));
        fs.writeFileSync(path.join(dirCasca, 'bookmarks.json'), JSON.stringify(valor, null, 2));
        return valor;
      }
      case 'casca_retomada_ler': {
        const texto = lerTexto('resume.json');
        if (texto === null) return null;
        try {
          const mapa = JSON.parse(texto);
          if (!mapa || typeof mapa !== 'object' || Array.isArray(mapa)) return null;
          const registro = mapa[String(args.cursoId ?? '')];
          return registro && typeof registro === 'object' ? registro : null;
        } catch { return null; }
      }
      case 'casca_conversa_ler': {
        const nome = String(args.nome || '');
        if (!CONVERSA_NOME_RE.test(nome.replace(/\.turn$/, ''))) {
          throw Error(`casca_conversa: recebido nome ${JSON.stringify(nome)}; esperado (opencode|claude)-<uuid>.json.`);
        }
        const caminho = path.join(dirCasca, 'conversations', nome);
        try {
          const st = fs.lstatSync(caminho);
          if (st.isSymbolicLink()) throw Error('casca_conversa_ler: link simbólico.');
          return fs.readFileSync(caminho, 'utf8');
        } catch (erro) {
          if (/** @type {any} */ (erro)?.code === 'ENOENT') return null;
          throw erro;
        }
      }
      case 'casca_conversa_anexo_gravar': {
        const nome = String(args.nome || '');
        const anexo = String(args.anexo || '');
        const casa = CONVERSA_NOME_RE.exec(nome);
        if (!casa) {
          throw Error(`casca_conversa_anexo_gravar: recebido nome ${JSON.stringify(nome)}; esperado (opencode|claude)-<uuid>.json.`);
        }
        if (!ANEXO_ADOCAO_RE.test(anexo)) {
          throw Error(`casca_conversa_anexo_gravar: recebido anexo ${JSON.stringify(anexo)}; esperado <sha256 64 hex>.<ext 1..8 [a-z0-9]>.`);
        }
        const bytes = Buffer.from(String(args.base64 ?? ''), 'base64');
        if (!bytes.length || bytes.length > MAX_ANEXO_ADOCAO_BYTES) {
          throw Error(`casca_conversa_anexo_gravar: recebido ${bytes.length} bytes em ${JSON.stringify(anexo)}; esperado 1..=${MAX_ANEXO_ADOCAO_BYTES} bytes.`);
        }
        const hash = crypto.createHash('sha256').update(bytes).digest('hex');
        if (anexo.split('.')[0] !== hash) {
          throw Error(`casca_conversa_anexo_gravar: recebido anexo ${JSON.stringify(anexo)}; esperado ${hash}.<ext> (nome endereçado por conteúdo).`);
        }
        const id = nome.slice(0, -'.json'.length);
        const pasta = path.join(dirCasca, 'conversations', 'attachments', id);
        fs.mkdirSync(pasta, {recursive: true});
        const alvo = path.join(pasta, anexo);
        if (!fs.existsSync(alvo)) fs.writeFileSync(alvo, bytes);
        return alvo;
      }
      case 'casca_conversa_gravar': {
        const nome = String(args.nome || '');
        if (!CONVERSA_NOME_RE.test(nome.replace(/\.turn$/, ''))) {
          throw Error(`casca_conversa: recebido nome ${JSON.stringify(nome)}; esperado (opencode|claude)-<uuid>.json.`);
        }
        const texto = String(args.texto ?? '');
        JSON.parse(texto);
        const pasta = path.join(dirCasca, 'conversations');
        fs.mkdirSync(pasta, {recursive: true});
        const caminho = path.join(pasta, nome);
        fs.writeFileSync(caminho, texto);
        return caminho;
      }
      case 'casca_conversa_remover': {
        const nome = String(args.nome || '');
        if (!CONVERSA_NOME_RE.test(nome.replace(/\.turn$/, ''))) throw Error('casca_conversa_remover: nome inválido.');
        const pasta = path.join(dirCasca, 'conversations');
        const existia = fs.existsSync(path.join(pasta, nome));
        fs.rmSync(path.join(pasta, nome), {force: true});
        const id = nome.slice(0, -'.json'.length);
        const tinhaAnexos = fs.existsSync(path.join(pasta, 'attachments', id));
        fs.rmSync(path.join(pasta, 'attachments', id), {recursive: true, force: true});
        return {descriptor: existia, attachments: tinhaAnexos};
      }
      case 'casca_stat_simples': return host.estatistica(args.caminho);
      case 'casca_barra_modo': return 'system';
      case 'casca_desk_log':
        controle.logs.push({area: String(args.area || ''), level: String(args.level || ''), mensagem: String(args.mensagem || '')});
        return null;
      case 'casca_pending_ler': return {items: [], attachments: [], pdfs: [], held: false, live: false};
      case 'casca_listar_pdfs': return [];
      case 'casca_curso_pdfs_listar': return [];
      case 'casca_ggb_cache_ler': return '';
      case 'casca_ggb_guardados_ler': return [];
      case 'casca_xopp_canonico': return null;
      default: return undefined;
    }
  };
  return {invoke: invocar, host, estado, estadoPacote, controle};
}

/**
 * Sobe o shim real (`shim-boot.mjs`) com o invoke falso, como o teste de
 * descoberta no cofre; `sufixo` isola a instância no cache de módulos ESM.
 * @param {{sufixo: string, invoke: (comando: string, args?: any) => Promise<any>}} opcoes
 */
export async function subirShimAdocaoNode({sufixo, invoke}) {
  globalThis.__summaB7 = {nucleos, ajudantes};
  globalThis.window = globalThis;
  globalThis.location = /** @type {any} */ ({search: '?lang=pt-BR', href: 'http://tauri.localhost/?lang=pt-BR'});
  globalThis.__TAURI_INTERNALS__ = {invoke};
  await import(`../casca-real/shim-boot.mjs?adocao-pacote-${sufixo}`);
  /* O shim define `desk.then`: devolver o próprio desk numa função async o
     trataria como thenable e a promessa nunca resolveria. */
  return {desk: /** @type {any} */ (globalThis.window).desk};
}
