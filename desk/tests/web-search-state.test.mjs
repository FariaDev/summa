import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {sanitizeState} = require('../desk-state-sanitize.cjs');

test('a busca na web é opt-in: só o booleano true liga', () => {
  assert.equal(sanitizeState({}).webSearch, false);
  assert.equal(sanitizeState({webSearch: true}).webSearch, true);
  for (const value of [false, 'true', 1, null, {}, [true]]) assert.equal(sanitizeState({webSearch: value}).webSearch, false, String(value));
});
