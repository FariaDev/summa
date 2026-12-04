// @ts-check
import {$} from '../state.mjs';
import {passivityEnabled,setPassivityEnabled} from '../chat/passivity-notice.mjs';
import {applyComposerSettings,composerSettingsDirty,fillComposerSettings} from './composer-settings.mjs';

const checkbox=()=>/** @type {HTMLInputElement} */ ($('#cfg-passivity-notice'));

/* Os campos de estado de interface em Recursos da mesa (o aviso e a caixa de
   mensagem) entram por aqui: o `main.mjs` está no teto de linhas. */
/** @example fillPassivitySetting(); */
export function fillPassivitySetting(){checkbox().checked=passivityEnabled();fillComposerSettings();}

/** @example if (passivitySettingDirty()) save(); */
export function passivitySettingDirty(){return checkbox().checked!==passivityEnabled()||composerSettingsDirty();}

/**
 * Save the preference separately from config.json, without reconnecting when only it changes.
 * @param {object} config @param {string} baseline
 * @example const data = await saveSettingsFields(config, baseline);
 */
export async function saveSettingsFields(config,baseline){
 const preference=checkbox().checked;
 const data=JSON.stringify(config)!==baseline?await window.desk.saveConfig(config):null;
 if(preference!==passivityEnabled()){
  await window.desk.passivityPreference(preference);
  if(data?.state)data.state.passivityNotice=preference;
  setPassivityEnabled(preference);
 }
 applyComposerSettings();
 return data;
}
