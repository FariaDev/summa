/* Acervo de material difícil para os Livros (#517–#520). O leitor passou nos
   testes por muito tempo só com o livro sintético comportado (`livros-pdf.mjs`:
   uma coluna, marcadores, capítulos limpos). O que quebra no uso real é o que
   não é comportado: artigo em duas colunas sem marcadores, lista numerada com
   o primeiro item cortado no hífen de fim de linha, livro escaneado sem texto.
   Cada gerador devolve os bytes de um PDF sintético, sem copiar material de
   ninguém, e a lista de `ACERVO` diz o que o fluxo tem de provar com ele. */

const escapar=s=>s.replace(/[()\\]/g,'\\$&');
const texto=(s,x,y,size,fonte)=>`BT /${fonte} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (${escapar(s)}) Tj ET`;

/* Quebra gulosa em `max` caracteres. Um "~" marca onde a palavra pode ser
   hifenizada: se ela não cabe inteira, a linha fecha no último "~" que cabe,
   com hífen, como o TeX faz. */
function quebrar(frase,max) {
 const linhas=[];
 let atual='';
 for(const palavra of frase.split(' ')){
  const inteira=palavra.replace(/~/g,'');
  if((atual?atual.length+1:0)+inteira.length<=max){atual+=(atual?' ':'')+inteira;continue;}
  const partes=palavra.split('~');
  let cabe='',i=0;
  while(i<partes.length-1&&(atual?atual.length+1:0)+(cabe+partes[i]).length+1<=max)cabe+=partes[i++];
  if(cabe&&partes.length>1){
   linhas.push((atual?atual+' ':'')+cabe+'-');
   atual=partes.slice(i).join('');
  }else{
   linhas.push(atual);
   atual=inteira;
  }
 }
 if(atual)linhas.push(atual);
 return linhas;
}

const COLUNAS=[{x:54,largura:240},{x:318,largura:240}];
const CORPO=9.5,ENTRELINHA=11.6,CHARS=62;

/** @param {Array<[string,string]>} blocos pares [tipo, conteúdo] de uma coluna */
function colunaDe(blocos,x,topo) {
 const saida=[];
 let y=topo;
 for(const [tipo,conteudo] of blocos){
  if(tipo==='titulo'){y-=ENTRELINHA*.7;saida.push(texto(conteudo,x,y,CORPO,'F2'));y-=ENTRELINHA*1.15;continue;}
  const recuo=tipo==='item'?14:0;
  quebrar(conteudo,CHARS-(recuo?3:0)).forEach((linha,i)=>{
   saida.push(texto(linha,x+(tipo==='item'&&i>0?recuo:0),y,CORPO,'F1'));
   y-=ENTRELINHA;
  });
  y-=ENTRELINHA*.35;
 }
 return saida;
}

const PAGINA_1=[
 [
  ['titulo','Abstract'],
  ['texto','Readers of research papers rarely get taught how to read them. This short note describes a method in three passes that gets a reader from a first impression to a working understand~ing of the paper, spending time only where it pays.'],
  ['titulo','1. Introduction'],
  ['texto','A paper is read for many reasons: to review it, to place it in a field, or to learn a technique. Each purpose asks for a different depth, and a fixed order of passes keeps the reader from sinking an afternoon into a paper that did not deserve it.'],
  ['titulo','2. The three-pass approach'],
  ['texto','The key idea is that you read the paper in up to three passes, instead of starting at the beginning and plowing your way to the end. Each pass accomplishes specific goals and builds upon the previous pass.'],
  ['titulo','2.1 The first pass'],
  ['texto','The first pass is a quick scan to get a bird\'s-eye view of the paper. It takes about five minutes and ends with five answers, after the following steps:'],
  ['item','1. Carefully read the title, abstract, and introduction of the paper.'],
  ['item','2. Read the section and sub-section headings, but ignore everything else.'],
  ['item','3. Glance at the mathematical content to determine the underlying theoretical framework.'],
  ['item','4. Glance over the references, mentally ticking off the ones you have already read.'],
  ['item','5. Read the conclusions at the end of the paper.'],
 ],
 [
  ['texto','At the end of the first pass you should be able to answer the five Cs: category, context, correctness, contributions and clarity. With them you can decide whether to read on.'],
  ['titulo','2.2 The second pass'],
  ['texto','In the second pass, read the paper with greater care, but ignore details such as the proofs. It helps to jot down the key points, or to make comments in the margins, as you read.'],
  ['item','1. Look carefully at the figures, diagrams and other illus~trations in the paper. Pay special attention to graphs and ask whether the axes are labeled and the results shown with error bars.'],
  ['item','2. Remember to mark relevant unread references for fur~ther reading; this is a good way to learn more about the background of the paper.'],
  ['item','3. Check whether the results are statistically sig~nificant before you trust any claim built on them.'],
 ],
];

const PAGINA_2=[
 [
  ['texto','The second pass should take up to an hour for an experienced reader. After this pass you should be able to grasp the content of the paper and summarize its main thrust to someone else, with supporting evidence.'],
  ['titulo','2.3 The third pass'],
  ['texto','To fully understand a paper, particularly if you are a reviewer, you must virtually re-implement it: making the same assump~tions, you recreate the work and compare it with the original.'],
  ['texto','This pass can take about four or five hours for a beginner. At its end you should be able to reconstruct the entire structure of the paper from memory, as well as its strong and weak points.'],
 ],
 [
  ['titulo','3. Doing a literature survey'],
  ['texto','Paper-reading skills are put to the test in doing a literature survey. Use a search engine to find three to five recent papers in the area, read each with one first pass, and follow the shared citations.'],
  ['item','1. Read the surveys and the shared citations first.'],
  ['item','2. Go to the key researchers\' sites and read their recent work.'],
  ['titulo','References'],
  ['texto','[1] A. Author. How papers are read. Journal of Synthetic Examples, 12(3):1-9, 2026.'],
 ],
];

