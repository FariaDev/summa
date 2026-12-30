// @ts-check
/* Confere os desvios de acessibilidade-mac entre fiel 1.5.3 e porte
   (diretórios gerados por provar-ax-mac.mjs): prova que o DOM/ARIA dos
   pop-ups é o mesmo e separa as paradas extras da API AX do WKWebView
   (AXWebArea e AXGroup AXApplicationDialog) das paradas de DOM.
   Uso: node scripts/comparar-acessmac.mjs <dir-fiel> <dir-porte> */
import {readFileSync} from 'node:fs';
import path from 'node:path';

const [dirFielArg, dirPorteArg] = process.argv.slice(2);
if (!dirFielArg || !dirPorteArg) throw new Error('uso: node scripts/comparar-acessmac.mjs <dir-fiel> <dir-porte>');
const dirFiel = path.resolve(dirFielArg);
const dirPorte = path.resolve(dirPorteArg);
const ler = (/** @type {string} */ dir, /** @type {string} */ arq) => JSON.parse(readFileSync(path.join(dir, arq), 'utf8'));
const normalizarNome = (/** @type {string} */ texto) => String(texto || '')
  .replace(/Sessão de \d{2}\/\d{2}, \d{2}:\d{2}/g, 'Sessão de <data>');
const normAx = (/** @type {any} */ t) => `${t.papel}:${t.domId && t.domId !== '-' ? `#${t.domId}` : (t.titulo || t.descricao || '')}`;
const normDom = (/** @type {any} */ f) => f.descritor ? String(f.descritor).replace(/\[role=.*$/, '') : `${f.tag}#${f.id}`;
const erros = [];
const ok = [];

const fRes = ler(dirFiel, 'resumo.json');
const pRes = ler(dirPorte, 'resumo.json');
const camposDom = ['aria-haspopup', 'aria-expanded', 'aria-controls', 'role'];
let domIguais = 0;
let papelNomeIguais = 0;
let popupIguais = 0;
let fielExpande = 0;
let porteSemExpande = 0;
for (let i = 0; i < fRes.popups.length; i += 1) {
  const a = fRes.popups[i];
  const b = pRes.popups[i];
  if (!b) { erros.push(`pop-up ausente no porte: ${a.chave}`); continue; }
  const mesmoDom = camposDom.every((k) => String(a.domFechado?.[k] ?? '') === String(b.domFechado?.[k] ?? '')
    && String(a.domAberto?.[k] ?? '') === String(b.domAberto?.[k] ?? ''));
  if (mesmoDom) domIguais += 1; else erros.push(`DOM diverge em ${a.chave}`);
  const mesmoAx = a.axFechado?.papel === b.axFechado?.papel
    && normalizarNome(a.axFechado?.titulo) === normalizarNome(b.axFechado?.titulo);
  if (mesmoAx) papelNomeIguais += 1; else erros.push(`papel/nome AX diverge em ${a.chave}`);
  if (a.axFechado?.hasPopup === b.axFechado?.hasPopup && a.axFechado?.popupValue === b.axFechado?.popupValue) popupIguais += 1;
  else erros.push(`AXHasPopup/AXPopupValue diverge em ${a.chave}`);
  if (a.axFechado?.expandidoEmNomes === '1') {
    fielExpande += 1;
    if (b.axFechado?.expandidoEmNomes !== '1') porteSemExpande += 1;
  }
}
if (domIguais === fRes.popups.length) ok.push(`DOM/ARIA dos pop-ups idêntico: ${domIguais}/${fRes.popups.length}`);
ok.push(`AX papel+nome iguais: ${papelNomeIguais}/${fRes.popups.length}; AXHasPopup/AXPopupValue iguais: ${popupIguais}/${fRes.popups.length}`);
ok.push(`AXExpanded listado na fiel em ${fielExpande} gatilhos; omitido no WKWebView em ${porteSemExpande} (AXPopUpButton)`);

const fPrin = ler(dirFiel, 'tabs-principal.json');
const pPrin = ler(dirPorte, 'tabs-principal.json');
const axPrinFiel = fPrin.axTabs.map(normAx);
const axPrinPorte = pPrin.axTabs.map(normAx);
const axPrinPorteSem = axPrinPorte.filter((x) => !x.startsWith('AXWebArea:'));
let prefixoAx = 0;
while (prefixoAx < Math.min(axPrinFiel.length, axPrinPorteSem.length) && axPrinFiel[prefixoAx] === axPrinPorteSem[prefixoAx]) prefixoAx += 1;
if (prefixoAx < Math.min(axPrinFiel.length, axPrinPorteSem.length)) erros.push('ordem AX principal diverge além do AXWebArea');
if (axPrinFiel.length !== 34 || axPrinPorte.length !== 34) erros.push('ciclo principal com contagem inesperada');
const domPrinFiel = fPrin.focosDom.map(normDom);
const domPrinPorte = pPrin.focosDom.map(normDom);
let prefixoDom = 0;
while (prefixoDom < Math.min(domPrinFiel.length, domPrinPorte.length) && domPrinFiel[prefixoDom] === domPrinPorte[prefixoDom]) prefixoDom += 1;
if (prefixoDom < Math.min(domPrinFiel.length, domPrinPorte.length)) erros.push('ordem DOM principal diverge');
ok.push(`principal: fiel=${axPrinFiel.length} paradas AX; porte=${axPrinPorte.length} AX (−${axPrinPorte.length - axPrinPorteSem.length} AXWebArea=${axPrinPorteSem.length}); prefixo AX igual ${prefixoAx}/${axPrinPorteSem.length}; DOM igual ${prefixoDom}/${domPrinPorte.length}`);

const fMod = ler(dirFiel, 'tabs-modal.json');
const pMod = ler(dirPorte, 'tabs-modal.json');
const axModFiel = fMod.axTabs.map(normAx);
const axModPorte = pMod.axTabs.map(normAx);
const extrasMod = axModPorte.filter((x) => x.startsWith('AXWebArea:') || x.startsWith('AXGroup:#settings-dialog'));
const axModPorteSem = axModPorte.filter((x) => !extrasMod.includes(x));
let prefixoModAx = 0;
while (prefixoModAx < Math.min(axModFiel.length, axModPorteSem.length) && axModFiel[prefixoModAx] === axModPorteSem[prefixoModAx]) prefixoModAx += 1;
if (prefixoModAx < Math.min(axModFiel.length, axModPorteSem.length)) erros.push('ordem AX do modal diverge além de AXWebArea/AXGroup dialog');
const domModFiel = fMod.focosDom.map(normDom);
const domModPorte = pMod.focosDom.map(normDom);
const domModPorteSem = domModPorte.filter((x) => x !== 'dialog#settings-dialog');
let prefixoModDom = 0;
while (prefixoModDom < Math.min(domModFiel.length, domModPorteSem.length) && domModFiel[prefixoModDom] === domModPorteSem[prefixoModDom]) prefixoModDom += 1;
if (prefixoModDom < Math.min(domModFiel.length, domModPorteSem.length)) erros.push('ordem DOM do modal diverge além do dialog#settings-dialog');
ok.push(`modal: fiel=${axModFiel.length} paradas AX; porte=${axModPorte.length} AX, extras=${extrasMod.length} (${[...new Set(extrasMod)].join(', ')}); prefixo AX igual ${prefixoModAx}/${axModPorteSem.length}; DOM (−dialog#settings-dialog=${domModPorte.length - domModPorteSem.length}) prefixo igual ${prefixoModDom}/${domModPorteSem.length}`);

for (const linha of ok) console.log(`ok: ${linha}`);
for (const linha of erros) console.log(`FALHA: ${linha}`);
if (erros.length) process.exit(1);
console.log('RESULTADO: DOM/ARIA equivalente; diferenças restantes são mapeamento AX do WKWebView');
