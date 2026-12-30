// @ts-check
/* Quem pode chamar cada comando do app (ACL do Tauri): a lista do manifesto,
   as capabilities e o `generate_handler!` têm de contar a mesma história. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {LATERAL, permissoesDe, comandoDaPermissao} from './apoio-acl.mjs';

const RAIZ = new URL('../src-tauri/', import.meta.url);
const ler = (/** @type {string} */ caminho) => readFileSync(new URL(caminho, RAIZ), 'utf8').replaceAll('\r\n', '\n');

/** Os comandos do `generate_handler!`, separados pelos que têm `#[cfg]`. */
function registrados() {
  const fonte = ler('src/lib.rs');
  const lista = fonte.slice(fonte.indexOf('tauri::generate_handler![')).match(/!\[([\s\S]*?)\n\s*\]\)/)?.[1] ?? '';
  /** @type {string[]} */
  const normais = [];
  /** @type {string[]} */
  const prova = [];
  for (const [, cfg, caminho] of lista.matchAll(/(#\[cfg\(.*\)\]\s*)?([a-z_0-9:]+)(?:,|$)/g)) {
    (cfg ? prova : normais).push(String(caminho.split('::').at(-1)));
  }
  return {normais, prova};
}

const manifesto = [...ler('comandos_app.rs').matchAll(/^\s*"([a-z_0-9]+)",$/gm)].map(([, nome]) => nome);

/** Comandos do app liberados por capability de uma pasta. @param {string} pasta */
const capabilities = (pasta) => readdirSync(new URL(pasta, RAIZ)).map((arquivo) => {
  const {windows, permissions} = JSON.parse(ler(`${pasta}/${arquivo}`));
  return {arquivo, windows, comandos: permissions.map(comandoDaPermissao).filter(Boolean)};
});

test('todo comando registrado está no manifesto e em alguma capability', () => {
  const {normais} = registrados();
  assert.ok(normais.length > 200);
  assert.deepEqual(manifesto, normais);
  const liberados = new Set(capabilities('capabilities').flatMap(({comandos}) => comandos));
  assert.deepEqual(normais.filter((comando) => !liberados.has(comando)), []);
});

test('nenhuma permissão órfã, repetida ou com curinga de janela', () => {
  for (const {arquivo, windows, comandos} of capabilities('capabilities')) {
    assert.deepEqual(comandos.filter((/** @type {string} */ comando) => !manifesto.includes(comando)), [], arquivo);
    assert.equal(new Set(comandos).size, comandos.length, arquivo);
    assert.ok(windows.every((/** @type {string} */ janela) => ['principal', LATERAL].includes(janela)), arquivo);
  }
});

test('comando de prova só existe nas pastas de prova', () => {
  const {prova} = registrados();
  assert.ok(prova.length > 0);
  assert.deepEqual(prova.filter((comando) => manifesto.includes(comando)), []);
  const permissoes = [...ler('permissions-prova/comandos.toml').matchAll(/^commands\.allow = \["([a-z_]+)"\]$/gm)].map(([, nome]) => nome);
  assert.deepEqual(permissoes, prova);
  const liberados = capabilities('capabilities-prova').flatMap(({comandos}) => comandos);
  assert.deepEqual(prova.filter((comando) => !liberados.includes(comando)), []);
});

test('a lateral não alcança o que é só da principal', () => {
  const lateral = permissoesDe(LATERAL);
  const soDaPrincipal = [
    /^casca_(copia|pacote|adocao|livre|free_material|curso|primeira|ambitus|phone|retomada_(gravar|limpar))/,
    /^casca_cofre_(gravar|apagar|testar)$/, /^casca_auth_usar$/, /^casca_tutor_(oauth_|parar|sse_fechar)/,
    /^casca_(config|bookmarks|estado|rotulos|ggb_cache|ggb_guardados|livro|tray|fila)_(gravar|apagar|save|bak)$/,
    /atualiza(cao|dor)/, /^casca_(gravar_estado|fechar_janela|flush_em_curso|conversa_remover|escolher|config_aviso|menu_atualizar)$/,
    /^casca_sidechat_(soltar|responder|avisar)$/,
  ];
  const leituras = ['casca_curso_pdfs_listar', 'casca_cursos_descobrir'];
  for (const regra of soDaPrincipal) {
    assert.ok(manifesto.some((comando) => regra.test(comando)), `${regra} não casa com nenhum comando`);
    assert.deepEqual([...lateral].filter((comando) => regra.test(comando) && !leituras.includes(comando)), [], String(regra));
  }
});
