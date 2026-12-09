/* Corre os testes de janela (Electron real, runtime sintético) em paralelo
   limitado — o mesmo corredor de `npm run hunts`.

   Uso:
     npm run ui                          # todos, 3 por vez
     npm run ui -- composer              # só os arquivos que casam
     npm run ui -- --jobs 4 --verbose    # mais paralelismo, saída inteira
     npm run ui -- --shard 2/4           # a segunda de quatro fatias
     npm run ui -- --windows-ci --shard 2/6 # rateio ponderado, 2 workers

   A lista de arquivos e os motivos de cada exclusão: `tests/suite-files.mjs`. */
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs,runSuite} from './run-suite.mjs';
import {parseShard,shardFiles,uiFiles} from './suite-files.mjs';
import {serialUiFiles,windowsSerialUiFiles,windowsUiShard} from './windows-ui-shards.mjs';

const here=path.dirname(fileURLToPath(import.meta.url));
const argv=process.argv.slice(2);
const excludeAt=argv.indexOf('--exclude');
const exclude=excludeAt>=0?String(argv.splice(excludeAt,2)[1]||''):'';
/* Nomes exatos (vírgula separa), para o check "vermelho sem o conserto" rodar
   só os arquivos que a PR tocou; a suíte filtra pelo que é dela. */
const filesAt=argv.indexOf('--files');
const exact=filesAt>=0?String(argv.splice(filesAt,2)[1]||'').split(',').filter(Boolean):null;
const windowsAt=argv.indexOf('--windows-ci');
const windowsCi=windowsAt>=0;
if(windowsCi)argv.splice(windowsAt,1);
const shardAt=argv.indexOf('--shard');
const shard=parseShard(shardAt>=0?String(argv.splice(shardAt,2)[1]??''):null);
/* Três por vez é o default (#48), medido em três rodadas seguidas por valor, sem
   outra sessão com Electron aberto: 2 por vez ~311 s, 3 por vez ~236 s, 4 por vez
   ~204 s, todas sem falha. O 4 também fechou limpo, mas deixa menos folga para
   quem abre outro programa pesado junto; `--jobs 1` serve para investigar. */
const {jobs,block,timeout,verbose,match}=parseArgs(argv,{jobs:3});

const suite=uiFiles(exact?'':match,exclude);
const missing=exact?exact.filter(name=>!suite.includes(name)):[];
if(missing.length){
 console.log(`teste(s) de janela fora da suíte: ${missing.join(', ')}`);
 process.exit(1);
}
const picked=exact??suite;
const files=windowsCi?windowsUiShard(picked,shard??{index:1,count:1}):shardFiles(picked,shard);
const label=exact?exact.join(','):match;
if(!files.length){
 /* Filtro sem nenhum arquivo reprova com ou sem shard (#683): fatia verde de
    nada esconderia um filtro que não casa. Fatia vazia de lista não vazia
    (lista menor que N) não reprova: a cobertura é das fatias juntas. */
 if(!picked.length){
  console.log(`nenhum teste de janela casa com "${label}"`);
  process.exit(1);
 }
 console.log(`fatia ${shard.index}/${shard.count} não tem testes de janela`);
 process.exit(0);
}
if(shard)console.log(`fatia ${shard.index}/${shard.count}: ${files.length} de ${picked.length} arquivos`);
/* O seletor mede o tempo real de abertura e de cada tecla. Com outros
   Electrons concorrentes no macOS, o escalonador estourava esse teto (#1). */
const serialFiles=windowsCi?windowsSerialUiFiles:serialUiFiles;
process.exit(await runSuite({label:'janelas',dir:here,files,jobs:windowsCi?2:jobs,block,timeout,verbose,serialFiles}));
