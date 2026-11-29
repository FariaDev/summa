import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {blocosPorPagina,trilha,pontoExibido,ateFimDaTela} from '../src/livros/leitura-dados.mjs';
import leituraHost from '../src/livros/leitura-host.cjs';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';

const blocos=[{pagina:1,passo:1},{pagina:1,passo:1},{pagina:2,passo:1},{pagina:2,passo:2}];

test('seções pesam passos distintos e enchem a tela sem ultrapassar o próximo passo',()=>{
 assert.deepEqual([...blocosPorPagina(blocos).values()].map(b=>b.length),[2,2]);
 const secoes=trilha({secoes:[{titulo:'Capítulo',pagina:1,nivel:1},{titulo:'Subseção',pagina:2,nivel:2}],paginas:2},[0,1,3]);
 assert.deepEqual(secoes.map(({capitulo,inicio,total})=>[capitulo,inicio,total]),[[1,0,1],[1,1,2]]);
 assert.equal(ateFimDaTela([20,50,160],1,100),2);
 assert.equal(ateFimDaTela([20,50,160],2,100),3);
 assert.deepEqual(pontoExibido(1,2),{pagina:1,passo:2});
});

test('salva cursor, preferências e máximo sem recuar na mesma página nem ao voltar',async t=>{
 const pasta=await fs.mkdtemp(path.join(os.tmpdir(),'livros-leitura-'));
 t.after(()=>fs.rm(pasta,{recursive:true,force:true}));
 const id='a'.repeat(64),dir=path.join(pasta,id);
 await fs.mkdir(dir);
 const pdf=gerarLivroPdf();
 await fs.writeFile(path.join(dir,'livro.pdf'),pdf);
 await fs.writeFile(path.join(dir,'indice.json'),JSON.stringify({paginas:4,blocos}));
 const indice={paginas:4,blocos,secoes:[{pagina:1,nivel:1,titulo:'Um'},{pagina:2,nivel:1,titulo:'Dois'}]};
 assert.deepEqual(leituraHost.resumoLeitura(dir,indice),{progresso:0,capitulo:1,secao:'Um'});
 const leitor=leituraHost.criarLeituraHost(pasta);
 await assert.rejects(()=>leitor.abrir('../livro'),/id inválido/);
 assert.throws(()=>leitor.salvar(id,{}),/livro não aberto/);
 assert.deepEqual((await leitor.abrir(id)).pdf,pdf);
 leitor.salvar(id,{pagina:2,passo:1});
 assert.deepEqual(leituraHost.resumoLeitura(dir,indice),{progresso:2/3,capitulo:2,secao:'Dois'});
 leitor.salvar(id,{pagina:2,passo:2});
 leitor.salvar(id,{pagina:2,passo:1});
 leitor.salvar(id,{pagina:3,passo:0});
 const salvo=leitor.salvar(id,{pagina:1,passo:100,inverter:true,ativa:false});
 assert.deepEqual(salvo,{pagina:1,leuAte:{pagina:2,passo:2},inverter:true,ativa:false});
 assert.deepEqual(leituraHost.resumoLeitura(dir,indice),{progresso:1,capitulo:1,secao:'Um'});
 const reiniciado=await leituraHost.criarLeituraHost(pasta).abrir(id);
 assert.equal(reiniciado.leitura.pagina,1);
 assert.equal(reiniciado.leitura.leuAte.passo,2);
 assert.equal(reiniciado.leitura.inverter,true);
});
