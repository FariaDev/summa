const escapePdf=s=>s.replace(/[()\\]/g,'\\$&');
const texto=(s,x,y,size=11,font='F1')=>['BT /'+font,size,'Tf',x,y,'Td ('+escapePdf(s)+') Tj ET'].join(' ');

function capaPdf() {
 return [
  '0.98 0.97 0.94 rg 0 0 540 792 re f',
  '0.60 0.14 0.12 rg',texto('Algorithms',48,660,62,'F3'),
  '0.10 0.10 0.10 rg',texto('in practice',48,587,72,'F3'),
  texto('Synthetic test edition',48,95,22,'F1'),
 ].join('\n');
}

function conteudo(pagina,total,anotado,bordas=false) {
 if(pagina===1&&total>=4)return capaPdf();
 if(pagina===total)return '0.3 g 60 160 380 400 re f';
 if(pagina===total-1&&bordas)return [texto('Answers to exercises',60,700,18),
  texto('1.1 Use a table.',60,668),texto('1.2 Use an array.',60,644),texto('1.3 Sort first.',60,620),
  texto('1.4 Count twice.',60,596),texto('1.5 Use the last.',60,572),texto('1.6 Use the middle.',60,548),
  texto('1.7 Count again.',60,524),texto('1.8 Find the first.',60,500),texto('1.9 Sort descending.',60,476),
  texto('1.10 Count the rest.',60,452),texto('1.11 Use the head.',60,428),texto('1.12 Stop at zero.',60,404)].join('\n');
 if(pagina===total-1)return [texto('Answers to exercises',60,700,18),texto('1.1 Use a table.',60,668),texto('1.2 Use an array.',60,644)].join('\n');
 if(bordas&&pagina===2&&total===4)return [
  /* Seis exercícios colados no topo e seis no fundo, logo dentro da zona que
     o índice lê (base entre 7% e 94% da altura, indice-linhas.mjs): mais
     perto da borda que isso a linha nem vira bloco. A página é marcada como
     exercícios pelo marcador "Exercises" do outline (marcadoresPdf), então
     não precisa de título na zona cega. O grupo de seis, espalhado a 32px,
     estoura a folha nas duas pontas (#687). */
  texto('1.1 Find the next element.',60,736,9),texto('1.2 Count the entries.',60,727,9),
  texto('1.3 Sort the values.',60,718,9),texto('1.4 Count the entries.',60,709,9),
  texto('1.5 Find the last element.',60,700,9),texto('1.6 Use the middle value.',60,691,9),
  texto('This paragraph describes an algorithm.',60,400),texto('Its second line stays together.',60,386),
  /* Os marcadores "Chapter 1"/"Arrays" do outline precisam casar com texto
     da p. 2 para o sumário ser aceito sem o diálogo de confirmação; em
     corpo 11 são texto (não título), então não desligam a seção marcada. */
  texto('Chapter 1',60,360),texto('Arrays',60,344),
  texto('1.7 Count the entries.',60,93,9),texto('1.8 Find the first element.',60,84,9),
  texto('1.9 Sort the values.',60,75,9),texto('1.10 Count the entries.',60,66,9),
  texto('1.11 Find the last element.',60,57,9),texto('1.12 Use the middle value.',60,48,9),
 ].join('\n');
 if(anotado)return [
  texto('Chapter 1 - Arrays with annotations',60,700,22),
  texto('Arrays',60,680,11),
  texto('The loop walks the whole array.',60,666),
  texto('for i in range(len(items)):',60,620,11,'F2'),texto('  item = items[i]',60,607,11,'F2'),
  texto('Indices start at zero.',72,583,8),
  texto('  print(item)',60,554,11,'F2'),texto('  total += item',60,541,11,'F2'),
  texto('The loop visits each entry once.',60,503),texto('The sum is stored in total.',60,489),
 ].join('\n');
 const numero=pagina-(total>=4?1:0);
 return [
  texto('SYNTHETIC RUNNING HEAD',60,775,8),texto('Chapter 1 · Arrays',300,775,8),texto('Algorithms in practice',60,700,22),
  texto('This paragraph describes an algorithm.',60,670),texto('Its second line stays together.',60,656),
  texto('Chapter 1',60,631),texto('Arrays',60,617),texto('for i in range(4):',60,605,11,'F2'),texto('  print(i)',60,593,11,'F2'),
  '0.2 g 60 455 200 100 re f 0 g',texto('Margin note',263,521,8),texto('Exercises',60,420,15),
  texto(numero+'.1 Find the next element.',60,393),texto(numero+'.2 Count the entries.',60,379),texto(String(pagina),260,30,8),
 ].join('\n');
}

