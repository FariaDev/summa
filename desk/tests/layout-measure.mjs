import assert from 'node:assert/strict';
import {primeHiddenFrames} from './frame-prime.mjs';

/* Medidas de layout compartilhadas pelos testes de janela (ticket #7 da spec de
   redesenho): o que está colado em quê, alturas de barra, recuo, largura da
   página do PDF e controles que saem da tela. `measure` lê a janela de uma vez;
   `assertLayout` cobra as regras sobre essa leitura. Vale para a matéria com
   leitores à vista (um ou dois, com ou sem chat lateral, tutor aberto ou
   recolhido); Caderno, GeoGebra e o vazio da aba Livre trocam a coluna dos
   leitores por outra coisa e não são medidos aqui. */

export const HEADER=44,BAR=40,PAD=12;
/* Barra de rolagem do sistema, quando ocupa espaço ao lado da página. */
const SCROLLBAR=17;

/* O leitor refaz o ajuste de largura com atraso (ResizeObserver + 120ms):
   espera a condição final, não um tempo. Com zoom de 100% a página precisa
   preencher a largura útil do leitor (a mesma regra do `assertFill`) e o papel
   acompanhar a página; aí a assinatura de posição e largura tem de ficar igual
   por 12 leituras de 50 ms. Sob carga a espera continua até o refit chegar, em
   vez de medir a largura antiga ainda estável. A posição entra na assinatura
   porque a barra de rolagem pode aparecer sem mudar a largura medida. */
export async function settle(page,{timeout=10000,stableReads=12}={}){
 await primeHiddenFrames(page);
 await page.evaluate(()=>{window.__layoutSettle=null;});
 try{
  await page.waitForFunction(stableReads=>{
   const now=[...document.querySelectorAll('.pdf-page')].map(el=>{const r=el.getBoundingClientRect();return `${Math.round(r.left)},${Math.round(r.width)}`;}).join(' ');
   const last=window.__layoutSettle;
   const reads=last&&last.signature===now?last.reads+1:1;
   const total=(last?.total||0)+1;
   /* Por painel, o que o `fitted` cobrou: sem viewport/página ou fora de
      100% o painel passa direto, como antes; a 100%, a largura da página
      tem de encostar na útil do viewport e o papel na página. */
   const unfitted=[...document.querySelectorAll('#pdf-grid .pdf-panel')].map((panel,index)=>{
    const viewport=panel.querySelector('.pdf-viewport'),pageEl=panel.querySelector('.pdf-page');
    const zoom=(panel.querySelector('.zoom-label')?.textContent||'').trim();
    if(!viewport||!pageEl||zoom!=='100%')return null;
    const pageRect=pageEl.getBoundingClientRect(),canvasRect=pageEl.querySelector('canvas')?.getBoundingClientRect();
    const round=n=>Math.round(n*10)/10;
    const fitted=Math.abs(pageRect.width-viewport.clientWidth)<=1&&(!canvasRect||Math.abs(canvasRect.width-pageRect.width)<=1);
    return fitted?null:{index:index+1,zoom,pageWidth:round(pageRect.width),viewportWidth:viewport.clientWidth,canvasWidth:canvasRect?round(canvasRect.width):null};
   }).filter(Boolean);
   window.__layoutSettle={signature:now,reads,total,unfitted};
   return reads>=stableReads&&unfitted.length===0;
  },stableReads,{timeout,polling:50});
 }catch(error){
  /* Erro com o que foi visto: o prazo estoura pelos dois conjunctos — a
     assinatura nunca ficou igual por leituras seguidas, ou ficou, mas um
     painel seguiu sem encaixar. Total e seguidas separam os dois, e o
     painel diz a largura que faltou (página × viewport × canvas). */
  const seen=await page.evaluate(()=>window.__layoutSettle||null).catch(()=>null);
  const panels=(seen?.unfitted||[]).map(panel=>`painel ${panel.index}: zoom ${panel.zoom}, página ${panel.pageWidth}px, viewport ${panel.viewportWidth}px, canvas ${panel.canvasWidth===null?'ausente':`${panel.canvasWidth}px`}`).join('; ');
  const detail=seen?`${seen.total} leitura(s), ${seen.reads} igual(is) seguida(s) de ${stableReads} precisa(s); última assinatura: ${JSON.stringify(seen.signature)}; ${panels||'nenhum painel fora do ajuste'}`:'sem memória de leituras na página';
  throw Error(`o layout do PDF não assentou em ${timeout} ms; ${detail} (${error.message})`);
 }
}

