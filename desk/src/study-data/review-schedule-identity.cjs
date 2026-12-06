// @ts-check
'use strict';

const crypto = require('node:crypto');
const {isPlainObject} = require('../../plain-object.cjs');
const {wholeNat} = require('../bend-nat.mjs');

const ID_LENGTH = 16;

function mergeHistory(current, legacy, cap) {
  const latest = (legacy.history[0]?.at ?? 0) > (current.history[0]?.at ?? 0) ? legacy : current;
  const {interval, reps, lapses, due, lastResult} = latest;
  const logs = [...current.history, ...legacy.history];
  const history = [...new Map(logs.map((log) => [JSON.stringify(log), log])).values()];
  history.sort((a, b) => b.at - a.at);
  Object.assign(current, {interval, reps, lapses, due, lastResult, history: history.slice(0, cap),
    updatedAt: Math.max(current.updatedAt, legacy.updatedAt)});
}

/**
 * Resume a identidade do núcleo e reconhece ids antigos sem trocar o dono do histórico.
 * @param {() => Record<string, (...args: any[]) => any>} core
 * @param {(value: unknown, cap: number) => string} textOf
 * @param {{question: number, name: number, path: number, exercise: number}} caps
 * @example createScheduleIdentity(core, textOf, {question: 400, name: 60, path: 1024, exercise: 40})
 */
function createScheduleIdentity(core, textOf, caps) {
  function idFromKey(item, keySource) {
    const ref = isPlainObject(item.ref) ? item.ref : {};
    const source = keySource(
      textOf(item.question, caps.question),
      textOf(ref.name, caps.name),
      wholeNat(ref.page),
      textOf(ref.path, caps.path),
      textOf(ref.exercise, caps.exercise),
    );
    return crypto.createHash('sha1').update(source).digest('hex').slice(0, ID_LENGTH);
  }

  function stableId(item = {}) {
    return idFromKey(item, core().keySource);
  }

  function migrateId(item) {
    const {name, path, exercise} = item.ref;
    if (![item.question, name, path, exercise].some((value) => value?.includes('|'))) return item.id;
    const id = stableId(item);
    return item.id !== id && item.id === idFromKey(item, core().legacyKeySource) ? id : item.id;
  }

  function migrateItems(items, historyCap) {
    const byId = new Map(items.map((item) => [item.id, item]));
    return items.filter((item) => {
      const id = migrateId(item);
      if (id === item.id) return true;
      const current = byId.get(id);
      if (current) {
        mergeHistory(current, item, historyCap);
        return false;
      }
      item.id = id;
      return true;
    });
  }

  return {stableId, migrateItems};
}

module.exports = {createScheduleIdentity};
