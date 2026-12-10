import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/* Trava de CI: job que instala pacote por apt nao pode morar no
   `ubuntu-latest` — o latest anda sozinho e o job appimage ja quebrou
   nele no lote 7 (imagem 26.04 inicial sem libfuse2t64/x11-utils nas
   fontes). Job com apt fica fixado em ubuntu-26.04 (#812): o diagnostico
   no runner 26.04.1 confirmou `main universe restricted multiverse`
   habilitados, libfuse2t64/x11-utils com candidato e os pacotes do
   Electron nos nomes `t64` (libgtk-3-0t64, libcups2t64, libatk1.0-0t64,
   libatk-bridge2.0-0t64). */
const WORKFLOWS = path.resolve(import.meta.dirname, '../..', '.github/workflows');

/** Blocos de job de um workflow: texto entre uma chave de dois espacos e a proxima. */
function jobBlocks(text) {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => /^jobs:\s*$/.test(line));
  if (start < 0) return [];
  const blocks = [];
  let current = null;
  for (const line of lines.slice(start + 1)) {
    const heading = /^  ([A-Za-z0-9_-]+):\s*$/.exec(line);
    if (heading) {
      current = {name: heading[1], lines: []};
      blocks.push(current);
    } else if (current) current.lines.push(line);
  }
  return blocks.map((block) => ({name: block.name, text: block.lines.join('\n')}));
}

function installsWithApt(blockText) {
  return /\bapt-get install\b|\bapt install\b/.test(blockText);
}

function runsOnUbuntuLatest(blockText) {
  return /runs-on:\s*\[[^\]]*\bubuntu-latest\b/.test(blockText)
    || /runs-on:\s*\S*\bubuntu-latest\b/.test(blockText)
    || /^\s*os:\s*\[[^\]]*\bubuntu-latest\b/m.test(blockText)
    || /^\s*-\s*ubuntu-latest\s*$/m.test(blockText);
}

test('workflow com apt-get install nao usa ubuntu-latest (fixado em ubuntu-26.04)', () => {
  const violations = [];
  let aptJobs = 0;
  for (const file of fs.readdirSync(WORKFLOWS).filter((name) => /\.ya?ml$/.test(name)).sort()) {
    const text = fs.readFileSync(path.join(WORKFLOWS, file), 'utf8');
    for (const block of jobBlocks(text)) {
      if (!installsWithApt(block.text)) continue;
      aptJobs += 1;
      if (runsOnUbuntuLatest(block.text)) violations.push(`${file} job ${block.name}`);
    }
  }
  assert.ok(aptJobs > 0, `nenhum job com apt encontrado em ${WORKFLOWS}; o parser de jobs parou de enxergar os workflows`);
  assert.deepEqual(violations, [], `job com apt-get install em ubuntu-latest (recebido); esperado ubuntu-26.04 fixado — o latest anda sozinho e ja quebrou o appimage no lote 7: ${violations.join('; ')}`);
});
