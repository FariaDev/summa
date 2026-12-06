import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import vm from 'node:vm';
import {displayUserText,contentParts} from '../text.mjs';
const {placeWindow,sessionStartedFromPath,formatSessionLabel,sessionPreviewFromJsonl,imageCandidates}=createRequire(import.meta.url)('../lib.cjs');

function loadLibOnWindows(){
 const url=new URL('../lib.cjs',import.meta.url);
 const load=createRequire(url);
 const module={exports:{}};
 const require=id=>id==='node:path'?path.win32:load(id);
 vm.runInNewContext(fs.readFileSync(url,'utf8'),{require,module,process:{platform:'win32'}});
 return module.exports;
}

test('propriedade: uma imagem em URL do Windows equivale ao caminho com drive (#130)',()=>{
 const {imageCandidates:windowsCandidates}=loadLibOnWindows();
 for(const drive of ['C','D','z']){
  const learningRoot=`${drive}:/Study notes`;
  for(const name of ['a.png','a # b.png','100%.jpg']){
   const absolute=path.win32.join(learningRoot,'figuras',name);
   const url=`file:///${drive}:/Study%20notes/figuras/${encodeURIComponent(name)}`;
   assert.equal(Array.from(windowsCandidates(url,{learningRoot})).join(),absolute,url);
   assert.deepEqual(Array.from(windowsCandidates(absolute,{learningRoot})),[absolute]);
  }
 }
});

/* Geometria real do autor: interna 2560x1664 à direita (x=0), LG 1920x1080 à
   esquerda (x negativo). O interno é o primário. */
const INTERNA={id:1,internal:true,workArea:{x:0,y:0,width:2560,height:1664}};
const EXTERNO={id:2,internal:false,workArea:{x:-1920,y:-292,width:1920,height:1080}};

test('placeWindow manda para o externo mesmo com bounds salvos no interno',()=>{
 const saved={x:100,y:100,width:1600,height:1020};
 const placed=placeWindow([INTERNA,EXTERNO],1,saved);
 assert.equal(placed.x,-1900);
 assert.equal(placed.y,-272);
 assert.equal(placed.width,1600);
 assert.equal(placed.height,1020);
});

test('placeWindow mantém os bounds salvos quando já estão na tela alvo',()=>{
 const saved={x:-1900,y:-272,width:1500,height:900};
 assert.deepEqual(placeWindow([INTERNA,EXTERNO],1,saved),saved);
});

test('placeWindow prefere o externo quando não há bounds salvos',()=>{
 const placed=placeWindow([INTERNA,EXTERNO],1,null);
 assert.equal(placed.x,-1900);
 assert.equal(placed.y,-272);
 assert.ok(placed.width<=1920);
});

test('placeWindow respeita a marca internal (externo como primário)',()=>{
 const saved={x:100,y:100,width:1600,height:1020};
 const placed=placeWindow([INTERNA,EXTERNO],2,saved);
 assert.equal(placed.x,-1900);
 assert.equal(placed.y,-272);
});

test('placeWindow sem externo mantém os bounds salvos do interno',()=>{
 const saved={x:120,y:80,width:1600,height:1020};
 assert.deepEqual(placeWindow([INTERNA],1,saved),saved);
});

test('placeWindow falls back to the primary display alone',()=>{
 const placed=placeWindow([{id:1,workArea:{x:0,y:0,width:1440,height:900}}],1,null);
 assert.equal(placed.x,20);
 assert.equal(placed.y,20);
});

test('placeWindow recusa a janela que só encosta 20 px no notebook (monitor removido)',()=>{
 const saved={x:-1900,y:100,width:1920,height:1020};
 assert.deepEqual(placeWindow([INTERNA],1,saved),{x:20,y:20,width:1600,height:1020},'um encosto de 20 px não conta como janela visível');
});

