// @ts-check

/* Links no corpo da resposta do tutor (auditoria de UI/UX, rodada 1, F). O
   clique parecia não fazer nada: o main nega a navegação e nada abre o `href`.
   Só `https:` abre. A confirmação mora no main (#635): destino conhecido abre
   direto; o resto pergunta no diálogo nativo — nada de diálogo da Mesa aqui,
   porque um renderer comprometido o falsificaria. Âncora interna e qualquer
   outro esquema não fazem nada. */

/**
 * O que o clique num `href` de mensagem faz: só `https:` vai ao main.
 * @param {unknown} href o `href` do link
 * @returns {'open'|'piece'|'none'}
 * @example messageLinkAction('https://exemplo.com/guia') // 'open'
 */
export function messageLinkAction(href){
 const url=String(href||'');
 if(pieceLinkTarget(url))return 'piece';
 if(!url||url.startsWith('#'))return 'none';
 try{return new URL(url).protocol==='https:'?'open':'none';}catch{return 'none';}
}

/* Link de peça (#227): `markdown.mjs` troca `mesa-peca:` por `#mesa-peca:`. */
const PIECE_HREF=/^#mesa-peca:(act-[\w-]{1,64})\?passo=([1-9]\d{0,3})$/;

/**
 * A peça e o passo de um link `[passo N](mesa-peca:<pecaId>?passo=N)`.
 * @param {unknown} href o `href` já desenhado
 * @returns {{pecaId: string, passo: number}|null}
 * @example pieceLinkTarget('#mesa-peca:act-1?passo=3') // {pecaId: 'act-1', passo: 3}
 */
export function pieceLinkTarget(href){
 const match=PIECE_HREF.exec(String(href||''));
 return match?{pecaId:match[1],passo:Number(match[2])}:null;
}

/**
 * Liga os links do corpo das mensagens ao `open-external` do main. Um ouvinte
 * só por raiz, delegado: vale para o histórico, o stream e o chat lateral.
 * O texto do link viaja como `label` para o detalhe do diálogo nativo (#635);
 * o domínio que o main mostra vem da URL, nunca do rótulo.
 * @param {Element|null} root o contêiner das mensagens
 * @example installMessageLinks(document.querySelector('#messages'))
 */
export function installMessageLinks(root){
 if(!root||/** @type {HTMLElement} */ (root).dataset.linksInstalled)return;
 /** @type {HTMLElement} */ (root).dataset.linksInstalled='1';
  root.addEventListener('click',(event)=>{
  const anchor=/** @type {HTMLElement} */ (event.target)?.closest?.('a[href]');
  if(!anchor||!root.contains(anchor))return;
  /* Imagem gerada ou enviada dentro de link: o clique fica com o visualizador
     de imagem (`chat-assets.mjs`) e o link não abre nesse caso (mas a
     navegação segue contida). Outra imagem (remota, por exemplo) segue o
     caminho normal do link — clique morto nela virava silêncio. */
  if(/** @type {HTMLElement} */ (event.target)?.closest?.('img.plot,img.shot')){event.preventDefault();return;}
  event.preventDefault();
  const piece=pieceLinkTarget(anchor.getAttribute('href'));
  if(piece){window.dispatchEvent(new CustomEvent('quadro-goto-piece',{detail:piece}));return;}
  if(messageLinkAction(anchor.getAttribute('href'))!=='open')return;
  const label=(anchor.textContent||'').replace(/\s+/g,' ').trim().slice(0,200);
  window.desk.openExternal({kind:'external-link',url:anchor.getAttribute('href'),label}).catch(()=>{});
 });
}
