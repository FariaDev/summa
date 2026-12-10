/* Prefixo legível de um config truncado (#684): a outra metade da fronteira
   do config.cjs, pura e sem I/O — quem lê o arquivo e guarda a cópia é o
   config.cjs (quarantineCorruptConfig/recoverCorruptConfigBackup). */

/**
 * O que um config truncado ainda diz por inteiro (#684): os campos de topo
 * cuja string fechou e as matérias completas, crus — o normalize filtra o
 * resto. Nada além do prefixo legível entra; sem objeto no começo (vazio,
 * binário, lista) ou sem nenhum campo completo, devolve null.
 * O `text` é o conteúdo lido do arquivo corrompido; o retorno é o cru
 * recuperado, ou null quando nada é legível.
 * @example recoverCorruptConfigText('{"vaultPath":"/cofre","courses":[{"id":"a","path":"/p"}') // {vaultPath:'/cofre',courses:[{id:'a',path:'/p'}]}
 */
export function recoverCorruptConfigText(text: unknown): Record<string, unknown> | null {
 const source=String(text??'').replace(/^\uFEFF/,'');
 try{
  const parsed = JSON.parse(source);
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))return null;
  const saneado=sanitizeRecovered(parsed);
  return Object.keys(saneado).length?saneado:null;
 }catch{/* truncado ou ilegível: segue para o prefixo legível */}
 let i=skipSalvageWhitespace(source,0);
 if(source[i]!=='{')return null;
 i+=1;
 const recovered = {};
 while(i<source.length){
  i=skipSalvageWhitespace(source,i);
  if(i>=source.length)break;
  if(source[i]==='}'){i+=1;break;}
  if(source[i]===','){i+=1;continue;}
  if(source[i]!=='"')break;
  const key=parseSalvageString(source,i);
  if(!key)break;
  i=skipSalvageWhitespace(source,key.end);
  if(source[i]!==':')break;
  i=skipSalvageWhitespace(source,i+1);
  if(i>=source.length)break;
  if(SALVAGE_STRING_FIELDS.includes(key.value)&&source[i]==='"'){
   const field=parseSalvageString(source,i);
   if(!field)break;
   recovered[key.value]=field.value;
   i=field.end;
   continue;
  }
  if(SALVAGE_LIST_FIELDS.includes(key.value)&&source[i]==='['){
   const list=scanSalvageObjectList(source,i);
   if(list.items.length)recovered[key.value]=list.items;
   if(list.end<0)break;
   i=list.end;
   continue;
  }
  const end=scanSalvageValueEnd(source,i);
  if(end<0)break;
  i=end;
 }
 const saneado=sanitizeRecovered(recovered);
 return Object.keys(saneado).length?saneado:null;
}

/* Só string entra, e matéria só com id/path (e nome, quando vem) em string
   (#743-F3): número completo não vira caminho nem curso fantasma via
   String() do normalize. Campo de outro tipo é descartado; o resto do objeto
   (desk, extras) passa como veio. */
function salvageableEntry(value: unknown): Record<string, unknown> | null {
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const entry=value as Record<string, unknown>;
 if(typeof entry.path!=='string')return null;
 if(entry.id!==undefined&&typeof entry.id!=='string')return null;
 if(entry.name!==undefined&&typeof entry.name!=='string')return null;
 return entry;
}

function sanitizeRecovered(raw: Record<string, unknown>): Record<string, unknown> {
 const out={...raw};
 for(const field of SALVAGE_STRING_FIELDS)if(field in out&&typeof out[field]!=='string')delete out[field];
 for(const field of SALVAGE_LIST_FIELDS){
  if(!(field in out))continue;
  const list=out[field];
  if(!Array.isArray(list)){delete out[field];continue;}
  out[field]=list.map(salvageableEntry).filter((entry): entry is Record<string, unknown>=>entry!==null);
 }
 return out;
}


/* Recuperação do prefixo legível de um config truncado (#684): o writeConfig
   grava vaultPath e runtimePath primeiro e as matérias depois, então a queda
   no meio deixa no arquivo os primeiros campos completos. Só entra o que o
   prefixo diz por inteiro — string com a aspa final, objeto fechado —; o
   resto cai fora, sem inventar caminho nem matéria. As matérias entram cruas:
   quem filtra id/path continua sendo o normalize, como no arquivo válido. */
const SALVAGE_STRING_FIELDS: readonly string[] = ['vaultPath', 'runtimePath', 'piPath', 'claudePath', 'xournalPath', 'opencodePath'];
const SALVAGE_LIST_FIELDS: readonly string[] = ['courses', 'hiddenCourses'];

function skipSalvageWhitespace(text: string, index: number): number {
 let i=index;
 while(i<text.length&&' \t\r\n'.includes(text[i]))i+=1;
 return i;
}

/* Fim de uma string JSON a partir da abertura: índice depois da aspa final,
   ou -1 quando o texto acaba antes (truncado dentro da string). */
function scanSalvageStringEnd(text: string, start: number): number {
 let i=start+1;
 while(i<text.length){
  if(text[i]==='\\'){i+=2;continue;}
  if(text[i]==='"')return i+1;
  i+=1;
 }
 return -1;
}

function parseSalvageString(text: string, start: number): {value: string; end: number} | null {
 const end=scanSalvageStringEnd(text,start);
 if(end<0)return null;
 try{return {value: JSON.parse(text.slice(start, end)), end};}
 catch{return null;}
}

/* Fim do valor balanceado ({...} ou [...]) a partir da abertura, ignorando
   chaves dentro de string; -1 quando o texto acaba antes de fechar. */
function scanSalvageBalancedEnd(text: string, start: number): number {
 let depth=0;
 let i=start;
 while(i<text.length){
  const ch=text[i];
  if(ch==='"'){
   const end=scanSalvageStringEnd(text,i);
   if(end<0)return -1;
   i=end;
   continue;
  }
  if(ch==='{'||ch==='[')depth+=1;
  else if(ch==='}'||ch===']'){
   depth-=1;
   if(depth===0)return i+1;
  }
  i+=1;
 }
 return -1;
}

function scanSalvageValueEnd(text: string, start: number): number {
 const ch=text[start];
 if(ch==='"')return scanSalvageStringEnd(text,start);
 if(ch==='{'||ch==='[')return scanSalvageBalancedEnd(text,start);
 let i=start;
 while(i<text.length&&!',}] \t\r\n'.includes(text[i]))i+=1;
 return i>start?i:-1;
}

/* Objetos completos de uma lista truncada: cada objeto fechado que o
   JSON.parse aceita entra cru; o último, em aberto, cai fora com o resto. */
function scanSalvageObjectList(text: string, start: number): {items: Record<string, unknown>[]; end: number} {
 const items: Record<string, unknown>[] = [];
 let i=start+1;
 let end=-1;
 while(i<text.length){
  i=skipSalvageWhitespace(text,i);
  if(i>=text.length)break;
  if(text[i]===']'){end=i+1;break;}
  if(text[i]===','){i+=1;continue;}
  if(text[i]!=='{')break;
  const objectEnd=scanSalvageBalancedEnd(text,i);
  if(objectEnd<0)break;
  try{
   const parsed=JSON.parse(text.slice(i,objectEnd));
   if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))items.push(parsed);
  }catch{/* objeto fechado mas inválido: cai fora e a lista segue */}
  i=objectEnd;
 }
 return {items,end};
}
