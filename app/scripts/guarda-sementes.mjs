// @ts-check
/* Guarda de sementes (regra do Duet 16/12 20:38, item 3; regras-comuns
   "Prova sem semente"): função/const de semente fora do módulo travado
   compartilhado só passa se estiver nos arquivos listados explicitamente em
   `scripts/estado-travado/MODULO.txt` (diretório único do módulo; ponto de
   entrada legado `scripts/semente-estado-travado.mjs` também é aceito) ou na
   allowlist explícita versionada (`scripts/guarda-sementes-allowlist.json`,
   cada entrada com caminho, símbolo, motivo e dono) e essa allowlist só
   pode encolher: toda chave precisa existir na referência versionada
   (`scripts/guarda-sementes-referencia.txt`, linhas `caminho::simbolo`),
   que por sua vez não pode ganhar linha em relação a
   `origin/main` quando o ref/arquivo existem nele (checkout
   raso do CI pula a comparação); a lista `scripts/estado-travado/MODULO.txt`
   segue o mesmo teto contra `origin/main`. Caminhos
   normalizam `\` -> `/` e CRLF.

   Definição verificável de função de semente, no escopo `scripts/`,
   `casca-real/*.mjs` e `src-tauri/src/` (o módulo travado é o único lugar
   permitido; `tests/` e `casca-real/src` ficam fora do escopo):
   - NOME: declaração de função ou const de objeto/array cujo identificador
     contém `semear`, `semente` ou `seed` (sem diferenciar caixa) ou termina
     em `Semeado`/`Semeada`;
   - ESCRITA: função cujo corpo próprio chama primitiva de escrita cujos
     argumentos citam arquivo de dado de estudo (`review.json`,
     `review-schedule.json`, `pdf-notes.json`, `study-stats.json`,
     `cards.json`, `activities.json`, `tutor-sessoes.json`,
     `chat-library.json`), ou `desk.json`/`estado.json` quando o corpo
     também menciona `studyPlan`, ou cópia (`cpSync`/`cp`/`copyFileSync`/
     `fs::copy`) de `livros`/`virgem`/`template`/`seed_origem`/`semente`;
   - NÍVEL DO MÓDULO: escrita com os mesmos critérios fora de função
     declarada (bloco inline de semente).

   Uso: `node scripts/guarda-sementes.mjs [raiz]` (raiz padrão: pasta
   `app`). Sai 0 com tudo no módulo/allowlist; sai 1 nomeando
   `arquivo:linha`, o símbolo e o que fazer. */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {REF_BASE, chaveDe, conferirEncolhimento, conferirEncolhimentoDeLista, conferirTeto, lerReferencia, normalizarCaminho} from './guarda-sementes-referencia.mjs';

const DIRETORIO_MODULO = 'scripts/estado-travado';
const ARQUIVO_LISTA_MODULO = 'scripts/estado-travado/MODULO.txt';
const MODULO_ENTRADA = 'scripts/semente-estado-travado.mjs';
const ARQUIVO_ALLOWLIST = 'scripts/guarda-sementes-allowlist.json';
const SIMBOLO_NIVEL_MODULO = '(nível do módulo)';
const RAIZ_PADRAO = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const NOME_SEMENTE = /semear|semente|seed|semeado|semeada/i;
const DADOS_ESTUDO = ['review.json', 'review-schedule.json', 'pdf-notes.json', 'study-stats.json',
  'cards.json', 'activities.json', 'tutor-sessoes.json', 'chat-library.json'];
const ESCRITAS_JS = new RegExp(`\\b(?:writeFileSync|writeFile|appendFileSync|appendFile|copyFileSync|cpSync|`
  + `createWriteStream|renameSync|gravarJson|gravarArquivo|gravar|escreverJson|escreverArquivo|salvarJson|`
  + `gravarStore|gravarStoreCartao|gravarStoreStats|invoke)\\s*\\(`, 'g');