test('placeWindow recusa a janela com a barra de título acima da área útil',()=>{
 const saved={x:120,y:-40,width:1600,height:1020};
 assert.deepEqual(placeWindow([INTERNA],1,saved),{x:20,y:20,width:1600,height:1020},'sem barra de título não há como agarrar a janela');
});

test('propriedade: depois de desconectar um monitor, encostar não basta para restaurar a janela (#40)',()=>{
 for(const x of [-1400,0,800]){
  const display={id:1,internal:true,workArea:{x,y:-300,width:1440,height:900}};
  for(const width of [200,600,1000]){
   for(const visible of [1,Math.floor(width/2)-1,Math.floor(width/2),width]){
    const saved={x:x-width+visible,y:-200,width,height:500};
    const shown=placeWindow([display],1,saved);
    if(visible*2>=width)assert.deepEqual(shown,saved);
    else assert.equal(shown.x,x+20,`x=${x}, largura=${width}, visível=${visible}`);
   }
  }
 }
});

test('placeWindow mantém a janela inteira dentro da tela alvo',()=>{
 const saved={x:120,y:0,width:1600,height:1020};
 assert.deepEqual(placeWindow([INTERNA],1,saved),saved);
});


test('displayUserText hides conferir commands and reference appendices',()=>{
 assert.equal(displayUserText('/conferir Confira minha resolução e indique o primeiro erro relevante.'),'Conferir Xournal++');
 assert.equal(displayUserText('/conferir Olha o passo 3'),'Conferir Xournal++\nOlha o passo 3');
 assert.equal(displayUserText('quanto vale o limite?\n\n[Referências abertas na mesa, indicadas pelo usuário como contexto: "/tmp/a.pdf#page=1".]'),'quanto vale o limite?');
 assert.equal(displayUserText('quanto vale?\n\n[Contexto da sessão na Mesa: matéria: "Cálculo I"; exercício ativo: "Lista 2 · 7b".]\n\n[Referências abertas na mesa, indicadas pelo usuário como contexto: "/tmp/a.pdf#page=1".]'),'quanto vale?');
 /* Bloco atual (core/studycontext.bend): some inteiro, inclusive a linha da
    captura, e o texto do usuário fica. */
 assert.equal(displayUserText('confere minha resposta\n\n[Contexto da Mesa]\n- matéria: Cálculo I\n- exercício ativo: Lista 3\n- referências abertas na mesa (abertas, não lidas por você):\n  · /tmp/a.pdf#page=1\ncaptura desta mensagem: janela do Xournal++ às 14:32, do exercício Lista 3'),'confere minha resposta');
 assert.equal(displayUserText('how much?\n\n[Desk context]\n- course: Calculus I\n- active exercise: List 3'),'how much?','o bloco em inglês também sai (#41)');
 /* `displayUserText` vale para toda fala do aluno: um marcador no meio da
    frase é texto dele e fica. O bloco interno só sai quando abre em `\n\n`. */
 assert.equal(displayUserText('como usar [Desk context] no meio da frase?'),'como usar [Desk context] no meio da frase?','marcador no meio da fala não é corte');
 assert.equal(displayUserText('o bloco [Contexto da Mesa] aparece no texto'),'o bloco [Contexto da Mesa] aparece no texto','e o em português idem');
assert.match(displayUserText('x\n\n[Conferência visual solicitada pelo usuário; captura de Xournal++]'),/Conferir Xournal\+\+/);
});

test('contentParts extracts text and image payloads',()=>{
 assert.deepEqual(contentParts({content:'oi'}),{text:'oi',images:[]});
 const parts=contentParts({content:[{type:'text',text:'foto'},{type:'image',mimeType:'image/png',data:'abc'}]});
 assert.equal(parts.text,'foto');
 assert.equal(parts.images[0],'data:image/png;base64,abc');
});

