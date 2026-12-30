// @ts-check
/* Corte #6 parcial (Lucas, 18/12): "Versionar no Git" do Backup sai do
   porte; o painel de `casca-real/src/backup-panel.mjs` é vendorizado e segue
   emitindo os controles de Git, então o shim os esconde por CSS e os remove
   do DOM a cada repintura (sem tocar a árvore fiel nem `.mesa-git`). */

export const SELETORES_CONTROLES_GIT_BACKUP = [
  '#mesa-bkp-git',
  '[data-bkp-git-fields]',
  '[data-bkp-act="pasta-git"]',
  '[data-bkp-act="git-push"]',
];

export const CSS_CORTE_GIT_BACKUP = '#mesa-backup-panel #mesa-bkp-git,#mesa-backup-panel [data-bkp-git-fields],#mesa-backup-panel [data-bkp-act="pasta-git"],#mesa-backup-panel [data-bkp-act="git-push"]{display:none!important}'
  + '#mesa-backup-panel label:has(>#mesa-bkp-git){display:none!important}';

/**
 * Remove do painel os controles de Git do backup (checkbox/rótulo, campos e
 * botões). Devolve quantos nós saíram.
 * @param {any} raiz
 * @returns {number}
 */
export function podarControlesGitBackup(raiz) {
  if (!raiz || typeof raiz.querySelectorAll !== 'function') return 0;
  let removidos = 0;
  for (const seletor of SELETORES_CONTROLES_GIT_BACKUP) {
    for (const el of Array.from(raiz.querySelectorAll(seletor))) {
      const alvo = seletor === '#mesa-bkp-git' && typeof el.closest === 'function' ? (el.closest('label') || el) : el;
      if (typeof alvo.remove === 'function') {
        alvo.remove();
        removidos += 1;
      }
    }
  }
  return removidos;
}

/**
 * Instala o corte do painel (CSS + poda inicial + observador das
 * repinturas do diálogo). Idempotente.
 * @param {any} documento
 * @returns {boolean}
 */
export function instalarCorteGitBackup(documento) {
  if (!documento || !documento.head) return false;
  if (typeof documento.getElementById === 'function' && documento.getElementById('shim-corte-git-backup')) return false;
  if (typeof documento.createElement === 'function') {
    const estilo = documento.createElement('style');
    estilo.id = 'shim-corte-git-backup';
    estilo.textContent = CSS_CORTE_GIT_BACKUP;
    documento.head.appendChild(estilo);
  }
  const corpo = documento.body;
  if (!corpo) return true;
  const podar = () => podarControlesGitBackup(corpo);
  podar();
  if (typeof MutationObserver !== 'undefined' && typeof corpo.querySelectorAll === 'function') {
    /* Os controles só existem dentro do painel do Backup. Sem ele, não há o que
       procurar: varrer a janela aqui custava caro a cada página que o PDF desenha. */
    const vigiar = () => {
      const painel = typeof documento.getElementById === 'function' ? documento.getElementById('mesa-backup-panel') : corpo;
      if (painel) podarControlesGitBackup(painel);
    };
    new MutationObserver(vigiar).observe(corpo, {childList: true, subtree: true});
  }
  return true;
}
