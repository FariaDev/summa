// @ts-check
import core from './generated/passivity.core.js';
import {wholeNat} from './bend-nat.mjs';

/** @param {unknown} value @example cleanDismissals({exercise:{day:10,raised:false}}) */
export function cleanDismissals(value) {
 const pair = /** @type {Record<string, unknown>} */ (value || {});
 return Object.fromEntries(['exercise', 'reviewRedo'].flatMap(key => {
  const row = /** @type {{day?: unknown, raised?: unknown}} */ (pair[key] || {});
  return typeof row.day === 'number' && Number.isSafeInteger(row.day) && row.day >= 0
   ? [[key, {day: row.day, raised: row.raised === true}]] : [];
 }));
}

/** @param {{day:number, raised:boolean}|undefined} row */
const dismissal = row => row ? {$:'Dismissed', day:wholeNat(row.day), raised:row.raised} : {$:'NoDismissal'};

/** @param {unknown} value @param {number} today @param {boolean} redo @example passivityLimit({}, 20, false) */
export function passivityLimit(value, today, redo) {
 const {exercise, reviewRedo} = cleanDismissals(value);
 return core.threshold({$:'RecentDismissals', today:wholeNat(today), exercise:dismissal(exercise), reviewRedo:dismissal(reviewRedo)}, {$:redo?'ReviewRedo':'Exercise'});
}

/** @param {unknown} value @param {number} today @param {boolean} redo @example addPassivityDismissal({}, 20, false) */
export function addPassivityDismissal(value, today, redo) {
 const recent = cleanDismissals(value);
 const key = redo?'reviewRedo':'exercise';
 const {day, raised} = core.recordDismissal(wholeNat(today), dismissal(recent[key]));
 return {...recent, [key]: {day:Number(day), raised}};
}
