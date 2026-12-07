import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import leituraHost from '../src/livros/leitura-host.cjs';
import * as marcasHost from '../src/livros/marcas-host.mts';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';

const blocos=[{pagina:1,passo:1,texto:'Capa'},{pagina:2,passo:1,texto:'Definição'},{pagina:2,passo:1,texto:'segunda linha'},
 {pagina:2,passo:2,texto:'Figura'},{pagina:2,passo:3},{pagina:3,passo:1,texto:'Ainda coberto'}];

async function livroAberto(t){
 const pasta=await fs.mkdtemp(path.join(os.tmpdir(),'livros-marcas-'));
 t.after(()=>fs.rm(pasta,{recursive:true,force:true}));
 const id='e'.repeat(64),dir=path.join(pasta,id);
 await fs.mkdir(dir);
 await fs.writeFile(path.join(dir,'livro.pdf'),gerarLivroPdf());
 await fs.writeFile(path.join(dir,'indice.json'),JSON.stringify({paginas:4,blocos,secoes:[]}));
 const leitor=leituraHost.criarLeituraHost(pasta);
 await leitor.abrir(id);
 return {id,dir,leitor,marcas:marcasHost.criarMarcasHost(leitor)};
}

test('marca e desmarca páginas sem repetir, em ordem, e grava ao lado do livro',async t=>{
 const {id,dir,marcas}=await livroAberto(t);
 assert.deepEqual(marcas.listar(id),{paginas:[],trechos:[]});
 marcas.marcar(id,{tipo:'pagina',pagina:3,marcar:true});
 marcas.marcar(id,{tipo:'pagina',pagina:1,marcar:true});
 marcas.marcar(id,{tipo:'pagina',pagina:3,marcar:true});
 assert.deepEqual(marcas.listar(id).paginas,[{pagina:1},{pagina:3}]);
 marcas.marcar(id,{tipo:'pagina',pagina:1,marcar:false});
 assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir,'marcas.json'),'utf8')).paginas,[{pagina:3}]);
 assert.throws(()=>marcas.marcar(id,{tipo:'pagina',pagina:9,marcar:true}),/pagina=9, esperado 1\.\.4/);
 assert.throws(()=>marcas.marcar(id,{tipo:'pagina',pagina:2}),/marca de página inválida/);
 assert.throws(()=>marcas.marcar(id,{tipo:'grifo'}),/tipo=grifo, esperado pagina, trecho ou remover/);
 assert.throws(()=>marcas.listar('f'.repeat(64)),/livro não aberto/);
});

test('o trecho leva o texto do índice, só do que já foi lido, e guardar de novo troca a nota',async t=>{
 const {id,leitor,marcas}=await livroAberto(t);
 assert.throws(()=>marcas.marcar(id,{tipo:'trecho',pagina:2,passo:1,nota:'x'}),/além do que já foi lido/,
  'a capa está lida, a página 2 ainda não');
 leitor.salvar(id,{pagina:2,passo:3});
 assert.throws(()=>marcas.marcar(id,{tipo:'trecho',pagina:3,passo:1}),/além do que já foi lido/,
  'a lista nunca mostra texto que ainda está sob a cortina');
 assert.throws(()=>marcas.marcar(id,{tipo:'trecho',pagina:2,passo:3}),/não tem texto/);
 const salvo=marcas.marcar(id,{tipo:'trecho',pagina:2,passo:1,nota:'  rever  ',texto:'ignorado'});
 assert.equal(salvo.trechos.length,1);
 const [trecho]=salvo.trechos;
 assert.deepEqual({...trecho,id:undefined},{id:undefined,pagina:2,passo:1,texto:'Definição\nsegunda linha',nota:'rever'},
  'o texto vem do índice, não do renderer');
 marcas.marcar(id,{tipo:'trecho',pagina:1,passo:1});
 const outra=marcas.marcar(id,{tipo:'trecho',pagina:2,passo:1,nota:'nova'});
 assert.deepEqual(outra.trechos.map(x=>[x.pagina,x.nota]),[[1,''],[2,'nova']],'mesmo passo troca a nota e a ordem segue a leitura');
 assert.equal(outra.trechos[1].id,trecho.id);
 const sobra=marcas.marcar(id,{tipo:'remover',id:trecho.id});
 assert.deepEqual(sobra.trechos.map(x=>x.pagina),[1]);
});

test('arquivo corrompido ou fora do livro vira marcas vazias ou saneadas',async t=>{
 const {id,dir,marcas}=await livroAberto(t);
 await fs.writeFile(path.join(dir,'marcas.json'),'{quebrado');
 assert.deepEqual(marcas.listar(id),{paginas:[],trechos:[]});
 const uuid='0b6f6e2a-6c39-4f3c-9a55-1d1f3c6f6a10';
 assert.deepEqual(marcasHost.sanearMarcas({paginas:[{pagina:2},{pagina:2},{pagina:0},{pagina:'3'}],
  trechos:[{id:uuid,pagina:2,passo:1,texto:'T',nota:5},{id:'../x',pagina:2,passo:1,texto:'T'},{id:uuid,pagina:9,passo:1,texto:'T'}]},4),
  {paginas:[{pagina:2}],trechos:[{id:uuid,pagina:2,passo:1,texto:'T',nota:''}]});
});