/* Tudo o que as asserções usam, medido de uma vez na janela. */
export function measure(page){
 return page.evaluate(()=>{
  const shown=el=>{
   if(!el)return false;
   const cs=getComputedStyle(el),r=el.getBoundingClientRect();
   return r.width>0&&r.height>0&&cs.visibility!=='hidden'&&cs.display!=='none';
  };
  const rect=el=>{
   if(!shown(el))return null;
   const r=el.getBoundingClientRect();
   return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};
  };
  const q=(sel,root=document)=>root.querySelector(sel);
  const name=el=>el.tagName.toLowerCase()+(el.id?'#'+el.id:'')+(typeof el.className==='string'&&el.className?'.'+el.className.trim().split(/\s+/).join('.'):'');
  const radius=el=>{const cs=getComputedStyle(el);return [cs.borderTopLeftRadius,cs.borderTopRightRadius,cs.borderBottomRightRadius,cs.borderBottomLeftRadius].join(' ');};
  const box=el=>shown(el)?{name:name(el),...rect(el),radius:radius(el),separator:el.getAttribute('role')==='separator'}:null;
  const children=el=>el?[...el.children].filter(shown).map(box):[];
  /* Um controle "sai da tela" quando passa da janela ou é cortado por um
     ancestral que não rola naquele eixo. Dentro de uma área que rola, basta
     rolar para alcançá-lo. */
  const offscreen=[];
  for(const el of document.querySelectorAll('header button,header select,header input,main button,main select,main input,main textarea,main [role=separator]')){
   if(!shown(el)||el.type==='file'||Number(getComputedStyle(el).opacity)===0)continue;
   const r=el.getBoundingClientRect();
   let scrollsX=false,scrollsY=false,why='';
   for(let node=el.parentElement;node&&node!==document.documentElement&&!why;node=node.parentElement){
    const cs=getComputedStyle(node),b=node.getBoundingClientRect();
    if(/auto|scroll/.test(cs.overflowX))scrollsX=true;
    if(/auto|scroll/.test(cs.overflowY))scrollsY=true;
    if(!scrollsX&&/hidden|clip/.test(cs.overflowX)&&(r.left<b.left-1||r.right>b.right+1))why=`cortado na horizontal por ${name(node)}`;
    if(!scrollsY&&/hidden|clip/.test(cs.overflowY)&&(r.top<b.top-1||r.bottom>b.bottom+1))why=`cortado na vertical por ${name(node)}`;
   }
   if(!why&&!scrollsX&&(r.left<-1||r.right>innerWidth+1))why='fora da janela na horizontal';
   if(!why&&!scrollsY&&(r.top<-1||r.bottom>innerHeight+1))why='fora da janela na vertical';
   if(why)offscreen.push(`${name(el)} "${(el.getAttribute('aria-label')||el.textContent||'').trim().slice(0,24)}": ${why}`);
  }
  const readers=[...document.querySelectorAll('#pdf-grid .pdf-panel')].filter(shown).map(panel=>{
   const viewport=q('.pdf-viewport',panel);
   return {
    panel:box(panel),title:box(q('.pdf-title',panel)),
    viewport:box(viewport),
    client:viewport.clientWidth,scrollWidth:viewport.scrollWidth,
    page:rect(q('.pdf-page',panel)),canvas:rect(q('.pdf-page canvas',panel)),
    label:rect(q('.pdf-title strong',panel)),select:rect(q('.pdf-title .pdf-select',panel)),lastIcon:rect(q('.pdf-title .more svg',panel)),
    hasToolsRow:!!q('.pdf-tools',panel),
    zoom:q('.zoom-label',panel).textContent.trim()
   };
  });
  const sidechat=q('#sidechat');
  return {
   vw:innerWidth,vh:innerHeight,collapsed:document.body.classList.contains('chat-collapsed'),docScroll:document.documentElement.scrollWidth,bodyScroll:document.body.scrollWidth,
   /* Barra de rolagem clássica da coluna do tutor (Windows com mouse): ocupa
      espaço dentro de `#sidebar` e afasta os controles da borda direita. */
   chatScrollbar:q('#chat')?q('#chat').offsetWidth-q('#chat').clientWidth:0,
   header:box(q('header')),main:box(q('main')),
   references:box(q('#references')),divider:box(q('#divider')),sidebar:box(q('#sidebar')),
   column:children(q('#references')),grid:box(q('#pdf-grid')),row:children(q('#pdf-grid')),slot:children(q('#support-body')),
   readers,sidechat:box(sidechat),sidechatHead:box(q('.sidechat-head')),sidechatTitle:rect(q('.sidechat-head-title')),
   sidechatLastIcon:rect(q('#sidechat-close svg')),sidechatScope:rect(q('#sidechat-scope')),sidechatBox:rect(q('#sidechat-box')),
   chatHead:box(q('.chat-head')),chatScroll:q('#chat').scrollTop,tutorLabel:rect(q('.chat-head .session-title')),indicator:rect(q('#model-indicator')),indicatorRow:rect(q('#composer-foot')),checkBtn:rect(q('#check')),sendBtn:rect(q('#send:not([hidden]),#stop:not([hidden])')),chatActions:rect(q('.chat-head-actions')),tutorLastIcon:rect(q('#chat-more svg')),
   prompt:rect(q('#prompt')),composer:box(q('#composer')),composerBox:rect(q('#composer-box')),navStart:rect(q('header .header-nav')),offscreen
  };
 });
}

