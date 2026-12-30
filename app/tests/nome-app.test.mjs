// @ts-check
/* Nome do app no bundle/menu (fatia nome-app): o `productName` é a
   promessa ao usuário de que o menu do macOS mostra "Summa" como a
   fiel 1.5.3, com o identifier intacto; a pasta de dados continua a
   própria do porte ("Summa Nativo", nunca a "Mesa de Estudos" da
   1.5.3 — provado no comportamento pelo teste Rust
   `pasta_sem_env_e_a_propria_ao_lado_da_153`); e nenhum script/harness/
   teste ativo volta a apontar para o bundle com o nome antigo.
   Docs históricos, RESULTADO-* e capturas ficam fora da varredura. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const RAIZ_TAURI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAIZ_REPO = path.resolve(RAIZ_TAURI, '..');

// Montado por partes para este próprio teste não casar na varredura.
const NOME_ANTIGO_DO_BUNDLE = ['Summa Nativo', 'Tauri'].join(' ');

/**
 * Arquivos de texto sob os diretórios ativos (scripts de prova,
 * harnesses e testes), sem node_modules.
 * @returns {string[]}
 */
function arquivosAtivos() {
  /** @type {string[]} */
  const arquivos = [];
  const varrer = (/** @type {string} */ dir) => {
    if (!fs.existsSync(dir)) return;
    for (const entrada of fs.readdirSync(dir, {withFileTypes: true})) {
      if (entrada.name === 'node_modules') continue;
      const caminho = path.join(dir, entrada.name);
      if (entrada.isDirectory()) varrer(caminho);
      else if (entrada.isFile()) arquivos.push(caminho);
    }
  };
  for (const sub of ['scripts', 'testes-janela', 'updater-teste', 'tests']) {
    varrer(path.join(RAIZ_TAURI, sub));
  }
  arquivos.push(path.join(RAIZ_REPO, '.github/workflows/app-testes.yml'));
  arquivos.push(path.join(RAIZ_TAURI, 'src-tauri/tauri.conf.json'));
  return arquivos.sort();
}

test('productName é "Summa" (nome do menu) e o identifier não é o de experimentos', () => {
  const config = JSON.parse(
    fs.readFileSync(path.join(RAIZ_TAURI, 'src-tauri/tauri.conf.json'), 'utf8'));
  assert.equal(config.productName, 'Summa',
    `productName recebido: ${JSON.stringify(config.productName)}; esperado "Summa"`);
  assert.match(config.identifier, /^[a-z][a-z0-9-]*(\.[a-z0-9-]+){2,}$/);
  assert.doesNotMatch(config.identifier, /experiments/);
  assert.equal(config.bundle?.active, true);
});

test('a pasta de dados do porte continua "Summa Nativo", distinta da da 1.5.3', () => {
  const lib = fs.readFileSync(path.join(RAIZ_TAURI, 'src-tauri/src/lib.rs'), 'utf8');
  const pastaDoPorte = /const PASTA_DE_DADOS: &str = "([^"]+)";/.exec(lib)?.[1];
  const pastaDa153 = /const PASTA_DE_DADOS_153: &str = "([^"]+)";/.exec(lib)?.[1];
  assert.equal(pastaDoPorte, 'Summa Nativo',
    `PASTA_DE_DADOS recebido: ${JSON.stringify(pastaDoPorte)}; esperado "Summa Nativo"`);
  assert.equal(pastaDa153, 'Mesa de Estudos',
    `PASTA_DE_DADOS_153 recebido: ${JSON.stringify(pastaDa153)}; esperado "Mesa de Estudos"`);
});

test('nenhum script ativo aponta para o bundle com o nome antigo; o workflow aponta para o novo', () => {
  const ofensores = [];
  for (const arquivo of arquivosAtivos()) {
    let texto;
    try {
      texto = fs.readFileSync(arquivo, 'utf8');
    } catch {
      continue;
    }
    texto.split('\n').forEach((linha, indice) => {
      if (linha.includes(NOME_ANTIGO_DO_BUNDLE)) {
        ofensores.push(`${path.relative(RAIZ_REPO, arquivo)}:${indice + 1}`);
      }
    });
  }
  assert.deepEqual(ofensores, [],
    `.app inexistente com o nome antigo em: ${ofensores.join(', ')}`);
  const workflow = fs.readFileSync(
    path.join(RAIZ_REPO, '.github/workflows/app-testes.yml'), 'utf8');
  assert.ok(workflow.includes('bundle/macos/Summa.app/Contents/MacOS/summa-nativo-tauri'),
    'o workflow tem de montar o binário dentro de Summa.app');
});
