// @ts-check
/* Prova de paridade da descoberta de matérias no cofre contra o `courses.cjs`
   REAL da 1.5.3 (extraído para uma pasta temporária):
     - 1.5.3: `discoverCourses`/`mergeCourses` de `desk/courses.cjs:25-52,147-173`;
     - porte: `descobrirCursosConfig` + `cursosVisiveisConfig` de
       `casca-real/config-shim.mjs` sobre a mesma resposta sintética do comando
       Rust `casca_cursos_descobrir` (o adaptador abaixo replica o contrato do
       comando; o Rust de verdade tem testes próprios em `src-tauri/src/config.rs`).
   Cobre: pasta com/sem `_state.md`, arquivo no lugar de pasta, symlink válido
   e quebrado, `Courses` ausente/arquivo/sem permissão, rótulo padrão, rótulo da
   config, oculta por id e por caminho, caixa diferente (darwin/win32 × linux),
   matéria na config e descoberta ao mesmo tempo. Só cofre sintético em pasta
   temporária; nada é escrito no cofre; a pasta temporária é apagada no fim.

   Uso: node scripts/provar-materias-descoberta-cofre.mjs <pasta-extraida-da-1.5.3>
   extraia com: git -C ~/Developer/summa archive v1.5.3 desk | tar -x -C <tmp>
*/
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {descobrirCursosConfig, cursosVisiveisConfig} from '../casca-real/config-shim.mjs';

const dir153 = process.argv[2];
if (!dir153) {
  console.error('uso: node scripts/provar-materias-descoberta-cofre.mjs <pasta-extraida-da-1.5.3>');
  process.exit(2);
}
const caminhoCourses = path.resolve(dir153, 'desk', 'courses.cjs');
if (!fs.existsSync(caminhoCourses)) {
  console.error(`1.5.3 não encontrada em ${caminhoCourses} (extraia com: git -C ~/Developer/summa archive v1.5.3 desk | tar -x -C <tmp>)`);
  process.exit(2);
}
const require153 = createRequire(import.meta.url);
const courses153 = require153(caminhoCourses);
const {discoverCourses, mergeCourses} = courses153;

/** O contrato do comando Rust `casca_cursos_descobrir` (só leitura). */
function descobrirComando(vault) {
  const vazio = {cursos: [], erro: ''};
  if (!vault || typeof vault !== 'string' || !vault.trim()) return vazio;
  const root = path.join(vault.trim(), 'Courses');
  if (!fs.existsSync(root)) return vazio;
  let entradas;
  try {
    entradas = fs.readdirSync(root);
  } catch (erro) {
    return {cursos: [], erro: String(/** @type {any} */ (erro)?.code || 'erro')};
  }
  const cursos = entradas.filter((nome) => {
    const pasta = path.join(root, nome);
    try {
      if (!fs.statSync(pasta).isDirectory()) return false;
    } catch {
      return false;
    }
    return fs.existsSync(path.join(pasta, '_state.md'));
  });
  return {cursos, erro: ''};
}

function rotulosDaConfig(config) {
  const labels = {};
  for (const c of config?.courses || []) if (c?.id && c.name) labels[c.id] = c.name;
  return labels;
}

function semExtras(lista) {
  return lista.map((curso) => ({id: curso.id, name: curso.name, path: curso.path}));
}

function retrato(raiz) {
  /** @type {Record<string, string>} */
  const mapa = {};
  const andar = (dir, prefixo) => {
    let entradas;
    try {
      entradas = fs.readdirSync(dir, {withFileTypes: true});
    } catch (erro) {
      mapa[`${prefixo}:ilegivel`] = String(/** @type {any} */ (erro)?.code || 'erro');
      return;
    }
    for (const entrada of entradas.sort((a, b) => a.name.localeCompare(b.name))) {
      const cheio = path.join(dir, entrada.name);
      const rel = path.relative(raiz, cheio);
      if (entrada.isSymbolicLink()) {
        mapa[rel] = `link:${fs.readlinkSync(cheio)}`;
      } else if (entrada.isDirectory()) {
        mapa[`${rel}/`] = 'dir';
        andar(cheio, rel);
      } else {
        mapa[rel] = `file:${fs.readFileSync(cheio, 'utf8')}`;
      }
    }
  };
  andar(raiz, raiz);
  return mapa;
}

const raizTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-paridade-descoberta-'));
let proximo = 0;
function novoCofre() {
  proximo += 1;
  const vault = path.join(raizTmp, `vault-${proximo}`);
  fs.mkdirSync(path.join(vault, 'Courses'), {recursive: true});
  return vault;
}
function materia(vault, nome, estado = `---\ncourse: ${nome}\n---\n`) {
  const pasta = path.join(vault, 'Courses', nome);
  fs.mkdirSync(pasta, {recursive: true});
  if (estado !== null) fs.writeFileSync(path.join(pasta, '_state.md'), estado);
  return pasta;
}

const resultados = [];
function compararCaso(nome, vault, config, platform = process.platform, {compararCaminhos = true} = {}) {
  const antes = fs.existsSync(vault) ? retrato(vault) : {};
  const logs153 = [];
  const logsPorte = [];
  const merged153 = semExtras(mergeCourses(config, (area, linha) => logs153.push([area, linha]), platform));
  const descoberta = descobrirComando(vault);
  const descobertosPorte = descobrirCursosConfig(config, descoberta, (area, linha) => logsPorte.push([area, linha]), platform);
  const mergedPorte = semExtras(cursosVisiveisConfig(config, platform, descobertosPorte, (caminho) => fs.existsSync(caminho)));
  const comparar = (a, b) => compararCaminhos ? a : a.map(({id, name}) => ({id, name}));
  const igualMerged = JSON.stringify(comparar(merged153, mergedPorte)) === JSON.stringify(comparar(mergedPorte, merged153));
  const igualLogs = JSON.stringify(logs153) === JSON.stringify(logsPorte);
  const desc153 = semExtras(discoverCourses(vault, rotulosDaConfig(config), () => {}));
  const igualDescoberta = JSON.stringify(comparar(desc153, descobertosPorte)) === JSON.stringify(comparar(descobertosPorte, desc153));
  const depois = fs.existsSync(vault) ? retrato(vault) : {};
  const cofreIntacto = JSON.stringify(antes) === JSON.stringify(depois);
  const igual = igualMerged && igualLogs && igualDescoberta && cofreIntacto;
  assert.ok(igual, `${nome}: divergência 1.5.3×porte`);
  resultados.push({nome, igual, merged153, mergedPorte, logs153, logsPorte, desc153, descobertosPorte});
}

