// @ts-check
/* Primeiro de propósito (#teto-tempo): a marca de nascimento do renderer sai antes dos módulos pesados. */
import './src/startup-marks.mjs';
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
