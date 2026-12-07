import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const {idDoArxiv,baixarArxiv,tituloArxiv}=createRequire(import.meta.url)('../src/livros/arxiv.cjs');

test('arXiv: link abs/pdf/html, "arXiv:" e número puro viram o identificador',()=>{
 for(const [texto,id] of [
  ['https://arxiv.org/abs/1706.03762','1706.03762'],
  ['https://arxiv.org/abs/1706.03762v7','1706.03762v7'],
  ['arxiv.org/pdf/2401.01234','2401.01234'],
  ['https://arxiv.org/pdf/2401.01234v2.pdf','2401.01234v2'],
  ['https://www.arxiv.org/html/2401.01234v1/','2401.01234v1'],
  ['  arXiv:2401.01234 ','2401.01234'],
  ['1706.03762','1706.03762'],
  ['https://arxiv.org/abs/hep-th/9901001','hep-th/9901001'],
  ['https://arxiv.org/abs/hep-th%2F9901001','hep-th/9901001'],
  ['math.GT/0309136','math.GT/0309136'],
 ])assert.equal(idDoArxiv(texto),id,texto);
});

test('arXiv: outro site, caminho estranho ou texto qualquer não baixa nada',()=>{
 for(const texto of ['https://example.com/abs/1706.03762','https://arxiv.org.evil.com/abs/1706.03762',
  'https://arxiv.org/list/cs.LG/recent','https://arxiv.org/abs/../../etc/passwd','file:///etc/passwd',
  'attention is all you need','17060.3762','',null,undefined])assert.equal(idDoArxiv(texto),null,String(texto));
});

test('arXiv: escapes inválidos no identificador viram link inválido',()=>{
 for(const sufixo of ['%ZZ','%','%2','%C3']){
  const texto='https://arxiv.org/abs/2401.01234'+sufixo;
  assert.equal(idDoArxiv(texto),null,texto);
 }
});

const resposta=(corpo,status=200)=>new Response(corpo,{status});

test('arXiv: baixa o PDF de arxiv.org/pdf/<id>',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'arxiv-')),destino=path.join(dir,'livro.pdf');
 let pedido='';
 await baixarArxiv('1706.03762',destino,{fetch:async url=>{pedido=String(url);return resposta('%PDF-1.7\nconteúdo');}});
 assert.equal(pedido,'https://arxiv.org/pdf/1706.03762');
 assert.equal(fs.readFileSync(destino,'latin1').slice(0,5),'%PDF-');
});

test('arXiv: página de erro, resposta que não é PDF ou grande demais não viram livro',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'arxiv-')),destino=path.join(dir,'livro.pdf');
 await assert.rejects(baixarArxiv('1',destino,{fetch:async()=>resposta('não achei',404)}),/HTTP 404/);
 await assert.rejects(baixarArxiv('1',destino,{fetch:async()=>resposta('<html>captcha</html>')}),/não é um PDF/);
 await assert.rejects(baixarArxiv('1',destino,{limite:10,fetch:async()=>resposta('%PDF-'+'x'.repeat(20))}),/grande demais/);
 assert.equal(fs.existsSync(destino),false,'nada fica gravado');
});

test('arXiv: título pela API, sem quebras nem entidades; falha vira null',async()=>{
 const xml='<feed><title>ArXiv Query</title><entry><id>x</id><title>Attention Is All\n  You Need &amp; more</title></entry></feed>';
 assert.equal(await tituloArxiv('1706.03762',{fetch:async()=>resposta(xml)}),'Attention Is All You Need & more');
 assert.equal(await tituloArxiv('1',{fetch:async()=>resposta('',500)}),null);
 assert.equal(await tituloArxiv('1',{fetch:async()=>{throw Error('offline');}}),null);
 assert.equal(await tituloArxiv('1',{fetch:async()=>resposta('<feed><title>x</title></feed>')}),null);
});
