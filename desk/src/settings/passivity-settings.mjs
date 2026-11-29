// @ts-check
import {$} from '../state.mjs';
import {passivityEnabled,setPassivityEnabled} from '../chat/passivity-notice.mjs';

const checkbox=()=>/** @type {HTMLInputElement} */ ($('#cfg-passivity-notice'));

/** @example fillPassivitySetting(); */
export function fillPassivitySetting(){checkbox().checked=passivityEnabled();}

/** @example if (passivitySettingDirty()) save(); */
export function passivitySettingDirty(){return checkbox().checked!==passivityEnabled();}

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
 return data;
}
