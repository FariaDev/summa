// @ts-check
'use strict';

const crypto = require('node:crypto');
const {isPlainObject} = require('../../plain-object.cjs');
const {wholeNat} = require('../bend-nat.mjs');

const ID_LENGTH = 16;

function mergeHistory(current, legacy, cap, replayGrade) {
  const latestAt = current.history[0]?.at ?? 0;
  const logs = [...current.history, ...legacy.history];
  const history = [...new Map(logs.map((log) => [JSON.stringify(log), log])).values()];
  history.sort((a, b) => b.at - a.at);
  for (const log of history.filter((entry) => entry.at > latestAt).reverse()) replayGrade(current, log);
  if (legacy.history.length === cap && legacy.history.at(-1).at > latestAt) {
    current.interval = Math.max(current.interval, legacy.interval);
    current.due = Math.max(current.due, legacy.due);
    current.reps = Math.max(current.reps, legacy.reps);
  }
  current.lapses = Math.max(current.lapses, legacy.lapses);
  current.history = history.slice(0, cap);
  current.updatedAt = Math.max(current.updatedAt, legacy.updatedAt);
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

  function migrateItems(items, historyCap, replayGrade) {
    const byId = new Map(items.map((item) => [item.id, item]));
    return items.filter((item) => {
      const id = migrateId(item);
      if (id === item.id) return true;
      const current = byId.get(id);
      if (current) {
        mergeHistory(current, item, historyCap, replayGrade);
        return false;
      }
      item.id = id;
      return true;
    });
  }

  return {stableId, migrateItems};
}

module.exports = {createScheduleIdentity};
