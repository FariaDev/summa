// @ts-check
/* Ícones do Lucide (https://lucide.dev, licença ISC, aviso em assets/licenses/lucide.txt),
   exceto a faísca. */
const svg=(d)=>`<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

const icons={
 quote:svg('<path d="M5 17c3-1 4-3.500 4-7H5V6h5v5c0 4-1.500 6.500-5 7.500M14 17c3-1 4-3.500 4-7h-4V6h5v5c0 4-1.500 6.500-5 7.500"/>'),
 printedNumber:svg('<path d="M9 4 7 20M17 4l-2 16M4 9h16M3.500 15h16"/>'),
 pageImage:svg('<rect x="4" y="5" width="16" height="14" rx="2.5"/><path d="m4 16 5-4.500 4 3.500 2.500-2 4.500 3.500"/>'),
 darkPage:svg('<path d="M20 14A8 8 0 1 1 10 4a6.5 6.5 0 0 0 10 10z"/>'),
 fitWidth:svg('<path d="M4 5v14M20 5v14M8 12h8M10.5 9.5 8 12l2.5 2.5M13.5 9.5 16 12l-2.5 2.5"/>'),
 plus:svg('<path d="M5 12h14"/><path d="M12 5v14"/>'),
 menu:svg('<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>'),
 minus:svg('<path d="M5 12h14"/>'),
 close:svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
 chevronLeft:svg('<path d="m15 18-6-6 6-6"/>'),
 arrowLeft:svg('<path d="M19 12H5"/><path d="m11 18-6-6 6-6"/>'),
 chevronRight:svg('<path d="m9 18 6-6-6-6"/>'),
 unfold:svg('<path d="M16 12h6"/><path d="M8 12H2"/><path d="m19 15 3-3-3-3"/><path d="m5 9-3 3 3 3"/>'),
 maximize:svg('<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>'),
 minimize:svg('<path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M21 8h-3a2 2 0 0 1-2-2V3"/><path d="M3 16h3a2 2 0 0 1 2 2v3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/>'),
 sidebar:svg('<rect x="3" y="4.5" width="18" height="15" rx="3"/><path d="M9 4.5v15"/>'),
 columns:svg('<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M12 3v18"/>'),
 external:svg('<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>'),
 /* Alfinete do "Sempre por cima" (achado 9) e retorno do "Trazer de volta" (achado 10). */
 pin:svg('<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>'),
 /* Modo mini: o Lucide `picture-in-picture-2` liga, o `maximize-2` volta à Mesa. */
 pictureInPicture2:svg('<path d="M21 9V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10c0 1.1.9 2 2 2h4"/><rect width="10" height="7" x="12" y="13" rx="2"/>'),
 maximize2:svg('<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" x2="14" y1="3" y2="10"/><line x1="3" x2="10" y1="21" y2="14"/>'),
 /* "Trazer de volta à Mesa" no cabeçalho do chat solto: o Lucide `panel-right-close`. */
 panelRightClose:svg('<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M15 3v18"/><path d="m8 9 3 3-3 3"/>'),
 undo:svg('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5v0a5.5 5.5 0 0 1-5.5 5.5H11"/>'),
 arrowUp:svg('<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>'),
 scan:svg('<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><circle cx="12" cy="12" r="3"/>'),
 square:svg('<rect width="14" height="14" x="5" y="5" rx="1"/>'),
 calculator:svg('<rect width="16" height="20" x="4" y="2" rx="2"/><path d="M8 6h8"/><path d="M8 10h.01"/><path d="M12 10h.01"/><path d="M16 10h.01"/><path d="M8 14h.01"/><path d="M12 14h.01"/><path d="M16 14v4"/><path d="M8 18h.01"/><path d="M12 18h.01"/>'),
 plug:svg('<path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/>'),
 search:svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>'),
 help:svg('<circle cx="12" cy="12" r="8.5"/><path d="M9.7 9.8A2.4 2.4 0 1 1 12 12.8V13.6M12 16.5H12.01"/>'),
 settings:svg('<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>'),
 chevronDown:svg('<path d="m6 9 6 6 6-6"/>'),
 chevronUp:svg('<path d="m18 15-6-6-6 6"/>'),
 paperclip:svg('<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>'),
 textQuote:svg('<path d="M17 6H3"/><path d="M21 12H8"/><path d="M21 18H8"/><path d="M3 12v6"/>'),
 phone:svg('<rect width="12" height="20" x="6" y="2" rx="2"/><path d="M11 18h2"/>'),
 camera:svg('<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>'),
 download:svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>'),
 /* Quadro do `@visualizar` (#70): o Lucide `presentation`. */
 board:svg('<path d="M2 3h20"/><path d="M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3"/><path d="m7 21 5-5 5 5"/>'),
 graph:svg('<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M7 16c3 0 4-9 7-9 2 0 3 3 6 3"/>'),
 contrast:svg('<circle cx="12" cy="12" r="10"/><path d="M12 6a6 6 0 0 1 0 12z" fill="currentColor" stroke="none"/>'),
 rotateCw:svg('<path d="M20 12a8 8 0 1 1-2.5-5.8"/><path d="M20 4v4.5h-4.5"/>'),
 /* "Tentar de novo" (#164): o Lucide `rotate-ccw`, no mesmo traço dos vizinhos. */
 crop:svg('<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>'),
 rotateCcw:svg('<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>'),
 /* Os Lucide `eye` e `archive`, das Configurações. */
 eye:svg('<path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/>'),
 archive:svg('<rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>'),
 sun:svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>'),
 moon:svg('<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>'),
 check:svg('<path d="M20 6 9 17l-5-5"/>'),
 clock:svg('<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>'),
 stop:svg('<rect x="5" y="5" width="14" height="14" rx="2"/>'),
 /* Faísca própria da Mesa (#61, icones-r2.html variante A), no traço 2 dos
    vizinhos; o resto do conjunto é o Lucide. */
 sparkles:svg('<path d="M11 3Q11.8 10.2 19 11Q11.8 11.8 11 19Q10.2 11.8 3 11Q10.2 10.2 11 3Z"/><path d="M19 2.5v4M17 4.5h4"/>'),
 bookmark:svg('<path d="M7 4.5h10V20l-5-4-5 4z"/>'),
 copy:svg('<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>'),
 pencil:svg('<path d="M5 19l1-4L16.5 4.500l3 3L9 18z"/>'),
 lock:svg('<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'),
 upload:svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>'),
 keyboard:svg('<path d="M10 8h.01"/><path d="M12 12h.01"/><path d="M14 8h.01"/><path d="M16 12h.01"/><path d="M18 8h.01"/><path d="M6 8h.01"/><path d="M7 16h10"/><path d="M8 12h.01"/><rect width="20" height="16" x="2" y="4" rx="2"/>'),
 messageSquare:svg('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'),
 more:svg('<g fill="currentColor" stroke="none"><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/><circle cx="5" cy="12" r="1.9"/></g>'),
 book:svg('<path d="M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM9 3v18M3 8h4M3 12h4M3 16h4"/>'),
 bookshelf:svg('<path d="M5 4v16M9 4v16M13 4l5 16M4 20h16"/>'),
 folder:svg('<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>'),
 file:svg('<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4"/>'),
 /* Sem faísca (rodada 3 de revisão, 2026-12-04): a ✨ é a marca genérica de "IA".
    O PDF pelo tutor é um documento sendo escrito; as Novidades, o que mudou. */
 squarePen:svg('<path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z"/>'),
 filePen:svg('<path d="M12.5 21H6V3h8l4 4v6.5"/><path d="M14 3v4h4"/><path d="M19.4 15.6a1.4 1.4 0 0 0-2-2L12 19v2h2z"/>'),
 history:svg('<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>'),
 image:svg('<rect x="3" y="4" width="18" height="16"/><path d="m3 16 5-5 5 5 3-3 5 5"/>'),
 layers:svg('<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>'),
 wrench:svg('<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>'),
 /* Dentro do selo redondo do Sobre, que já é o círculo. */
 exclamation:svg('<path d="M12 4v10"/><path d="M12 20h.01"/>'),
 alert:svg('<circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/>'),
 zoomIn:svg('<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3M11 8v6M8 11h6"/>'),
 star:svg('<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>'),
 listChecks:svg('<path d="m3 6 2 2 3-4M3 16l2 2 3-4M12 6h9M12 17h9"/>'),
 cpu:svg('<rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/>'),
};

export function icon(name){return icons[name]||'';}
