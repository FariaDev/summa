// @ts-check
/* Fonte única para os testes JS que conferem se um modo de prova está na
   allowlist do Rust: extrai `MODOS_PROVA` de `src-tauri/src/janela.rs`.
   Os atributos `#[cfg(...)]` saem da extração, mas os modos que eles guardam
   seguem na lista (a fonte é a do build de prova/debug).
   Não depende de ordem nem do formato do `match` de `lado_prova_de`. */
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

/** @param {string} [caminho] @returns {string[]} */
export function extrairModosProva(caminho = fileURLToPath(new URL('../src-tauri/src/janela.rs', import.meta.url))) {
  const fonte = readFileSync(caminho, 'utf8');
  const bloco = /pub const MODOS_PROVA: &\[&str\] = &\[([\s\S]*?)\];/.exec(fonte);
  if (!bloco) {
    throw new Error(`MODOS_PROVA não encontrado em ${caminho}; esperado "pub const MODOS_PROVA: &[&str] = &[...];"`);
  }
  const corpo = bloco[1].replace(/\/\/[^\n]*/g, '').replace(/#\[[^\]]*\]/g, '');
  return [...corpo.matchAll(/"([^"]*)"/g)].map((achado) => achado[1]);
}

/** @param {string} modo @returns {boolean} */
export function modoDeProvaAceito(modo) {
  return extrairModosProva().includes(modo);
}
