// @ts-check
/* O clique na notificação abre a conversa dela, não só a janela. */
import {$,S} from './state.mjs';
import {LIVROS_TAB_ID,selectTab} from './header-tabs.mjs';
import {openConversation} from './course-conversations.mjs';
import {abrirLivroDoAviso} from './livros-estante.mjs';

const PRAZO_MS=12000;

/** Espera a troca de matéria e a conexão acabarem, sem prender para sempre. */
async function esperarLivre(){
 const fim=Date.now()+PRAZO_MS;
 while((S.switching||S.connecting)&&Date.now()<fim)await new Promise(resolve=>setTimeout(resolve,100));
}

/**
 * @param {{kind?: string, course?: string, session?: string, book?: string}} destino
 * @example await openFromNotice({kind:'tutor',course:'calculo',session:S.currentSession});
 */
export async function openFromNotice({kind,course,session,book}){
 const dialog=$('#settings-dialog');
 if(dialog instanceof HTMLDialogElement&&dialog.open)dialog.close();
 if(kind==='book'){
  if(!book)return;
  await selectTab(LIVROS_TAB_ID);
  abrirLivroDoAviso(book);
  return;
 }
 if(!course)return;
 await selectTab(course);
 await esperarLivre();
 /* A troca pode ter sido recusada (outra resposta em curso): fica onde está. */
 if(S.currentCourseId!==course)return;
 if(kind==='side'){window.dispatchEvent(new Event('desk-sidechat-open'));return;}
 if(session&&session!==S.currentSession)await openConversation(session);
}
