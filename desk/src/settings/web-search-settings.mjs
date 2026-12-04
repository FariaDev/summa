// @ts-check
import {$,S} from '../state.mjs';

const checkbox=()=>/** @type {HTMLInputElement} */ ($('#cfg-web-search'));
const saved=()=>S.webSearch===true;

/** @example fillWebSearchSetting(); */
export function fillWebSearchSetting(){checkbox().checked=saved();}

/** @example if (webSearchSettingDirty()) save(); */
export function webSearchSettingDirty(){return checkbox().checked!==saved();}

/**
 * Guarda a preferência fora do config.json, como o aviso de respostas sem tentativa.
 * Vale na próxima vez que o tutor for ligado.
 * @param {{state?: Record<string, unknown>}|null} data resposta do Salvar das outras seções, se houve
 * @example await saveWebSearchSetting(data);
 */
export async function saveWebSearchSetting(data){
 const preference=checkbox().checked;
 if(preference===saved())return;
 await window.desk.webSearchPreference(preference);
 if(data?.state)data.state.webSearch=preference;
 S.webSearch=preference;
}
