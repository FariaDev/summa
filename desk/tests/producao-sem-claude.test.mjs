/* Produção sem o Claude (#721 etapas 2, 3 e 4): trava do estado final.
   1. Nenhum arquivo de produção exige/importa `claude-*` nem o SDK
      `@anthropic-ai/claude-agent-sdk` (equivalente a:
      rg "require\\(.*claude-|import\\(.*claude-|claude-agent-sdk" desk core
      fora de tests/).
   2. Os catálogos só têm as chaves `claude` da lista permitida (sessões
      antigas, importação de pacote antigo e o provedor claude-agent do
      OpenCode nas notas de versão).
   3. Todo arquivo de produção que ainda cita "claude" está na lista abaixo,
      com o motivo. Arquivo novo citando, ou entrada que parou de citar,
      reprova — a lista só encolhe. Testes ficam fora: fixture de sessão
      antiga precisa da palavra para montar o descritor. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const SKIP_DIRS = new Set(['node_modules', '.runtime', 'tests', 'dist', 'evidencias', '.git']);
const SOURCE = /\.(cjs|mjs|mts|ts|bend|json|md|html|css|js)$/;

/** Arquivos-fonte sob um diretório, recursivo. */
function sourceFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name) || entry.name.startsWith('.test-runtime')) continue;
      out.push(...sourceFiles(path.join(dir, entry.name)));
    } else if (SOURCE.test(entry.name)) out.push(path.join(dir, entry.name));
  }
  return out;
}