test('imageCandidates only resolves image files inside the learning root',()=>{
 const root=path.resolve('/vault/desk/.runtime/learning');
 const options={learningRoot:root,roots:[path.resolve('/vault'),path.resolve('/vault/desk')]};
 const asset=path.join(root,'Courses','Calculus I','Sessions','Assets','1','plot.png');
 assert.deepEqual(imageCandidates('file:///vault/desk/.runtime/learning/Courses/Calculus%20I/Sessions/Assets/1/plot.png',options),[asset]);
 assert.deepEqual(imageCandidates(pathToFileURL(asset).href,options),[asset]);
 assert.deepEqual(imageCandidates('desk/.runtime/learning/Courses/Calculus I/Sessions/Assets/1/plot.png',options),[asset]);
 assert.deepEqual(imageCandidates(`<${asset}>`,options),[asset]);
 assert.deepEqual(imageCandidates(asset.replace('.png','.svg'),options),[asset.replace('.png','.svg')]);
 assert.deepEqual(imageCandidates('/etc/passwd.png',options),[]);
 assert.deepEqual(imageCandidates('/vault/desk/.runtime/learning-extra/plot.png',options),[]);
 assert.deepEqual(imageCandidates(pathToFileURL(path.resolve('/vault/desk/.runtime/learning-extra/plot.png')).href,options),[]);
 assert.deepEqual(imageCandidates(path.join(root,'plot.pdf'),options),[]);
 assert.deepEqual(imageCandidates('https://example.com/plot.png',options),[]);
});

test('imageCandidates preserves filesystem punctuation and decodes only file URLs',()=>{
 const root=path.resolve('/vault/learning');
 const options={learningRoot:root,roots:[root]};
 for(const name of ['Aula #3.png','100%25.png','question?.png','encoded%23.png']){
  const asset=path.join(root,name);
  assert.deepEqual(imageCandidates(asset,options),[asset]);
  assert.deepEqual(imageCandidates(`./${name}`,options),[asset]);
  assert.deepEqual(imageCandidates(`${pathToFileURL(asset)}?download=1#preview`,options),[asset]);
 }
 assert.deepEqual(imageCandidates('',options),[]);
 assert.deepEqual(imageCandidates(null,options),[]);
 if(process.platform!=='win32')assert.deepEqual(imageCandidates('file:///vault/learning/bad%ZZ.png',options),[path.join(root,'bad%ZZ.png')]);
});

test('propriedade: path e URL de imagem preservam o mesmo nome literal (#128)',()=>{
 const root=path.resolve('/vault/learning'),options={learningRoot:root,roots:[root]};
 for(const first of ['#','%23','%25','?',' ','á']){
  for(const second of ['','#','%20','?']){
   for(const ext of ['.png','.svg','.JPEG']){
    const name=`a${first}${second}b${ext}`,asset=path.join(root,name);
    for(const input of [asset,`./${name}`,`${pathToFileURL(asset)}?q=x#preview`]){
     assert.deepEqual(imageCandidates(input,options),[asset],JSON.stringify(input));
    }
   }
  }
 }
});

test('session labels use the jsonl timestamp and first user line',()=>{
 const path='/tmp/pi-1700000000000.jsonl';
 assert.equal(sessionStartedFromPath(path),1700000000000);
 const raw='{"type":"message","message":{"role":"user","content":[{"type":"text","text":"/conferir x"}]}}\n';
 assert.equal(sessionPreviewFromJsonl(raw),'Conferir Xournal++');
 assert.match(formatSessionLabel({path,started:1700000000000,preview:'Conferir Xournal++'}),/Conferir/);
});

test('o rótulo da sessão não mostra o bloco de contexto da Mesa (#165)',()=>{
 const preview='me dá um quiz de teste\n\n[Contexto da Mesa]\n- matéria: Cálculo I\n- referências abertas na mesa (abertas, não lidas por você):\n  · /tmp/a.pdf#page=1';
 const label=formatSessionLabel({path:'/tmp/x.jsonl',started:1700000000000,preview});
 assert.doesNotMatch(label,/Contexto da Mesa/,'o bloco apenso não vai para a lista de sessões');
 assert.match(label,/me dá um quiz de teste/,'a fala do aluno continua no rótulo');
});