const ESCRITAS_RS = /\b(?:fs::write|write_str|write_all|fs::copy|File::create)\s*\(/g;
const PRIMITIVA_COPIA = /^(?:cpSync|cp|copyFileSync|fs::copy)$/;
const COPIA_DE_ESTADO = /livros|virgem|template|seed_origem|semente/i;

/** Posições de início de linha para converter índice em linha 1-based. @param {string} texto */
function mapaDeLinhas(texto) {
  const inicios = [0];
  for (let i = 0; i < texto.length; i++) if (texto[i] === '\n') inicios.push(i + 1);
  return inicios;
}

/** @param {number[]} inicios @param {number} indice */
function linhaDe(inicios, indice) {
  let baixo = 0;
  let alto = inicios.length - 1;
  while (baixo < alto) {
    const meio = (baixo + alto + 1) >> 1;
    if (inicios[meio] <= indice) baixo = meio;
    else alto = meio - 1;
  }
  return baixo + 1;
}

/** Troca comentários e literais de texto por espaços (mesmo comprimento), para achar estrutura. @param {string} texto */
function mascararJs(texto) {
  const out = texto.split('');
  const n = texto.length;
  let i = 0;
  while (i < n) {
    const c = texto[i];
    const p = texto[i + 1];
    if (c === '/' && p === '/') {
      while (i < n && texto[i] !== '\n') { out[i] = ' '; i++; }
      continue;
    }
    if (c === '/' && p === '*') {
      out[i] = ' '; out[i + 1] = ' '; i += 2;
      while (i < n && !(texto[i] === '*' && texto[i + 1] === '/')) { if (texto[i] !== '\n') out[i] = ' '; i++; }
      if (i < n) { out[i] = ' '; out[i + 1] = ' '; i += 2; }
      continue;
    }
    if (c === '/' && regexLiteral(texto, i)) {
      out[i] = ' '; i++;
      let emClasse = false;
      while (i < n) {
        if (texto[i] === '\\') { out[i] = ' '; out[i + 1] = ' '; i += 2; continue; }
        if (texto[i] === '[') emClasse = true;
        else if (texto[i] === ']') emClasse = false;
        else if (texto[i] === '/' && !emClasse) { out[i] = ' '; i++; break; }
        if (texto[i] !== '\n') out[i] = ' ';
        i++;
      }
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      const q = c; out[i] = ' '; i++;
      while (i < n) {
        if (texto[i] === '\\') { out[i] = ' '; out[i + 1] = ' '; i += 2; continue; }
        if (texto[i] === q) { out[i] = ' '; i++; break; }
        if (texto[i] !== '\n') out[i] = ' ';
        i++;
      }
      continue;
    }
    i++;
  }
  return out.join('');
}

/** `/` inicia literal de regex quando o token anterior não é valor. @param {string} texto @param {number} i */
function regexLiteral(texto, i) {
  let j = i - 1;
  while (j >= 0 && /\s/.test(texto[j])) j--;
  if (j < 0) return true;
  if ('=(,:[!&|?{};+-*%<>~^'.includes(texto[j])) return true;
  const antes = texto.slice(Math.max(0, j - 8), j + 1);
  return /\b(?:return|typeof|case|in|of|else|do)$/.test(antes);
}

/** @param {string} texto */
function mascararRs(texto) {
  const out = texto.split('');
  const n = texto.length;
  let i = 0;
  while (i < n) {
    const c = texto[i];
    const p = texto[i + 1];
    if (c === '/' && p === '/') {
      while (i < n && texto[i] !== '\n') { out[i] = ' '; i++; }
      continue;
    }
    if (c === '/' && p === '*') {
      out[i] = ' '; out[i + 1] = ' '; i += 2;
      while (i < n && !(texto[i] === '*' && texto[i + 1] === '/')) { if (texto[i] !== '\n') out[i] = ' '; i++; }
      if (i < n) { out[i] = ' '; out[i + 1] = ' '; i += 2; }
      continue;
    }
    if (c === 'r' && (p === '"' || p === '#') && /^(?:r#*)"/.test(texto.slice(i, i + 8))) {
      const m = /^(?:r#*)"/.exec(texto.slice(i, i + 8));
      const abertos = m ? m[0].length : 1;
      const hashes = abertos - 2;
      for (let k = 0; k < abertos; k++) out[i + k] = ' ';
      i += abertos;
      const fecha = `"${'#'.repeat(hashes)}`;
      while (i < n && !texto.startsWith(fecha, i)) { if (texto[i] !== '\n') out[i] = ' '; i++; }
      for (let k = 0; k < fecha.length && i < n; k++) { out[i] = ' '; i++; }
      continue;
    }
    if (c === '"') {
      out[i] = ' '; i++;
      while (i < n) {
        if (texto[i] === '\\') { out[i] = ' '; out[i + 1] = ' '; i += 2; continue; }
        if (texto[i] === '"') { out[i] = ' '; i++; break; }
        if (texto[i] !== '\n') out[i] = ' ';
        i++;
      }
      continue;
    }
    if (c === "'") {
      const m = /^'(?:\\.|[^'\\])'/.exec(texto.slice(i));
      if (m) { for (let k = 0; k < m[0].length; k++) out[i + k] = ' '; i += m[0].length; continue; }
    }
    i++;
  }
  return out.join('');
}

/** @param {string} masc @param {number} abre */
function fimBloco(masc, abre) {
  let prof = 0;
  for (let i = abre; i < masc.length; i++) {
    if (masc[i] === '{') prof++;
    else if (masc[i] === '}') { prof--; if (prof === 0) return i; }
  }
  return masc.length - 1;
}

/** @typedef {{nome: string, indice: number, fim: number, tipo: 'funcao' | 'const'}} Declaracao */

/** @param {string} texto @param {string} masc @returns {Declaracao[]} */
function declaracoesJs(texto, masc) {
  const decls = [];
  const reFn = /\bfunction\s*\*?\s*([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\{/g;
  let m;
  while ((m = reFn.exec(masc))) {
    decls.push({nome: m[1], indice: m.index, fim: fimBloco(masc, m.index + m[0].length - 1), tipo: 'funcao'});
  }
  const reArrow = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>\s*\{/g;
  while ((m = reArrow.exec(masc))) {
    decls.push({nome: m[1], indice: m.index, fim: fimBloco(masc, m.index + m[0].length - 1), tipo: 'funcao'});
  }
  const reConstFn = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?function\b[^{]*\{/g;
  while ((m = reConstFn.exec(masc))) {
    decls.push({nome: m[1], indice: m.index, fim: fimBloco(masc, m.index + m[0].length - 1), tipo: 'funcao'});
  }
  const reConstDados = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*[{[]/g;
  while ((m = reConstDados.exec(masc))) {
    decls.push({nome: m[1], indice: m.index, fim: m.index + m[0].length - 1, tipo: 'const'});
  }
  return decls;
}

/** @param {string} masc @returns {Declaracao[]} */
function declaracoesRs(masc) {
  const decls = [];
  const reFn = /\bfn\s+([A-Za-z_]\w*)\s*(?:<[^>]*>)?\s*\(/g;
  let m;
  while ((m = reFn.exec(masc))) {
    let i = m.index + m[0].length;
    let prof = 1;
    while (i < masc.length && prof > 0) {
      if (masc[i] === '(') prof++;
      else if (masc[i] === ')') prof--;
      i++;
    }
    while (i < masc.length && masc[i] !== '{' && masc[i] !== ';') i++;
    if (masc[i] !== '{') continue;
    decls.push({nome: m[1], indice: m.index, fim: fimBloco(masc, i), tipo: 'funcao'});
  }
  return decls;
}

/** Chamadas de escrita (primitiva + argumentos extraídos do texto original); `pular` descarta índices. @param {string} orig @param {string} masc @param {RegExp} re @param {Uint8Array | null} pular */
function chamadasDeEscrita(orig, masc, re, pular = null) {
  const res = [];
  re.lastIndex = 0;
  let m;
  while ((m = re.exec(masc))) {
    if (pular && pular[m.index]) continue;
    const abre = m.index + m[0].length - 1;
    let prof = 0;
    let i = abre;
    while (i < orig.length) {
      const c = orig[i];
      if (c === "'" || c === '"' || c === '`') {
        const q = c; i++;
        while (i < orig.length) {
          if (orig[i] === '\\') { i += 2; continue; }
          if (orig[i] === q) { i++; break; }
          i++;
        }
        continue;
      }
      if (c === '(') prof++;
      else if (c === ')') { prof--; if (prof === 0) { i++; break; } }
      i++;
    }
    const nome = m[0].replace(/\s*\($/, '');
    const args = orig.slice(abre, i);
    if (nome === 'invoke' && !args.includes('casca_estudo_gravar')) continue;
    res.push({indice: m.index, nome, args});
  }
  return res;
}

/** Motivos de escrita de semente presentes nas chamadas. @param {{nome: string, args: string}[]} chamadas @param {string} corpoOrig */
function motivosDeEscrita(chamadas, corpoOrig) {
  const motivos = new Set();
  const temPlano = /studyPlan|study_plan/.test(corpoOrig);
  for (const c of chamadas) {
    for (const dado of DADOS_ESTUDO) if (c.args.includes(dado)) motivos.add(`escrita de ${dado}`);
    if (temPlano && (c.args.includes('desk.json') || c.args.includes('estado.json'))) motivos.add('escrita de desk/estado com studyPlan');
    if (PRIMITIVA_COPIA.test(c.nome) && COPIA_DE_ESTADO.test(c.args)) motivos.add('cópia de estado semente (livros/virgem/template)');
  }
  return [...motivos];
}

/** @typedef {{caminho: string, linha: number, simbolo: string, motivos: string[]}} Achado */

/** @param {string} arquivo @param {string} rel @param {Set<string>} permitidosModulo @returns {{achados: Achado[], declaracoes: number}} */
function varrerArquivo(arquivo, rel, permitidosModulo) {
  const texto = fs.readFileSync(arquivo, 'utf8').replace(/\r\n/g, '\n');
  const inicios = mapaDeLinhas(texto);
  const rs = arquivo.endsWith('.rs');
  const masc = rs ? mascararRs(texto) : mascararJs(texto);
  const decls = rs ? declaracoesRs(masc) : declaracoesJs(texto, masc);
  const reEscrita = rs ? ESCRITAS_RS : ESCRITAS_JS;
  const permitido = permitidosModulo.has(rel) || rel === MODULO_ENTRADA;
  const achados = [];
  const coberto = new Uint8Array(texto.length);
  for (const d of decls) {
    const motivos = [];
    if (NOME_SEMENTE.test(d.nome)) motivos.push('nome de semente');
    if (d.tipo === 'funcao') {
      const filhos = decls.filter((o) => o !== d && o.indice > d.indice && o.fim <= d.fim);
      const trechos = [];
      let cursor = d.indice;
      for (const f of filhos.sort((a, b) => a.indice - b.indice)) {
        if (f.indice > cursor) trechos.push([cursor, f.indice]);
        cursor = Math.max(cursor, f.fim + 1);
      }
      if (cursor <= d.fim) trechos.push([cursor, d.fim + 1]);
      const corpoOrig = trechos.map(([a, b]) => texto.slice(a, b)).join('\n');
      const corpoMasc = trechos.map(([a, b]) => masc.slice(a, b)).join('\n');
      motivos.push(...motivosDeEscrita(chamadasDeEscrita(corpoOrig, corpoMasc, reEscrita), corpoOrig));
    }
    coberto.fill(1, d.indice, d.fim + 1);
    if (!motivos.length || permitido) continue;
    achados.push({caminho: rel, linha: linhaDe(inicios, d.indice), simbolo: d.nome, motivos});
  }
  if (!permitido) {
    const chamadasFora = chamadasDeEscrita(texto, masc, reEscrita, coberto);
    const motivos = motivosDeEscrita(chamadasFora, texto);
    if (motivos.length) {
      achados.push({caminho: rel, linha: linhaDe(inicios, chamadasFora[0].indice), simbolo: SIMBOLO_NIVEL_MODULO, motivos});
    }
  }
  return {achados, declaracoes: decls.length};
}

/** @param {string} raiz @returns {string[]} arquivos do escopo, ordenados */
function coletarArquivos(raiz) {
  const arquivos = [];
  const listar = (dir, filtro, recursivo) => {
    if (!fs.existsSync(dir)) return;
    for (const entrada of fs.readdirSync(dir, {withFileTypes: true})) {
      const abs = path.join(dir, entrada.name);
      if (entrada.isDirectory()) {
        if (recursivo) listar(abs, filtro, recursivo);
      } else if (entrada.isFile() && filtro(abs)) arquivos.push(abs);
    }
  };
  listar(path.join(raiz, 'scripts'), (f) => /\.(mjs|js|cjs)$/.test(f), true);
  listar(path.join(raiz, 'casca-real'), (f) => /\.mjs$/.test(f), false);
  listar(path.join(raiz, 'src-tauri', 'src'), (f) => f.endsWith('.rs'), true);
  return arquivos.sort();
}

/** @typedef {{caminho: string, simbolo: string, motivo: string, dono: string}} EntradaAllowlist */

/** @param {string} raiz @returns {{entradas: EntradaAllowlist[], erros: string[]}} */
function lerAllowlist(raiz) {
  const arquivo = path.join(raiz, ...ARQUIVO_ALLOWLIST.split('/'));
  if (!fs.existsSync(arquivo)) return {entradas: [], erros: []};
  let bruto;
  try {
    bruto = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  } catch (erro) {
    return {entradas: [], erros: [`${ARQUIVO_ALLOWLIST}: JSON inválido (${String(erro)})`]};
  }
  const erros = [];
  if (!bruto || typeof bruto !== 'object' || bruto.versao !== 1 || !Array.isArray(bruto.entradas)) {
    return {entradas: [], erros: [`${ARQUIVO_ALLOWLIST}: esperado {versao: 1, entradas: [...]}`]};
  }
  const entradas = [];
  const vistos = new Set();
  for (const [indice, item] of bruto.entradas.entries()) {
    const rotulo = `${ARQUIVO_ALLOWLIST} entradas[${indice}]`;
    if (!item || typeof item !== 'object') { erros.push(`${rotulo}: esperado objeto {caminho, simbolo, motivo, dono}`); continue; }
    const faltando = ['caminho', 'simbolo', 'motivo', 'dono'].filter((campo) => typeof item[campo] !== 'string' || item[campo].trim() === '');
    if (faltando.length) { erros.push(`${rotulo}: campo(s) vazio(s) ou ausente(s): ${faltando.join(', ')}`); continue; }
    const caminho = normalizarCaminho(item.caminho);
    const chave = chaveDe(caminho, item.simbolo);
    if (vistos.has(chave)) { erros.push(`${rotulo}: entrada duplicada para ${caminho} ${item.simbolo}`); continue; }
    vistos.add(chave);
    entradas.push({caminho, simbolo: item.simbolo, motivo: item.motivo, dono: item.dono});
  }
  return {entradas, erros};
}

/** @param {string} bruta @returns {string} */
function normalizarLinhaModulo(bruta) {
  const linha = bruta.trim();
  if (!linha || linha.startsWith('#')) return '';
  return normalizarCaminho(linha);
}

/** @param {string} texto @returns {string[]} */
function extrairLinhasModulo(texto) {
  return texto.replace(/\r\n/g, '\n').split('\n').map(normalizarLinhaModulo).filter(Boolean);
}

/** @param {string} raiz @returns {{arquivos: Set<string>, erros: string[]}} */
function lerModulo(raiz) {
  const dir = path.join(raiz, ...DIRETORIO_MODULO.split('/'));
  const arquivoLista = path.join(raiz, ...ARQUIVO_LISTA_MODULO.split('/'));
  const erros = [];
  const arquivos = new Set();
  if (!fs.existsSync(arquivoLista)) {
    if (fs.existsSync(dir)) {
      erros.push(`${ARQUIVO_LISTA_MODULO}: arquivo ausente; esperado lista explícita de arquivos do módulo no formato scripts/estado-travado/<arquivo> (um por linha).`);
    }
    return {arquivos, erros};
  }
  const linhas = fs.readFileSync(arquivoLista, 'utf8').replace(/\r\n/g, '\n').split('\n');
  const vistos = new Set();
  for (const [indice, bruta] of linhas.entries()) {
    const normal = normalizarLinhaModulo(bruta);
    if (!normal) continue;
    const linha = bruta.trim();
    const rotulo = `${ARQUIVO_LISTA_MODULO}:${indice + 1}`;
    const valido = /^scripts\/estado-travado\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(normal)
      && normal !== ARQUIVO_LISTA_MODULO && !normal.endsWith('/MODULO.txt');
    if (!valido) {
      erros.push(`${rotulo}: linha inválida "${linha}"; esperado caminho de arquivo do módulo em ${DIRETORIO_MODULO}/ no formato scripts/estado-travado/<arquivo> (um por linha, sem subpasta).`);
      continue;
    }
    if (vistos.has(normal)) {
      erros.push(`${rotulo}: caminho duplicado "${normal}"; esperado uma linha por arquivo em ${ARQUIVO_LISTA_MODULO}.`);
      continue;
    }
    vistos.add(normal);
    arquivos.add(normal);
  }
  for (const rel of arquivos) {
    if (!fs.existsSync(path.join(raiz, ...rel.split('/')))) {
      erros.push(`${rel}: listado em ${ARQUIVO_LISTA_MODULO} mas ausente; recebido ausente; esperado arquivo existente em ${DIRETORIO_MODULO}/.`);
    }
  }
  if (fs.existsSync(dir)) {
    const encontrados = [];
    const listar = (atual) => {
      for (const entrada of fs.readdirSync(atual, {withFileTypes: true})) {
        const abs = path.join(atual, entrada.name);
        if (entrada.isDirectory()) listar(abs);
        else if (entrada.isFile()) encontrados.push(abs);
      }
    };
    listar(dir);
    for (const abs of encontrados.sort()) {
      const rel = normalizarCaminho(path.relative(raiz, abs));
      if (rel === ARQUIVO_LISTA_MODULO || arquivos.has(rel)) continue;
      erros.push(`${rel}: arquivo no diretório do módulo fora da lista ${ARQUIVO_LISTA_MODULO}; recebido ${rel}; esperado um caminho listado em ${ARQUIVO_LISTA_MODULO} (acrescentar arquivo exige editar explicitamente a lista).`);
    }
  }
  return {arquivos, erros};
}

/** @param {string} raiz @returns {number} código de saída */
function executar(raiz) {
  const arquivos = coletarArquivos(raiz);
  const modulo = lerModulo(raiz);
  const achados = [];
  let declaracoesModulo = 0;
  for (const arquivo of arquivos) {
    const rel = normalizarCaminho(path.relative(raiz, arquivo));
    const {achados: doArquivo, declaracoes} = varrerArquivo(arquivo, rel, modulo.arquivos);
    if (modulo.arquivos.has(rel) || rel === MODULO_ENTRADA) declaracoesModulo += declaracoes;
    achados.push(...doArquivo);
  }
  const {entradas, erros: errosAllowlist} = lerAllowlist(raiz);
  const referencia = lerReferencia(raiz);
  const errosModulo = [...modulo.erros, ...conferirEncolhimentoDeLista(raiz, {
    arquivo: ARQUIVO_LISTA_MODULO,
    linhasAtuais: [...modulo.arquivos],
    lerBase: extrairLinhasModulo,
    mensagem: (linha) => `${ARQUIVO_LISTA_MODULO}: lista do módulo ganhou linha "${linha}" em relação a ${REF_BASE}; `
      + `recebido ${linha}; esperado somente remover linhas da lista ou edição explícita no ref (formato scripts/estado-travado/<arquivo>, uma por linha).`,
  })];
  const erros = [...errosAllowlist, ...referencia.erros, ...errosModulo, ...conferirTeto(entradas, referencia.chaves),
    ...conferirEncolhimento(raiz, [...referencia.chaves])];
  const permitidos = new Map(entradas.map((e) => [chaveDe(e.caminho, e.simbolo), e]));
  const usados = new Set();
  const foraDaAllowlist = [];
  for (const a of achados) {
    const chave = chaveDe(a.caminho, a.simbolo);
    if (permitidos.has(chave)) { usados.add(chave); continue; }
    foraDaAllowlist.push(a);
  }
  const orfas = entradas.filter((e) => !usados.has(chaveDe(e.caminho, e.simbolo)));
  for (const erro of erros) console.error(erro);
  for (const a of foraDaAllowlist) {
    console.error(`${a.caminho}:${a.linha}: ${a.simbolo} é semente (${a.motivos.join('; ')}) fora do módulo travado (${ARQUIVO_LISTA_MODULO}); `
      + `mova ao módulo travado ou justifique em ${ARQUIVO_ALLOWLIST} (caminho, símbolo, motivo, dono).`);
  }
  for (const o of orfas) {
    console.error(`${ARQUIVO_ALLOWLIST}: entrada órfã ${o.caminho} ${o.simbolo} (não há semente correspondente fora do módulo); remova ou corrija.`);
  }
  if (foraDaAllowlist.length || orfas.length || erros.length) {
    console.error(`guarda-sementes: ${foraDaAllowlist.length} semente(s) fora do módulo travado, ${orfas.length} entrada(s) órfã(s), ${erros.length} erro(s) de allowlist/módulo.`);
    return 1;
  }
  console.log(`guarda-sementes: ok — nenhuma semente fora de ${MODULO_ENTRADA} nem de ${ARQUIVO_LISTA_MODULO}; `
    + `${entradas.length} entrada(s) na allowlist conferem; ${declaracoesModulo} declarações no módulo travado.`);
  return 0;
}

const RAIZ = process.argv[2] ? path.resolve(process.argv[2]) : RAIZ_PADRAO;
process.exitCode = executar(RAIZ);