const PRODUCTION = [...sourceFiles(path.join(ROOT, 'desk')), ...sourceFiles(path.join(ROOT, 'core'))]
  .map((file) => path.relative(ROOT, file).split(path.sep).join('/'))
  .sort();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('produção não exige nem importa claude-* nem o SDK do Claude', () => {
  const pattern = /(?:require|import)\(\s*['"][^'"]*claude-|@anthropic-ai\/claude-agent-sdk/;
  const offenders = PRODUCTION.filter((rel) => pattern.test(read(rel)));
  assert.deepEqual(offenders, [], `dependência de Claude em produção: ${offenders.join(', ')}`);
});

test('catálogos: o erro de tipo de executável lista só os tipos do diálogo', () => {
  for (const locale of ['pt-BR', 'en']) {
    const text = JSON.parse(read(`desk/src/locales/${locale}.json`))['err.executable.kind'];
    assert.match(text, /xournal/, `${locale}: cita xournal`);
    assert.match(text, /opencode/, `${locale}: cita opencode`);
    assert.doesNotMatch(text, /\b(pi|claude)\b/i, `${locale}: não cita tipo sem diálogo`);
  }
});

test('catálogos: só as chaves legadas com claude', () => {
  const allowed = new Set([
    'err.claude.recordMissingShort',
    'err.pkg.badClaude',
    'err.pkg.unreadableClaude',
  ]);
  for (const locale of ['pt-BR', 'en']) {
    const keys = Object.keys(JSON.parse(read(`desk/src/locales/${locale}.json`)))
      .filter((key) => /claude/i.test(key) && !allowed.has(key));
    assert.deepEqual(keys, [], `${locale}: chaves claude fora da lista: ${keys.join(', ')}`);
  }
});

/* O que sobrou do `rg -i claude desk core` (fora de tests/), arquivo a arquivo. */
const LEFTOVERS = {
  'core/README.md': 'núcleo: sessão antiga, nome de modelo ou config compat',
  'core/config.bend': 'núcleo: sessão antiga, nome de modelo ou config compat',
  'core/laws/config.bend': 'núcleo: sessão antiga, nome de modelo ou config compat',
  'core/laws/modelchoice.bend': 'núcleo: sessão antiga, nome de modelo ou config compat',
  'core/laws/sessionhandoff.bend': 'núcleo: sessão antiga, nome de modelo ou config compat',
  'core/laws/tutorheader.bend': 'núcleo: sessão antiga, nome de modelo ou config compat',
  'core/laws/updatenotice.bend': 'núcleo: sessão antiga, nome de modelo ou config compat',
  'core/proofs/config.bend': 'núcleo: sessão antiga, nome de modelo ou config compat',
  'core/proofs/tutorheader.bend': 'núcleo: sessão antiga, nome de modelo ou config compat',
  'core/proofs/updatenotice.bend': 'núcleo: sessão antiga, nome de modelo ou config compat',
  'core/sessionhandoff.bend': 'núcleo: sessão antiga, nome de modelo ou config compat',
  'core/sidechat.bend': 'núcleo: sessão antiga, nome de modelo ou config compat',
  'core/tutorheader.bend': 'núcleo: sessão antiga, nome de modelo ou config compat',
  'desk/README.md': 'comentário histórico, sem dependência funcional',
  'desk/activity-bridge.cjs': 'comentário histórico, sem dependência funcional',
  'desk/ambitus-bridge-wiring.cjs': 'comentário histórico, sem dependência funcional',
  'desk/chat-export-host.cjs': 'leitura de sessões/pacotes antigos (engine claude)',
  'desk/config.cjs': 'claudePath de config salva (compat, sem UI)',
  'desk/desk-state-sanitize.cjs': 'comentário histórico, sem dependência funcional',
  'desk/executable-host.cjs': 'claudePath validado sem campo na tela (config salva)',
  'desk/free-promotion-host.cjs': 'leitura de sessões/pacotes antigos (engine claude)',
  'desk/free-promotion.cjs': 'leitura de sessões/pacotes antigos (engine claude)',
  'desk/free-session-host.cjs': 'leitura de sessões/pacotes antigos (engine claude)',
  'desk/geogebra-host.cjs': 'comentário histórico, sem dependência funcional',
  'desk/history-media-host.cjs': 'leitura de sessões/pacotes antigos (engine claude)',
  'desk/lib.cjs': 'rótulos/reconhecimento de sessões antigas',
  'desk/main.cjs': 'comentário histórico, sem dependência funcional',
  'desk/pdf-read-path.cjs': 'comentário histórico, sem dependência funcional',
  'desk/review-draft.cjs': 'comentário histórico, sem dependência funcional',
  'desk/scripts/eval-revisor.mts': 'comentário histórico, sem dependência funcional',
  'desk/scripts/legacy-names.json': 'comentário histórico, sem dependência funcional',
  'desk/scripts/setup-engines.mjs': 'comentário histórico, sem dependência funcional',
  'desk/session-handoff-host.cjs': 'leitura de sessões/pacotes antigos (engine claude)',
  'desk/session-library-host.cjs': 'leitura de sessões/pacotes antigos (engine claude)',
  'desk/sidechat-host.cjs': 'leitura de sessões/pacotes antigos (engine claude)',
  'desk/sidechat-manager.cjs': 'leitura de sessões/pacotes antigos (engine claude)',
  'desk/sidechat-store.cjs': 'leitura de sessões/pacotes antigos (engine claude)',
  'desk/src/agents/conversation-attachments.cjs': 'leitura de sessões/pacotes antigos (engine claude)',
  'desk/src/agents/conversation-handoff.cjs': 'leitura de sessões/pacotes antigos (engine claude)',
  'desk/src/agents/conversation-transcript.cjs': 'leitura de sessões/pacotes antigos (engine claude)',
  'desk/src/agents/conversation-turn.cjs': 'leitura de sessões/pacotes antigos (engine claude)',
  'desk/src/agents/conversations.cjs': 'leitura de sessões/pacotes antigos (engine claude)',
  'desk/src/agents/history.cjs': 'leitura de sessões/pacotes antigos (engine claude)',
  'desk/src/agents/native-identity.cjs': 'leitura de sessões/pacotes antigos (engine claude)',
  'desk/src/agents/native-persistence.cjs': 'leitura de sessões/pacotes antigos (engine claude)',
  'desk/src/agents/opencode-catalog.cjs': 'provedor/modelos claude-agent do catálogo do OpenCode',
  'desk/src/agents/opencode-commands.cjs': 'comentário histórico, sem dependência funcional',
  'desk/src/agents/opencode-review-draft.cjs': 'comentário histórico, sem dependência funcional',
  'desk/src/agents/opencode-serve-config.cjs': 'comentário histórico, sem dependência funcional',
  'desk/src/agents/service.cjs': 'comentário histórico, sem dependência funcional',
  'desk/src/agents/tool-error-text.cjs': 'comentário histórico, sem dependência funcional',
  'desk/src/boot-host.mts': 'comentário histórico, sem dependência funcional',
  'desk/src/boot-ipc-host.mts': 'comentário histórico, sem dependência funcional',
  'desk/src/cards/toolnames.mjs': 'rótulos/reconhecimento de sessões antigas',
  'desk/src/chat/chat-events.mjs': 'leitura de sessões/pacotes antigos (engine claude)',
  'desk/src/chat/chat-preview-fallback.mjs': 'leitura de sessões/pacotes antigos (engine claude)',
  'desk/src/chat/chat-turn.mjs': 'leitura de sessões/pacotes antigos (engine claude)',
  'desk/src/cofre-real.mts': 'comentário histórico, sem dependência funcional',
  'desk/src/config-salvage.mts': 'claudePath de config salva (compat, sem UI)',
  'desk/src/connect-flight.mjs': 'comentário histórico, sem dependência funcional',
  'desk/src/conversation-library.mjs': 'leitura de sessões/pacotes antigos (engine claude)',
  'desk/src/course-conversations.mjs': 'leitura de sessões/pacotes antigos (engine claude)',
  'desk/src/desk-boot-config.mts': 'claudePath de config salva (compat, sem UI)',
  'desk/src/dialogs.mjs': 'comentário histórico, sem dependência funcional',
  'desk/src/effort-strip.mjs': 'comentário histórico, sem dependência funcional',
  'desk/src/engine-facts.mjs': 'rótulos/reconhecimento de sessões antigas',
  'desk/src/extensions/mesa-activity/guide.mjs': 'guia compartilhado: texto histórico dos motores',
  'desk/src/extensions/mesa-calc/guide.mjs': 'guia compartilhado: texto histórico dos motores',
  'desk/src/extensions/mesa-figure/guide.mjs': 'guia compartilhado: texto histórico dos motores',
  'desk/src/extensions/mesa-geogebra/guide.mjs': 'guia compartilhado: texto histórico dos motores',
  'desk/src/extensions/mesa-materials/guide.mjs': 'guia compartilhado: texto histórico dos motores',
  'desk/src/extensions/mesa-notes/guide.mjs': 'guia compartilhado: texto histórico dos motores',
  'desk/src/extensions/mesa-perguntar/guide.mjs': 'guia compartilhado: texto histórico dos motores',
  'desk/src/extensions/mesa-quiz/guide.mjs': 'guia compartilhado: texto histórico dos motores',
  'desk/src/extensions/mesa-review/guide.mjs': 'guia compartilhado: texto histórico dos motores',
  'desk/src/extensions/mesa-search/guide.mjs': 'guia compartilhado: texto histórico dos motores',
  'desk/src/extensions/summa-mcp/pdf-tool.mjs': 'guia compartilhado: texto histórico dos motores',
  'desk/src/extensions/summa-mcp/tools.mjs': 'guia compartilhado: texto histórico dos motores',
  'desk/src/extensions/summa-progresso/guide.mjs': 'guia compartilhado: texto histórico dos motores',
  'desk/src/extensions/tool-fields.mjs': 'guia compartilhado: texto histórico dos motores',
  'desk/src/extensions/tutor-pdf/guide.mjs': 'guia compartilhado: texto histórico dos motores',
  'desk/src/generated/config.core.js': 'artefato gerado do núcleo (idem)',
  'desk/src/generated/sessionhandoff.core.js': 'artefato gerado do núcleo (idem)',
  'desk/src/generated/tutorheader.core.js': 'artefato gerado do núcleo (idem)',
  'desk/src/livros/tutor-host.cjs': 'comentário histórico, sem dependência funcional',
  'desk/src/livros/tutor-view.mjs': 'comentário histórico, sem dependência funcional',
  'desk/src/locales/en.json': 'chaves legadas da lista permitida abaixo',
  'desk/src/locales/pt-BR.json': 'chaves legadas da lista permitida abaixo',
  'desk/src/main.mjs': 'comentário histórico, sem dependência funcional',
  'desk/src/meter-usage.mjs': 'provedor/modelos claude-agent do catálogo do OpenCode',
  'desk/src/model-picker-rows.mjs': 'provedor/modelos claude-agent do catálogo do OpenCode',
  'desk/src/model-picker.mjs': 'provedor/modelos claude-agent do catálogo do OpenCode',
  'desk/src/new-session-menu.mjs': 'leitura de sessões/pacotes antigos (engine claude)',
  'desk/src/pdf/marked-pages.mjs': 'comentário histórico, sem dependência funcional',
  'desk/src/prototype-mixins.cjs': 'comentário histórico, sem dependência funcional',
  'desk/src/provider-icons.mjs': 'provedor/modelos claude-agent do catálogo do OpenCode',
  'desk/src/session-labels.mjs': 'rótulos/reconhecimento de sessões antigas',
  'desk/src/settings/settings-search.mjs': 'comentário histórico, sem dependência funcional',
  'desk/src/setup/first-run.mjs': 'comentário histórico, sem dependência funcional',
  'desk/src/state.mjs': 'comentário histórico, sem dependência funcional',
  'desk/src/study-data/README.md': 'pacotes/backup antigos com conversas do Claude',
  'desk/src/study-data/adopt-package.cjs': 'pacotes/backup antigos com conversas do Claude',
  'desk/src/study-data/backup-files.cjs': 'pacotes/backup antigos com conversas do Claude',
  'desk/src/study-data/backup.cjs': 'pacotes/backup antigos com conversas do Claude',
  'desk/src/study-data/chat-library.cjs': 'pacotes/backup antigos com conversas do Claude',
  'desk/src/study-data/material-search.cjs': 'pacotes/backup antigos com conversas do Claude',
  'desk/src/study-data/package-import.cjs': 'pacotes/backup antigos com conversas do Claude',
  'desk/src/study-data/package-read.cjs': 'pacotes/backup antigos com conversas do Claude',
  'desk/src/study-data/package-source.cjs': 'pacotes/backup antigos com conversas do Claude',
  'desk/src/study-data/package-transcript.cjs': 'pacotes/backup antigos com conversas do Claude',
  'desk/src/study-data/packages.cjs': 'pacotes/backup antigos com conversas do Claude',
  'desk/src/study-data/restore-config.cjs': 'pacotes/backup antigos com conversas do Claude',
  'desk/src/study-data/search-extract.cjs': 'pacotes/backup antigos com conversas do Claude',
  'desk/src/study-data/search-sources.cjs': 'pacotes/backup antigos com conversas do Claude',
  'desk/src/study-data/search-text.cjs': 'pacotes/backup antigos com conversas do Claude',
  'desk/src/study-data/search.cjs': 'pacotes/backup antigos com conversas do Claude',
  'desk/src/study/study-search.mjs': 'comentário histórico, sem dependência funcional',
  'desk/src/timeline.mjs': 'comentário histórico, sem dependência funcional',
  'desk/src/triage.mjs': 'comentário histórico, sem dependência funcional',
  'desk/studycontext.cjs': 'comentário histórico, sem dependência funcional',
  'desk/text.mjs': 'comentário histórico, sem dependência funcional',
  'desk/triage-outputs.mjs': 'comentário histórico, sem dependência funcional',
  'desk/triage-report.mjs': 'comentário histórico, sem dependência funcional',
  'desk/triage-scrub.mjs': 'comentário histórico, sem dependência funcional',
  'desk/tutor-bridge-host.cjs': 'comentário histórico, sem dependência funcional',
  'desk/tutor-engine-host.cjs': 'comentário histórico, sem dependência funcional',
  'desk/tutor-prompt-host.cjs': 'comentário histórico, sem dependência funcional',
  'desk/tutor-session-ipc.cjs': 'leitura de sessões/pacotes antigos (engine claude)',
  'desk/types/agent.d.ts': 'claudePath de config salva (compat, sem UI)',
  'desk/types/desk-config.d.ts': 'claudePath de config salva (compat, sem UI)',
  'desk/visible-engines.cjs': 'comentário histórico, sem dependência funcional',

};

test('toda menção a claude em produção está na lista, com motivo', () => {
  const citing = PRODUCTION.filter((rel) => /claude/i.test(read(rel)));
  const unlisted = citing.filter((rel) => !Object.hasOwn(LEFTOVERS, rel));
  assert.deepEqual(unlisted, [], `menção a claude fora da lista: ${unlisted.join(', ')}`);
  const stale = Object.keys(LEFTOVERS).filter((rel) => !citing.includes(rel));
  assert.deepEqual(stale, [], `entrada que parou de citar claude (tire da lista): ${stale.join(', ')}`);
});