/**
 * Monta o PDF a partir de objetos já numerados e das páginas de conteúdo.
 * @param {string[]} conteudos fluxo de cada página
 * @param {{mediaBox?:number[]}} [opcoes]
 */
function montar(conteudos,{mediaBox=[0,0,612,792]}={}) {
 const objetos=['','','<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>','<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold >>'];
 const refs=[];
 for(const fluxo of conteudos){
  const ref=objetos.length+1;
  refs.push(ref);
  objetos.push(`<< /Type /Page /Parent 2 0 R /MediaBox [${mediaBox.join(' ')}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${ref+1} 0 R >>`);
  objetos.push(`<< /Length ${fluxo.length} >>\nstream\n${fluxo}\nendstream`);
 }
 objetos[0]='<< /Type /Catalog /Pages 2 0 R >>';
 objetos[1]=`<< /Type /Pages /Count ${refs.length} /Kids [${refs.map(r=>r+' 0 R').join(' ')}] >>`;
 let pdf='%PDF-1.7\n';
 const offsets=[];
 objetos.forEach((obj,i)=>{offsets.push(pdf.length);pdf+=`${i+1} 0 obj\n${obj}\nendobj\n`;});
 const xref=pdf.length;
 pdf+=`xref\n0 ${offsets.length+1}\n0000000000 65535 f \n`+offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('');
 return Buffer.from(`${pdf}trailer\n<< /Root 1 0 R /Size ${offsets.length+1} >>\nstartxref\n${xref}\n%%EOF\n`);
}

function paginaDeArtigo(colunas,cabecalho) {
 const partes=colunas.map((blocos,i)=>colunaDe(blocos,COLUNAS[i].x,cabecalho?650:700));
 return [...(cabecalho||[]),...partes.flat()].join('\n');
}

/**
 * Artigo científico de duas páginas em duas colunas, sem marcadores no PDF,
 * com seções em negrito do tamanho do corpo e listas numeradas ("1. …") cujo
 * primeiro corte de linha cai no hífen de fim de linha. É o caso do `howtoread`
 * que o Lucas abriu (#517–#520).
 * @example fs.writeFileSync(arquivo, gerarArtigoDuasColunas());
 */
export function gerarArtigoDuasColunas() {
 const cabecalho=[
  texto('A Practical Method for Reading Papers',160,722,17,'F2'),
  texto('A. Author and B. Writer',250,700,10,'F1'),
  texto('Synthetic University',255,686,10,'F1'),
 ];
 return montar([paginaDeArtigo(PAGINA_1,cabecalho),paginaDeArtigo(PAGINA_2)]);
}

/**
 * Artigo de uma coluna com lista curta: o item "3. Read the conclusions" não
 * tem linha partida nem hífen, e o de baixo começa em maiúscula. É a lista do
 * Keshav, que virava capítulo e desalinhava a numeração das seções (#517).
 * @example fs.writeFileSync(arquivo, gerarArtigoComListaCurta());
 */
export function gerarArtigoComListaCurta() {
 const blocos=[
  ['titulo','1. Introduction'],
  ['texto','The first pass ends with the following steps:'],
  ['item','1. Read the title.'],
  ['item','2. Read the section headings.'],
  ['item','3. Read the conclusions'],
  ['item','4. Glance over the references, mentally ticking off the ones you have already read.'],
  ['titulo','2. Method'],
  ['texto','A section between lists stays a section, even at the body size.'],
  ['titulo','2.1 A subsection'],
  ['texto','The subsection keeps its number in the summary.'],
  ['titulo','References'],
  ['texto','[1] A. Author. How lists are read. Journal of Synthetic Examples, 1(1):1-2, 2026.']
 ];
 return montar([colunaDe(blocos,COLUNAS[0].x,700).join('\n')]);
}

/**
 * Livro escaneado: páginas só com imagem (um retângulo cheio no lugar do
 * texto), nenhum marcador. O índice tem de dizer que não há texto, em vez de
 * inventar capítulos.
 * @param {number} [paginas]
 * @example fs.writeFileSync(arquivo, gerarLivroEscaneado(4));
 */
export function gerarLivroEscaneado(paginas=4) {
 return montar(Array.from({length:paginas},()=>'0.55 g 54 120 504 560 re f'));
}

/**
 * O que cada item do acervo tem de provar. `npm test` confere esta lista
 * contra os geradores; o teste de janela abre os mesmos arquivos.
 */
export const ACERVO=[
 {id:'artigo-duas-colunas',gerar:gerarArtigoDuasColunas,prova:'seções reais, lista numerada como texto, hífen unido, progresso 0 na página 1'},
 {id:'artigo-lista-curta',gerar:gerarArtigoComListaCurta,prova:'item curto de lista não vira capítulo nem desalinha as seções'},
 {id:'livro-escaneado',gerar:gerarLivroEscaneado,prova:'sem texto: nenhum capítulo inventado'},
];
