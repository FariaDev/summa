// @ts-check
'use strict';

const crypto = require('node:crypto');
const {isPlainObject} = require('../../plain-object.cjs');
const {wholeNat} = require('../bend-nat.mjs');

const ID_LENGTH = 16;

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
    const id = stableId(item);
    if (item.id !== id && item.id === idFromKey(item, core().legacyKeySource)) item.id = id;
    return item;
  }

  return {stableId, migrateId};
}

module.exports = {createScheduleIdentity};
