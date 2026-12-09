import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {tempDir} from './temp-dir.mjs';

/* #584: o seed não adota mais o cofre do Obsidian do HOME. O cofre só entra na
   config quando a pessoa escolhe "Usar o cofre do Obsidian" na primeira
   abertura; a adoção silenciosa dava a pasta de quem usa o Obsidian para outra
   coisa e foi por ela que agentes de teste leram o cofre real (#571).
   O HOME falso fica no temporário do teste, nunca no cofre real. */

const require = createRequire(import.meta.url);
const root = tempDir('mesa-seed-obsidian');
const home = path.join(root, 'home');
const vault = path.join(home, 'Documents', 'Obsidian Vault');
const course = path.join(vault, 'Courses', 'Cálculo');
fs.mkdirSync(course, {recursive: true});
fs.writeFileSync(path.join(course, '_state.md'), '---\ncourse: Cálculo\n---\n');

/* O config.cjs calcula o cofre do HOME no load: troca o HOME antes do require. */
const previousHome = process.env.HOME;
const previousProfile = process.env.USERPROFILE;
process.env.HOME = home;
process.env.USERPROFILE = home;
delete require.cache[require.resolve('../config.cjs')];
const {HOME_VAULT, seedConfig} = require('../config.cjs');
const {loadBootConfig} = require('../src/desk-boot-config.mts');
if (previousHome === undefined) delete process.env.HOME;
else process.env.HOME = previousHome;
if (previousProfile === undefined) delete process.env.USERPROFILE;
else process.env.USERPROFILE = previousProfile;

test('#584: sem config, o seed não adota o cofre do Obsidian do HOME', () => {
  assert.equal(HOME_VAULT, vault, 'o cofre falso mora no HOME do teste');
  const seed = seedConfig();
  assert.equal(seed.vaultPath, '', 'a pasta de dados fica vazia até a pessoa escolher');
  assert.deepEqual(seed.courses, [], 'nem as matérias do cofre entram sozinhas');
});

test('#584: config existente com vaultPath continua igual', () => {
  const file = path.join(root, 'config.json');
  fs.writeFileSync(file, JSON.stringify({vaultPath: vault, courses: [{id: 'Cálculo', name: 'Cálculo', path: course}]}));
  const config = loadBootConfig({configFile: file, env: {}, persist: false, home});
  assert.equal(config.vaultPath, vault, 'quem já escolheu o cofre continua nele');
  assert.deepEqual(config.courses.map((one) => one.path), [course]);
});
