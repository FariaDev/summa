import {guardChildren} from './proc-tree.mjs';

export function testEnv(extra={}){
 /* Todo teste que sobe um Electron passa por aqui: a guarda mata o que ele
    subiu quando o processo sai ou recebe SIGTERM/SIGINT/SIGHUP. */
 guardChildren();
 const env={...process.env,...extra};
 env.DESK_TEST='1';
 /* O serve falso sai quando o PROCESSO DO TESTE morre, não só quando o
    Electron morre (#105): sem isto, um teste avulso morto por SIGKILL deixa o
    Electron e o serve detached vivos. Só o fake lê esta variável. */
 if(!Object.hasOwn(extra,'MESA_TEST_OWNER_PID'))env.MESA_TEST_OWNER_PID=String(process.pid);
 /* O idioma do sistema decide o da interface quando ninguém escolheu (#41): o teste fixa pt-BR, que é o que as asserções esperam. */
 if(!Object.hasOwn(extra,'LEARNING_DESK_LOCALE'))env.LEARNING_DESK_LOCALE='pt-BR';
 /* A sessão que roda o agente pode exportar a config do OpenCode dela; o
    `serve` real leria essa config (e o auth.json) da máquina. A fumaça (#531)
    usa a config pessoal da pasta isolada. */
 for(const name of ['OPENCODE_CONFIG','OPENCODE_CONFIG_CONTENT','OPENCODE_CONFIG_DIR','OPENCODE_PERMISSION','OPENCODE_CLI_CONFIG_CONTENT'])delete env[name];
 delete env.ELECTRON_RUN_AS_NODE;
 return env;
}
