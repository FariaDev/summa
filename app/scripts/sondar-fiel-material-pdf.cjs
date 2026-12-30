// @ts-check
/* Sonda fiel da prova MediaBox n37: main Electron mínimo que chama o
   renderPdf da fonte 1.5.3 (desk/material-pdf.cjs) com a MESMA matéria
   da sonda d2d3 do porte (shim-boot.mjs, sondarProvaD2D3: título
   'Aula de óptica', heading e 60 parágrafos repetidos com marcadores
   de parte). O runner (provar-mediabox-n37.mjs) lança este script com
   o Electron da fonte, --user-data-dir temporário e HOME/TMPDIR
   temporários (isolamento-captura.mjs) e grava o PDF em
   SUMMA_N37_OUT. Uso (só pelo runner): electron sondar-fiel-material-pdf.cjs */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {app} = require('electron');

const paragrafo = 'Óptica geométrica estuda a propagação retilínea da luz, a reflexão em espelhos planos e esféricos e a refração em lentes, com diagramas de raios que mostram a formação de imagens reais e virtuais.';
/** @type {string[]} */
const partes = ['# Aula de prova: óptica geométrica', ''];
for (let i = 1; i <= 60; i++) {
  if (i % 15 === 1) partes.push(`## Parte ${Math.ceil(i / 15)}`, '');
  partes.push(`${paragrafo} (${i})`, '');
}
/* Mesma calibração da sonda pdfescala do porte (shim-boot.mjs):
   3 parágrafos por classe alvo (1, 2, 3 e 10 linhas), 101 em diante. */
partes.push('## Calibração de linhas', '');
{
  const alvos = [[1, 6], [2, 20], [3, 32], [10, 148]];
  let numero = 100;
  for (const [, palavras] of alvos) {
    for (let repeticao = 0; repeticao < 3; repeticao++) {
      numero++;
      partes.push(`${Array(palavras).fill('óptica').join(' ')} (${numero})`, '');
    }
  }
}
const markdown = partes.join('\n');

app.whenReady().then(async () => {
  try {
    console.log(`FIEL_MATERIA titulo=Aula de óptica marcador=Aula de prova: óptica geométrica chars=${markdown.length}`);
    const desk = process.env.SUMMA_N37_DESK || '';
    const servico = require(path.join(desk, 'material-pdf.cjs'));
    const gerado = await servico.renderPdf({title: 'Aula de óptica', markdown, timeoutMs: 60000});
    const destino = process.env.SUMMA_N37_OUT || '';
    fs.writeFileSync(destino, gerado.buffer);
    console.log(`FIEL_OK bytes=${gerado.buffer.length} sha256=${gerado.sha256} destino=${destino}`);
  } catch (erro) {
    const detalhe = /** @type {{code?: string, message?: string}} */ (erro);
    console.log(`FIEL_ERRO codigo=${detalhe && detalhe.code} mensagem=${detalhe && detalhe.message}`);
    process.exitCode = 1;
  }
  app.quit();
});
