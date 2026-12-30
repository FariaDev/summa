// @ts-check
/* Apoio do par visual do Sobre (fatia sobre-par): coloca a fiel 1.5.3 no
   modo de instalação oficial macOS DMG pelo mesmo sinal que o app usa
   (`release-install.json` com `kind: 'macos-dmg'` lido por
   `macos-release.cjs:18-20` a partir de `deskDir = __dirname`,
   `main.cjs:74`), confere os três fatos desse modo no DOM/IPC e valida o
   despejo do Sobre. O marcador é escrito só na cópia em cache do ref153
   (nunca em `~/Developer/summa`) e restaurado ao fim do lançamento. */
import {readFileSync, rmSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';

const RAIZ_SUMMA_REAL = path.join(homedir(), 'Developer', 'summa');
const TEXTO_ATUALIZACAO_FALHA = 'Não foi possível verificar agora.';

/**
 * Escreve o marcador de instalação DMG no `deskDir` em cache e devolve o
 * restaurador que devolve o estado anterior (ou remove o arquivo novo).
 * @param {string} deskDir
 * @returns {{arquivo: string, conteudo: {kind: string, version: string}, versao: string, existiaAntes: boolean, restaurar: () => void}}
 */
export function prepararModoInstaladoFiel(deskDir) {
  const dir = path.resolve(deskDir);
  if (dir === RAIZ_SUMMA_REAL || dir.startsWith(`${RAIZ_SUMMA_REAL}${path.sep}`)) {
    throw new Error(`marcador de modo instalado: deskDir=${JSON.stringify(dir)}; esperado cópia em cache (ex.: ~/Library/Caches/summa-nativo/ref153), nunca ~/Developer/summa`);
  }
  const arquivo = path.join(dir, 'release-install.json');
  let existiaAntes = false;
  let anterior = '';
  try {
    anterior = readFileSync(arquivo, 'utf8');
    existiaAntes = true;
  } catch { /* ausente no ref153 de origem */ }
  let pacote;
  try {
    pacote = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'));
  } catch (erro) {
    throw new Error(`marcador de modo instalado: package.json de ${dir} ilegível (${erro instanceof Error ? erro.message : String(erro)}); esperado JSON com version`);
  }
  const versao = typeof pacote?.version === 'string' ? pacote.version : '';
  if (!versao) {
    throw new Error(`marcador de modo instalado: package.json de ${dir} sem version (recebido: ${JSON.stringify(pacote?.version)}; esperado string da versão da fiel)`);
  }
  const conteudo = `${JSON.stringify({kind: 'macos-dmg', version: versao})}\n`;
  writeFileSync(arquivo, conteudo);
  let lido;
  try {
    lido = JSON.parse(readFileSync(arquivo, 'utf8'));
  } catch (erro) {
    throw new Error(`marcador de modo instalado: releitura de ${arquivo} falhou (${erro instanceof Error ? erro.message : String(erro)}); esperado JSON {kind:'macos-dmg',version}`);
  }
  if (lido?.kind !== 'macos-dmg' || lido?.version !== versao) {
    throw new Error(`marcador de modo instalado: ${arquivo} devolveu ${JSON.stringify(lido)}; esperado ${JSON.stringify({kind: 'macos-dmg', version: versao})}`);
  }
  const restaurar = () => {
    if (existiaAntes) writeFileSync(arquivo, anterior);
    else rmSync(arquivo, {force: true});
  };
  return {arquivo, conteudo: {kind: lido.kind, version: lido.version}, versao, existiaAntes, restaurar};
}

/**
 * Confere na fiel os três sinais do modo instalado oficial (DMG):
 * `update-origin` = normal, oferta de troca ausente (`updateSwitchTarget` null)
 * e painel de componentes sem a linha Node.
 * @param {import('./captura-cdp.mjs').ClienteCdp} cdp
 * @returns {Promise<{origem: {kind: string, path: string, worktree: boolean}, alvoSwitch: null, dom: {origemVisivel: boolean, origemTexto: string, origemHidden: boolean|null, botaoDmg: boolean, componentes: string, temNode: boolean}}>}
 */
export async function conferirModoInstaladoFiel(cdp) {
  const origem = await cdp.avaliar('window.desk.updateOrigin()');
  const origemEsperada = {kind: 'normal', path: '', worktree: false};
  if (!origem || origem.kind !== origemEsperada.kind || origem.path !== origemEsperada.path
    || origem.worktree !== origemEsperada.worktree) {
    throw new Error(`modo da fiel: updateOrigin devolveu ${JSON.stringify(origem)}; esperado ${JSON.stringify(origemEsperada)} (release-install.json kind=macos-dmg)`);
  }
  const alvoSwitch = await cdp.avaliar('window.desk.updateSwitchTarget()');
  if (alvoSwitch !== null) {
    throw new Error(`modo da fiel: updateSwitchTarget devolveu ${JSON.stringify(alvoSwitch)}; esperado null (usesSystemNode=false em DMG instalado)`);
  }
  const dom = await cdp.avaliar(`(() => {
    const origemEl = document.querySelector('#about-origin');
    const linhas = document.querySelector('#component-rows');
    const textoLinhas = linhas ? (linhas.innerText || '') : '';
    const textoOrigem = origemEl ? (origemEl.innerText || '').trim() : '';
    const visivel = (el) => !!el && !el.hidden && getComputedStyle(el).display !== 'none';
    return {
      origemVisivel: visivel(origemEl),
      origemTexto: textoOrigem,
      origemHidden: origemEl ? !!origemEl.hidden : null,
      botaoDmg: !!document.querySelector('#installer-switch'),
      componentes: textoLinhas.trim(),
      temNode: /\\bNode\\b/.test(textoLinhas),
    };
  })()`);
  if (!dom || dom.origemVisivel !== true || !String(dom.origemTexto).includes('Versão oficial')) {
    throw new Error(`modo da fiel: #about-origin recebido ${JSON.stringify(dom)}; esperado visível com "Versão oficial"`);
  }
  if (dom.botaoDmg !== false) {
    throw new Error(`modo da fiel: #installer-switch recebido ${JSON.stringify(dom.botaoDmg)}; esperado ausente (sem oferta DMG em DMG instalado)`);
  }
  if (!String(dom.componentes).includes('OpenCode') || !String(dom.componentes).includes('Xournal++') || dom.temNode !== false) {
    throw new Error(`modo da fiel: #component-rows recebido ${JSON.stringify(dom.componentes)} (temNode=${JSON.stringify(dom.temNode)}); esperado OpenCode e Xournal++ sem Node (systemNode=false)`);
  }
  return {origem, alvoSwitch, dom};
}

/**
 * Confere que o despejo compacto mostra o diálogo Sobre assentado no UpdateFailed.
 * @param {{linhas?: unknown, locale?: unknown}|null|undefined} despejo
 * @param {string} rotulo
 * @param {string} [textoUpdateFalha]
 */
export function conferirDespejoSobre(despejo, rotulo, textoUpdateFalha = TEXTO_ATUALIZACAO_FALHA) {
  const linhas = despejo?.linhas;
  if (!Array.isArray(linhas)) {
    throw new Error(`despejo ${rotulo} sem linhas (recebido: ${JSON.stringify(despejo?.linhas)}; esperado array de linhas do despejo compacto)`);
  }
  if (!String(despejo.locale || '').startsWith('pt')) {
    throw new Error(`locale do despejo ${rotulo} ≠ pt-BR (recebido: ${JSON.stringify(despejo.locale)}; esperado pt*)`);
  }
  const textos = linhas.map((l) => String(l?.[3] || ''));
  if (!linhas.some((l) => l?.[4]?.id === 'about-dialog')) {
    throw new Error(`despejo ${rotulo} sem #about-dialog (recebido: ${linhas.length} linhas; esperado o diálogo Sobre aberto)`);
  }
  if (!textos.some((t) => t.includes('Versão 1.5.3'))) {
    throw new Error(`despejo ${rotulo} sem o lead "Versão 1.5.3" (recebido: ${JSON.stringify(textos.slice(0, 6))}; esperado lead do Sobre aberto)`);
  }
  if (!textos.some((t) => t.includes(textoUpdateFalha))) {
    throw new Error(`despejo ${rotulo} sem "${textoUpdateFalha}" (recebido: ${JSON.stringify(textos.filter((t) => /verificar|Atualizada|internet/i.test(t)).slice(0, 5))}; esperado UpdateFailed sem rede)`);
  }
}
