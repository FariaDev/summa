// @ts-check
/* Gera `casca-real/peca-lib-gerada.mjs` com os textos vendorizados que o
   runtime de peças precisa em tempo de execução no porte: o núcleo Bend do
   quadro (como texto, para montar a lib clássica inline do documento), a
   folha do roteiro e os rótulos do kit nos dois idiomas recortados dos
   catálogos vendorizados. Roda dentro de `gerar-shim-casca.mjs` (prebuild);
   idempotente. */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DESTINO = path.join(RAIZ, 'casca-real', 'peca-lib-gerada.mjs');

const ROTULOS = ['rodar', 'pausar', 'anterior', 'proximo', 'scrub', 'codigo', 'aplicar', 'visual', 'leitura', 'passo',
  'erroEntrada', 'tamanhoEstado', 'pilhaTitulo', 'vazia', 'campo', 'texto', 'objeto', 'valor', 'lista', 'inteiro', 'noId', 'raiz', 'lado', 'pilha', 'umaPilha', 'sincrono', 'naoDeterminista',
  'avisoSemNota', 'avisoNotaLonga', 'avisoLinhaFora', 'avisoPassoIgual', 'avisoVetor', 'avisoArvoreNiveis', 'avisoArvoreLargura', 'avisoPilha', 'avisoItemPilha', 'avisoPassos', 'folhaPassos', 'folhaPasso',
  'perguntar', 'perguntaRotulo', 'perguntaRotuloRamo', 'perguntaLinha', 'perguntaVariaveis', 'perguntaPilha', 'perguntaTopo', 'perguntaVetor', 'perguntaArvore',
  'perguntaEntrada', 'perguntaPasso', 'perguntaPassoNota', 'perguntaRamo', 'perguntaRamoNota', 'perguntaFaixa', 'perguntaMarca', 'perguntaAtual'];

/** @param {string} idioma @returns {Record<string, string>} */
function textosDoCatalogo(idioma) {
  const catalogo = JSON.parse(fs.readFileSync(
    path.join(RAIZ, 'casca-real', 'src', 'locales', `${idioma}.json`), 'utf8'));
  return Object.fromEntries(ROTULOS.map((chave) => [chave, catalogo[`quadro.roteiro.${chave}`]]));
}

/** Escreve o módulo gerado; devolve o caminho. */
export function gerarLibRoteiro() {
  const nucleo = fs.readFileSync(
    path.join(RAIZ, 'casca-real', 'src', 'generated', 'quadroview.core.js'), 'utf8').replace(/\r\n/g, '\n');
  const css = fs.readFileSync(
    path.join(RAIZ, 'casca-real', 'src', 'quadro', 'kit-roteiro', 'roteiro.css'), 'utf8').replace(/\r\n/g, '\n');
  const corpo = `// @ts-check
/* GERADO por scripts/gerar-lib-roteiro.mjs — não editar à mão. Textos
   vendorizados do kit de roteiro (núcleo Bend, folha e rótulos) para o
   runtime de peças do porte montar a lib clássica do documento. */
export const QUADRO_CORE_TEXTO = ${JSON.stringify(nucleo)};
export const CSS_ROTEIRO = ${JSON.stringify(css)};
export const TEXTOS_ROTEIRO_PT = ${JSON.stringify(textosDoCatalogo('pt-BR'))};
export const TEXTOS_ROTEIRO_EN = ${JSON.stringify(textosDoCatalogo('en'))};
`;
  fs.writeFileSync(DESTINO, corpo);
  return DESTINO;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  gerarLibRoteiro();
  console.log(`gerar-lib-roteiro: ${DESTINO} regenerado`);
}