const collapsedLayout=m=>m.collapsed===true;
export const near=(a,b,tol=.6)=>Math.abs(a-b)<=tol;
/* Vizinhos numa direção: o primeiro encosta no início, cada um começa onde o
   anterior termina e o último encosta no fim. */
function assertChain(label,items,axis,start,end){
 const [a,b]=axis==='x'?['left','right']:['top','bottom'];
 assert.ok(items.length>0,`${label}: há o que medir`);
 assert.ok(near(items[0][a],start),`${label}: ${items[0].name} encosta no início (${items[0][a]} ≠ ${start})`);
 for(let i=1;i<items.length;i++)assert.ok(near(items[i][a],items[i-1][b]),`${label}: ${items[i].name} encosta em ${items[i-1].name} (folga de ${items[i][a]-items[i-1][b]}px)`);
 assert.ok(near(items.at(-1)[b],end),`${label}: ${items.at(-1).name} encosta no fim (${items.at(-1)[b]} ≠ ${end})`);
}
function assertSpan(label,items,axis,start,end){
 const [a,b]=axis==='x'?['left','right']:['top','bottom'];
 for(const item of items)assert.ok(near(item[a],start)&&near(item[b],end),`${label}: ${item.name} vai de ponta a ponta (${item[a]}..${item[b]} de ${start}..${end})`);
}
function assertPad(label,what,distance){
 assert.ok(near(distance,PAD,1),`${label}: ${what} a ${PAD}px da borda (${distance})`);
}

/* `readers`: quantos leitores têm de estar à vista (sem valor, não cobra).
   `oneLine`, que alguns chamadores ainda passam, é ignorado — a barra do leitor é
   uma linha de 40px exatos em qualquer janela (ticket #11), não um múltiplo. */