try {
  /* 1. Cofre com pastas elegíveis, pasta sem _state, arquivo e symlinks. */
  const v1 = novoCofre();
  materia(v1, 'Calculus I');
  materia(v1, 'Physics I');
  materia(v1, 'Sem Estado', null);
  fs.writeFileSync(path.join(v1, 'Courses', 'arquivo.txt'), 'não é pasta');
  let v1Links = '';
  if (process.platform !== 'win32') {
    const fora = path.join(raizTmp, 'fora-linkada');
    fs.mkdirSync(fora, {recursive: true});
    fs.writeFileSync(path.join(fora, '_state.md'), '---\ncourse: Linkada\n---\n');
    fs.symlinkSync(fora, path.join(v1, 'Courses', 'Linkada'));
    fs.symlinkSync(path.join(raizTmp, 'nao-existe'), path.join(v1, 'Courses', 'Quebrado'));
    const foraSem = path.join(raizTmp, 'fora-sem-estado');
    fs.mkdirSync(foraSem, {recursive: true});
    fs.symlinkSync(foraSem, path.join(v1, 'Courses', 'LinkSemEstado'));
    v1Links = ' + symlink válido/quebrado/sem estado';
  }
  compararCaso(`cofre básico (estado/sem _state/arquivo${v1Links})`, v1, {vaultPath: v1, courses: []});

  /* 2. Courses ausente. */
  const v2 = path.join(raizTmp, 'vault-ausente');
  fs.mkdirSync(v2, {recursive: true});
  compararCaso('Courses ausente', v2, {vaultPath: v2, courses: []});

  /* 3. Courses sendo arquivo. */
  const v3 = path.join(raizTmp, 'vault-courses-arquivo');
  fs.mkdirSync(v3, {recursive: true});
  fs.writeFileSync(path.join(v3, 'Courses'), 'arquivo no lugar da pasta');
  compararCaso('Courses como arquivo (ENOTDIR + log)', v3, {vaultPath: v3, courses: []});

  /* 4. Courses sem permissão de leitura (unix não-root). */
  if (process.platform !== 'win32') {
    const v4 = novoCofre();
    materia(v4, 'Calculus I');
    const courses4 = path.join(v4, 'Courses');
    fs.chmodSync(courses4, 0o000);
    try {
      compararCaso('Courses sem permissão (EACCES + log)', v4, {vaultPath: v4, courses: []});
    } finally {
      fs.chmodSync(courses4, 0o755);
    }
  }

  /* 5. Rótulos padrão (DEFAULT_LABELS) e caixa. */
  const v5 = novoCofre();
  for (const nome of ['Calculus I', 'Discrete Math', 'Physics I', 'Algorithms II', 'Matéria Sem Rótulo']) materia(v5, nome);
  compararCaso('rótulo padrão (DEFAULT_LABELS)', v5, {vaultPath: v5, courses: []});

  /* 6. Rótulo da config vence o padrão (mesmo com a pasta da config ausente). */
  const v6 = novoCofre();
  materia(v6, 'Calculus I');
  compararCaso('rótulo da config (por id, sem inventar)', v6, {
    vaultPath: v6,
    courses: [{id: 'Calculus I', name: 'Meu Cálculo', path: path.join(raizTmp, 'pasta-que-nao-existe')}],
  });

  /* 7. Matéria na config e descoberta ao mesmo tempo (não duplica). */
  const v7 = novoCofre();
  const pasta7 = materia(v7, 'Calculus I');
  compararCaso('matéria na config e descoberta ao mesmo tempo', v7, {
    vaultPath: v7,
    courses: [{id: 'Calculus I', name: 'Cálculo da Config', path: pasta7}],
  });

  /* 8. Oculta por id. */
  const v8 = novoCofre();
  materia(v8, 'Calculus I');
  compararCaso('oculta por id', v8, {
    vaultPath: v8, courses: [], hiddenCourses: [{id: 'Calculus I', path: ''}],
  });

  /* 9. Oculta por caminho. */
  const v9 = novoCofre();
  const pasta9 = materia(v9, 'Calculus I');
  compararCaso('oculta por caminho', v9, {
    vaultPath: v9, courses: [], hiddenCourses: [{id: 'outro-id', path: pasta9}],
  });

  /* 10. Caixa diferente: darwin/win32 dobram, linux casa exato. */
  const v10 = novoCofre();
  materia(v10, 'Calculus I');
  const ocultaCaixa = {vaultPath: v10, courses: [], hiddenCourses: [{id: 'calculus i', path: ''}]};
  for (const plataforma of ['darwin', 'win32', 'linux']) {
    const esperadoVazio = plataforma !== 'linux';
    compararCaso(`caixa diferente em ${plataforma} (oculta minúscula × Calculus I)`, v10, ocultaCaixa, plataforma, {
      compararCaminhos: plataforma !== 'win32' || process.platform === 'win32',
    });
    const ultimo = resultados[resultados.length - 1];
    assert.equal(ultimo.mergedPorte.length === 0, esperadoVazio, `${plataforma}: visibilidade por caixa`);
  }
  compararCaso('caixa visível em win32 (id/nome; separador é o do host simulado)', v10, {vaultPath: v10, courses: []}, 'win32', {compararCaminhos: false});

  console.log('caso | 1.5.3 | porte | igual');
  for (const r of resultados) {
    const fmt = (/** @type {any[]} */ lista) => lista.map((c) => `${c.id}${c.name && c.name !== c.id ? `(${c.name})` : ''}`).join(', ') || '[]';
    const logs = (/** @type {any[][]} */ lista) => lista.map(([a, l]) => `${a}:${l}`).join(' | ') || '—';
    console.log(`${r.nome} | ${fmt(r.merged153)} | ${fmt(r.mergedPorte)} | ${r.igual ? 'sim' : 'NÃO'}`);
    if (r.logs153.length || r.logsPorte.length) console.log(`  log 1.5.3: ${logs(r.logs153)}\n  log porte: ${logs(r.logsPorte)}`);
  }
  console.log(`\nTODOS IGUAIS: ${resultados.every((r) => r.igual)} (${resultados.length} casos); cofre intacto em todos.`);
} finally {
  fs.rmSync(raizTmp, {recursive: true, force: true});
}