function marcadoresPdf(ref,refs,bordas=false) {
 const chapter=ref+1,section=ref+2,answers=ref+(bordas?4:3),credits=answers+1,exercises=ref+3;
 const dest=p=>'/Dest ['+p+' 0 R /Fit]';
 const paginaDoCapitulo=dest(refs[refs.length>=4?1:0]);
 const itens=[
  '<< /Type /Outlines /Count '+(bordas?5:4)+' /First '+chapter+' 0 R /Last '+credits+' 0 R >>',
  '<< /Parent '+ref+' 0 R /Next '+answers+' 0 R /First '+section+' 0 R /Last '+(bordas?exercises:section)+' 0 R /Count '+(bordas?2:1)+' /Title (Chapter 1) '+paginaDoCapitulo+' >>',
  '<< /Parent '+chapter+(bordas?' /Next '+exercises+' 0 R':'')+' /Title (Arrays) '+paginaDoCapitulo+' >>',
 ];
 if(bordas)itens.push('<< /Parent '+chapter+' 0 R /Prev '+section+' 0 R /Title (Exercises) '+paginaDoCapitulo+' >>');
 itens.push(
  '<< /Parent '+ref+' 0 R /Prev '+chapter+' 0 R /Next '+credits+' 0 R /Title (Answers to exercises) '+dest(refs.at(-2))+' >>',
  '<< /Parent '+ref+' 0 R /Prev '+answers+' 0 R /Title (Credits) '+dest(refs.at(-1))+' >>',
 );
 return itens;
}

/**
 * Gera um PDF sintético, sem copiar material de curso.
 * @param {{paginas?:number,marcadores?:boolean,anotado?:boolean,bordas?:boolean}} [options]
 * @example await fs.writeFile(file, gerarLivroPdf({paginas:250}));
 */
export function gerarLivroPdf({paginas=4,marcadores=true,anotado=false,bordas=false}={}) {
 if(paginas<3)throw RangeError('fixture espera três páginas ou mais');
 const objetos=['','', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>'];
 const refs=[];
 for(let p=1;p<=paginas;p++){
  const ref=objetos.length+1,stream=conteudo(p,paginas,anotado,bordas);
  refs.push(ref);
  objetos.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 540 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents '+(ref+1)+' 0 R >>');
  objetos.push('<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream');
 }
 objetos[1]='<< /Type /Pages /Count '+paginas+' /Kids ['+refs.map(r=>r+' 0 R').join(' ')+'] >>';
 const fonteCapa=objetos.length+1;
 objetos[refs[0]-1]=objetos[refs[0]-1].replace('/F2 4 0 R','/F2 4 0 R /F3 '+fonteCapa+' 0 R');
 objetos.push('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold >>');
 const outline=objetos.length+1;
 objetos[0]='<< /Type /Catalog /Pages 2 0 R '+(marcadores?'/Outlines '+outline+' 0 R':'')+' >>';
 if(marcadores)objetos.push(...marcadoresPdf(outline,refs,bordas));
 let pdf='%PDF-1.7\n';
 const offsets=[0];
 objetos.forEach((obj,i)=>{offsets.push(pdf.length);pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';});
 const xref=pdf.length;
 pdf+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n';
 pdf+=offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('');
 return Buffer.from(pdf+'trailer\n<< /Root 1 0 R /Size '+offsets.length+' >>\nstartxref\n'+xref+'\n%%EOF\n');
}
