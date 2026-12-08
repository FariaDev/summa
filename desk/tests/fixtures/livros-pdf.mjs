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

function conteudo(pagina,total,anotado) {
 if(pagina===1&&total>=4)return capaPdf();
 if(pagina===total)return '0.3 g 60 160 380 400 re f';
 if(pagina===total-1)return [texto('Answers to exercises',60,700,18),texto('1.1 Use a table.',60,668),texto('1.2 Use an array.',60,644)].join('\n');
 if(anotado)return [
  texto('Chapter 1 · Arrays with annotations',60,700,22),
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
  texto('Another paragraph starts here.'+(pagina===2?' Chapter 1 · Arrays':''),60,631),texto('for i in range(4):',60,605,11,'F2'),texto('  print(i)',60,593,11,'F2'),
  '0.2 g 60 455 200 100 re f 0 g',texto('Margin note',263,521,8),texto('Exercises',60,420,15),
  texto(numero+'.1 Find the next element.',60,393),texto(numero+'.2 Count the entries.',60,379),texto(String(pagina),260,30,8),
 ].join('\n');
}

function marcadoresPdf(ref,refs) {
 const chapter=ref+1,section=ref+2,answers=ref+3,credits=ref+4;
 const dest=p=>'/Dest ['+p+' 0 R /Fit]';
 return [
  '<< /Type /Outlines /Count 4 /First '+chapter+' 0 R /Last '+credits+' 0 R >>',
  '<< /Parent '+ref+' 0 R /Next '+answers+' 0 R /First '+section+' 0 R /Last '+section+' 0 R /Count 1 /Title (Chapter 1) '+dest(refs[refs.length>=4?1:0])+' >>',
  '<< /Parent '+chapter+' 0 R /Title (Arrays) '+dest(refs[refs.length>=4?1:0])+' >>',
  '<< /Parent '+ref+' 0 R /Prev '+chapter+' 0 R /Next '+credits+' 0 R /Title (Answers to exercises) '+dest(refs.at(-2))+' >>',
  '<< /Parent '+ref+' 0 R /Prev '+answers+' 0 R /Title (Credits) '+dest(refs.at(-1))+' >>',
 ];
}

/**
 * Gera um PDF sintético, sem copiar material de curso.
 * @param {{paginas?:number,marcadores?:boolean,anotado?:boolean}} [options]
 * @example await fs.writeFile(file, gerarLivroPdf({paginas:250}));
 */
export function gerarLivroPdf({paginas=4,marcadores=true,anotado=false}={}) {
 if(paginas<3)throw RangeError('fixture espera três páginas ou mais');
 const objetos=['','', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>'];
 const refs=[];
 for(let p=1;p<=paginas;p++){
  const ref=objetos.length+1,stream=conteudo(p,paginas,anotado);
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
 if(marcadores)objetos.push(...marcadoresPdf(outline,refs));
 let pdf='%PDF-1.7\n';
 const offsets=[0];
 objetos.forEach((obj,i)=>{offsets.push(pdf.length);pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';});
 const xref=pdf.length;
 pdf+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n';
 pdf+=offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('');
 return Buffer.from(pdf+'trailer\n<< /Root 1 0 R /Size '+offsets.length+' >>\nstartxref\n'+xref+'\n%%EOF\n');
}