export function assertLayout(m,label,{readers}={}){
 /* Sem rolagem horizontal e nada fora da tela ou cortado. */
 assert.ok(m.docScroll<=m.vw+1&&m.bodyScroll<=m.vw+1,`${label}: sem rolagem horizontal (${m.docScroll}/${m.bodyScroll} de ${m.vw})`);
 assert.deepEqual(m.offscreen,[],`${label}: nenhum controle sai da tela`);
 assert.ok(m.grid,`${label}: leitores à vista`);
 if(readers!==undefined)assert.equal(m.readers.length,readers,`${label}: ${readers} leitor(es) à vista`);

 /* Planos colados: linhas de cima a baixo, colunas de lado a lado. */
 const rows=[m.header,m.main].filter(Boolean);
 assertChain(`${label} linhas`,rows,'y',0,m.vh);
 assertSpan(`${label} linhas`,rows,'x',0,m.vw);
 /* Com o tutor recolhido a coluna sai inteira (calc-float.mjs): os leitores
    vão de ponta a ponta e o divisor e a coluna não entram na conta. */
 const cols=collapsedLayout(m)?[m.references]:[m.references,m.divider,m.sidebar];
 assertChain(`${label} colunas`,cols,'x',0,m.vw);
 assertSpan(`${label} colunas`,cols,'y',m.main.top,m.vh);
 assertChain(`${label} coluna dos leitores`,m.column,'y',m.main.top,m.vh);
 assertSpan(`${label} coluna dos leitores`,m.column,'x',0,m.references.right);
 assertChain(`${label} leitores lado a lado`,m.row,'x',m.grid.left,m.grid.right);
 assertSpan(`${label} leitores lado a lado`,m.row,'y',m.grid.top,m.grid.bottom);
 for(const line of [m.divider,...m.row.filter(item=>item.separator)].filter(Boolean))assert.ok(line.width<=1,`${label}: ${line.name} é uma linha de 1px (${line.width})`);
 if(m.slot.length){
  const slot=m.row.at(-1);
  /* A área de apoio pode trazer a sua linha de 1px à esquerda. */
  for(const item of m.slot){
   assert.ok(item.left-slot.left<=1&&near(item.right,slot.right),`${label}: ${item.name} ocupa a área de apoio de lado a lado`);
   assert.ok(near(item.top,slot.top)&&near(item.bottom,slot.bottom),`${label}: ${item.name} ocupa a área de apoio de cima a baixo`);
  }
 }

 /* Sem raio de cartão nos painéis nem nas barras (o composer do tutor também
    encosta na coluna; o cartão ficou só no chat lateral). */
 for(const item of [m.references,m.sidebar,m.sidechat,m.composer,...m.column,...m.row,...m.slot,...m.readers.flatMap(r=>[r.panel,r.title,r.viewport])].filter(Boolean)){
  assert.equal(item.radius,'0px 0px 0px 0px',`${label}: ${item.name} sem raio de cartão`);
 }

 /* Alturas: 44px em cima; o cabeçalho do tutor tem duas linhas (título e
    contexto) dentro de uma faixa um pouco mais alta que --bar; as demais
    barras de painel têm 40px por linha. */
 assert.ok(near(m.header.height,HEADER),`${label}: barra superior com ${HEADER}px (${m.header.height})`);
 for(const bar of [m.chatHead,m.sidechatHead,...m.readers.map(r=>r.title)].filter(Boolean)){
  if(bar.name.includes('chat-head')){
   assert.ok(bar.height>=BAR&&bar.height<=BAR+24,`${label}: ${bar.name} tem duas linhas dentro de --bar (${bar.height})`);
   continue;
  }
  const lines=Math.round(bar.height/BAR);
  assert.ok(lines>=1&&near(bar.height,lines*BAR),`${label}: ${bar.name} tem ${BAR}px por linha (${bar.height})`);
 }
 /* Mesma linha: as barras dos leitores entre si, e a do tutor com a primeira
    barra da coluna dos leitores; o cabeçalho do chat lateral também fica na
    mesma linha (ticket #19). */
 const [lead]=m.readers;
 for(const r of m.readers){
  assert.ok(near(r.title.top,lead.title.top),`${label}: barras dos leitores na mesma linha`);
  assert.ok(near(r.title.height,BAR),`${label}: barra do leitor com uma linha de ${BAR}px (${r.title.height})`);
  assert.equal(r.hasToolsRow,false,`${label}: o leitor não tem segunda linha de ferramentas`);
 }
 /* Em janela baixa a coluna do tutor rola inteira: a barra é medida no repouso.
    Com o tutor recolhido não há barra para medir. */
 /* O `.chat-top` é sticky (`tutor-chat.css`): a barra fica no topo da vista
    mesmo quando `#chat` rolou, então a posição na tela já é a de repouso — somar
    `chatScroll` dava 6px de erro no Windows, onde a conversa rola um pouco
    mais (#165). */
 if(m.chatHead)assert.ok(near(m.chatHead.top,m.column[0].top),`${label}: barra do tutor na mesma linha da primeira barra da coluna dos leitores (${m.chatHead.top} ≠ ${m.column[0].top}; rolagem ${m.chatScroll})`);

 /* Recuo interno de 12px (o último ícone de uma barra compensa a própria folga).
    O conteúdo de `#chat` termina antes da barra de rolagem clássica, quando ela
    ocupa espaço (Windows com mouse, #165). */
 const chatRight=(m.sidebar?.right??m.vw)-(m.chatScrollbar||0);
 assertPad(label,'começo das matérias',m.navStart.left);
 if(m.tutorLabel&&m.sidebar)assertPad(label,'primeiro item do cabeçalho do tutor',m.tutorLabel.left-m.sidebar.left);
 if(m.tutorLastIcon)assertPad(label,'último ícone da barra do tutor',chatRight-m.tutorLastIcon.right);
 /* Indicador de modelo e esforço (composer Campo): embaixo da caixa, na linha
    do Vai junto, sem passar da borda direita da caixa; o título da sessão
    continua com um pedaço clicável. */
 if(m.tutorLabel)assert.ok(m.tutorLabel.width>=40,`${label}: o título da sessão segue clicável (${m.tutorLabel.width}px)`);
 if(m.indicator&&m.indicatorRow&&m.composerBox&&m.indicator.width>0){
  assert.ok(m.indicator.top>=m.composerBox.bottom-.5,`${label}: o indicador fica embaixo da caixa (${m.indicator.top} < ${m.composerBox.bottom})`);
  assert.ok(m.indicator.right<=m.composerBox.right+.5,`${label}: o indicador não passa da borda da caixa (${m.indicator.right} > ${m.composerBox.right})`);
  assert.ok(m.indicator.top>=m.indicatorRow.top-.5&&m.indicator.bottom<=m.indicatorRow.bottom+.5,`${label}: o indicador fica na linha do Vai junto`);
 }
 if(m.composer){
  /* O composer encosta na coluna de ponta a ponta: sem margem externa. */
  assert.ok(near(m.composer.left,m.sidebar.left)&&near(m.composer.right,chatRight),`${label}: o composer vai de ponta a ponta da coluna (${m.composer.left}..${m.composer.right} de ${m.sidebar.left}..${chatRight})`);
  if(m.composerBox){
   assertPad(label,'caixa de mensagem (esquerda)',m.composerBox.left-m.sidebar.left);
   assertPad(label,'caixa de mensagem (direita)',chatRight-m.composerBox.right);
   /* O texto do campo mora 12px dentro do composer: o recuo de --pad fica no
      composer, não na caixa; o placeholder não encosta na lateral. */
   if(m.prompt){
    assert.ok(m.prompt.left-m.composer.left>=12-.5,`${label}: o texto do campo respira dentro do composer (${m.prompt.left-m.composer.left}px)`);
    assert.ok(m.composer.right-m.prompt.right>=12-.5,`${label}: o texto do campo respira dentro do composer (${m.composer.right-m.prompt.right}px)`);
   }
  }
 }
 if(m.sidechatTitle)assertPad(label,'título do chat lateral',m.sidechatTitle.left-m.sidechat.left);
 if(m.sidechatLastIcon)assertPad(label,'último ícone do cabeçalho do chat lateral',m.sidechat.right-m.sidechatLastIcon.right);
 if(m.sidechatHead)assert.ok(near(m.sidechatHead.top,m.column[0].top),`${label}: cabeçalho do chat lateral na mesma linha das barras vizinhas (${m.sidechatHead.top} ≠ ${m.column[0].top})`);
 if(m.sidechatBox){
  assertPad(label,'caixa de mensagem do chat lateral (esquerda)',m.sidechatBox.left-m.sidechat.left);
  assertPad(label,'caixa de mensagem do chat lateral (direita)',m.sidechat.right-m.sidechatBox.right);
  /* Composer Campo: o escopo desce para logo abaixo da caixa, como o Vai junto. */
  assert.ok(m.sidechatScope&&m.sidechatScope.top>=m.sidechatBox.bottom-.6,`${label}: a linha de escopo fica abaixo da caixa de mensagem`);
  assert.ok(m.sidechatScope.left>=m.sidechat.left-.5&&m.sidechatScope.right<=m.sidechat.right+.5,`${label}: a linha de escopo cabe no chat lateral`);
 }
 for(const r of m.readers){
  /* Num leitor de ~250px o rótulo cede (nome acessível do painel) e o material abre a barra. */
  const first=r.label||r.select;
  assertPad(label,r.label?'rótulo do leitor':'material do leitor (sem rótulo)',first.left-r.panel.left);
  assertPad(label,'último ícone da barra do leitor',r.panel.right-r.lastIcon.right);
 }

 /* Leitor: barra e palco colados; a página preenche a largura. */
 for(const [i,r] of m.readers.entries()){
  const tag=`${label} leitor ${i+1}`,stack=[r.title,r.viewport].filter(Boolean);
  assertChain(tag,stack,'y',r.panel.top,r.panel.bottom);
  assertSpan(tag,stack,'x',r.panel.left,r.panel.right);
  if(r.viewport)assertFill(r,tag);
 }
}
/* A página (e o papel pintado nela) vai de uma borda à outra do leitor; só a
   barra de rolagem do sistema, quando ocupa espaço, pode ficar ao lado. */
export function assertFill(r,tag){
 assert.ok(r.page,`${tag}: há página`);
 assert.ok(near(r.page.left,r.viewport.left),`${tag}: a página encosta na borda esquerda do leitor (${r.page.left-r.viewport.left}px)`);
 assert.ok(near(r.page.width,r.client,1),`${tag}: a página preenche a largura útil (${r.page.width} de ${r.client})`);
 assert.ok(r.panel.width-r.page.width<=SCROLLBAR,`${tag}: a página preenche o leitor (${r.page.width} de ${r.panel.width})`);
 assert.ok(r.scrollWidth<=r.client+1,`${tag}: sem rolagem horizontal no leitor (${r.scrollWidth} de ${r.client})`);
 if(r.canvas)assert.ok(near(r.canvas.width,r.page.width,1),`${tag}: o papel ocupa a página inteira (${r.canvas.width} de ${r.page.width})`);
}
