// @ts-check
import './relogio-prova-renderer.mjs';
/* Primeiro de propósito (#teto-tempo): a marca de nascimento do renderer sai antes dos módulos pesados. */
import './src/startup-marks.mjs';
/* Etapa B.7: publica os núcleos Bend e ajudantes puros para o shim embutido
   reusar o mesmo código do host (sem reescrever agenda/anotações/estatísticas).
   Fica antes do main de propósito: qualquer chamada desk.* da inicialização já
   encontra `globalThis.__summaB7`. */
import './nucleos-casca.mjs';
/* B.11 fatia 11: o markup do chat para o executor desenhar a figura. */
import './figura-publicar.mjs';
/* Reabertura 20/12 (D30/fix 473): publica o `checkMaterial` fiel
   (`template.mjs`) para o produtor de `onTutorMaterial` do shim embutido. */
import './material-conferir.mjs';
import './src/chat/chat.mjs';
import './src/pdf/pdf.mjs';
import './src/ggb.mjs';
import {startTutorHealthPolling} from './src/tutor/tutor-health.mjs';
import './src/notify.mjs';
import './src/keys.mjs';
import './src/settings/density.mjs';
import './src/tooltip.mjs';
import './src/main.mjs';

startTutorHealthPolling();
