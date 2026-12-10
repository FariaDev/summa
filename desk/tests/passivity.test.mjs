import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createPassivityTracker,passivityAttempt} from '../src/chat/passivity.mjs';
import {addPassivityDismissal,cleanDismissals,passivityLimit} from '../src/passivity-calibration.mjs';
import {pickContextNotice} from '../src/context-notice.mjs';

test('o método do autor é tentativa mesmo pedindo a parte mecânica',()=>{
 for(const input of [
  {text:'Eu faria por substituição u = x², faz a conta pra mim'},
  {text:'x + y'}, {text:'$x$'}, {text:'\\frac{a}{b}'},
  {text:'Eu começaria separando os dois termos e então substituiria o valor inicial'},
  {image:true},{notebookChanged:true},{quiz:true},
 ])assert.equal(passivityAttempt(input),true,JSON.stringify(input));
 assert.equal(passivityAttempt({text:'e agora?'}),false);
 assert.equal(passivityAttempt({text:'eu tentei fazer usando o caminho que apareceu na última aula'}),false);
});

test('só respostas completas da questão ativa contam; um Conferir zera',()=>{
 const tracker=createPassivityTracker(()=>{});
 const send=(question,options={},facts={mtime:null,limit:4},answered=true)=>{
  const resolve=tracker.start({key:'calc',question,text:'e agora?',...options});
  tracker.settle(answered);
  resolve(facts);
 };
 const notice=()=>tracker.notice('calc','Limites');
 for(let n=0;n<4;n++)send('',{},null);
 assert.equal(notice(),null);
 send('Limites',{},undefined,false);
 for(let n=0;n<3;n++)send('Limites');
 assert.equal(notice(),null);
 send('Limites',{image:true});
 for(let n=0;n<3;n++)send('Limites');
 assert.equal(notice(),null);
 send('Limites');
 assert.equal(notice().limit,4);
 tracker.dismiss('calc');
 for(let n=0;n<8;n++)send('Limites');
 assert.equal(notice(),null);
});

test('a mudança do mesmo .xopp zera e só cabe um aviso por sessão',()=>{
 const tracker=createPassivityTracker(()=>{});
 const send=(mtime,quiz=false)=>{
  tracker.start({key:'calc',question:'Derivadas',notebook:'/xopp',text:'e agora?',quiz})({mtime,limit:4});
  tracker.settle(true);
 };
 const notice=()=>tracker.notice('calc','Derivadas');
 for(let n=0;n<3;n++)send(10);
 send(11);
 assert.equal(notice(),null);
 for(let n=0;n<4;n++)send(11);
 assert.equal(notice().limit,4);
 send(11,true);
 for(let n=0;n<4;n++)send(11);
 assert.equal(notice(),null);
});

test('duas dispensas próximas só calibram a origem correspondente; 30 dias restauram',()=>{
 const one=addPassivityDismissal({},20,false);
 assert.equal(passivityLimit(one,20,false),4);
 assert.equal(passivityLimit(addPassivityDismissal(one,34,false),34,false),4);
 const two=addPassivityDismissal(one,33,false);
 assert.equal(passivityLimit(two,33,false),6);
 assert.equal(passivityLimit(two,62,false),6);
 assert.equal(passivityLimit(two,63,false),4);
 assert.equal(passivityLimit(two,33,true),4);
 assert.deepEqual(cleanDismissals({exercise:{day:-1},reviewRedo:{day:9,raised:'yes'},other:{day:8}}),{reviewRedo:{day:9,raised:false}});
 const tracker=createPassivityTracker(()=>{});
 for(let reply=1;reply<=6;reply++){
  tracker.start({key:'calc',question:'Limites'})({limit:passivityLimit(two,33,false)});
  tracker.settle(true);
  assert.equal(tracker.notice('calc','Limites')?.limit,reply<6?undefined:6);
 }
});

test('a vaga escolhe um aviso, com prova tendo prioridade sobre passividade',()=>{
 const passivity={id:'passivity',text:'…',actions:[]};
 const exam={id:'exam',text:'…',actions:[]};
 assert.equal(pickContextNotice([]),undefined);
 assert.equal(pickContextNotice([passivity]),passivity);
 assert.equal(pickContextNotice([passivity,exam]),exam);
});

/* O aviso de falha ao salvar (#falhas item 1) mora na mesma vaga: aparece
   sozinho e cede para prova e passividade, que têm prazo. */
test('o aviso de salvamento entra na vaga e cede para prova e passividade',()=>{
 const deskSave={id:'desk-save',text:'…',actions:[]};
 const passivity={id:'passivity',text:'…',actions:[]};
 const exam={id:'exam',text:'…',actions:[]};
 assert.equal(pickContextNotice([deskSave]),deskSave);
 assert.equal(pickContextNotice([deskSave,passivity]),passivity);
 assert.equal(pickContextNotice([deskSave,exam]),exam);
});
