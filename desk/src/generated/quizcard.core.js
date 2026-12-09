// GERADO de core/quizcard.bend por `bun core/build.mjs` — não editar à mão.
// core/quizcard.bend
function cmp_new(a, b) {
  return { $: a < b ? "LT" : a === b ? "EQ" : "GT" };
}
var char_new = function char_new(c) {
  return c < 55296 || c >= 57344 && c <= 1114111 ? String.fromCodePoint(c) : String.fromCharCode(56320, c >>> 22, c >>> 11 & 2047, c & 2047);
};
function char_len(s, at = 0) {
  return s[at] === "\uDC00" ? 4 : s.codePointAt(at) > 65535 ? 2 : 1;
}
function char_code(s) {
  return s.length < 4 ? s.codePointAt(0) : (s.charCodeAt(1) << 22 | s.charCodeAt(2) << 11 | s.charCodeAt(3)) >>> 0;
}
function str_out(s) {
  return s.replace(/\uDC00[^]{3}/gu, "�");
}
function str_in(s) {
  return s.replace(/\p{Cs}/gu, "�");
}
function run_loop(r) {
  while (r !== null && typeof r === "object" && r.$ === "$JMP") {
    r = r.f(r.x);
  }
  return r;
}
function run_lib(f, n) {
  return (...a) => a.length < n ? run_lib((...b) => f(...a, ...b), n - a.length) : run_loop(f(...a));
}
var $0eff = Object.create(null);
var io_file_append = new Set;
function $textoIgual(_a_0, _b_0) {
  return $String_eq($$String_to_lower(_a_0), $$String_to_lower(_b_0));
}
function $alternativaRepetida(_x_0, _xs_0) {
  if (_xs_0.$ === "Nil") {
    return false;
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    const _x_1 = $$textoIgual(_x_0, _h_0);
    const _x_2 = $$alternativaRepetida(_x_0, _t_0);
    return _x_1 || _x_2;
  }
}
function $alternativasValidas(_xs_0) {
  if (_xs_0.$ === "Nil") {
    return true;
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return $Bool_and($$Bool_not($$String_is_empty(_h_0)), $$Bool_and($$Bool_not($$alternativaRepetida(_h_0, _t_0)), $$alternativasValidas(_t_0)));
  }
}
function $cartaoValido(_opcoes_0, _certa_0) {
  return $Bool_and($$alternativasValidas(_opcoes_0), $$alternativaRepetida(_certa_0, _opcoes_0));
}
function $alternativaExataRepetida(_x_0, _xs_0) {
  if (_xs_0.$ === "Nil") {
    return false;
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    const _x_1 = $$String_eq(_x_0, _h_0);
    const _x_2 = $$alternativaExataRepetida(_x_0, _t_0);
    return _x_1 || _x_2;
  }
}
function $alternativasExatasValidas(_xs_0) {
  if (_xs_0.$ === "Nil") {
    return true;
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return $Bool_and($$Bool_not($$String_is_empty(_h_0)), $$Bool_and($$Bool_not($$alternativaExataRepetida(_h_0, _t_0)), $$alternativasExatasValidas(_t_0)));
  }
}
function $mesmoComprimento($0, $1) {
  for (;; ) {
    {
      const _xs_0 = $0;
      const _ys_0 = $1;
      if (_xs_0.$ === "Nil") {
        if (_ys_0.$ === "Nil") {
          return true;
        } else {
          return false;
        }
      } else {
        const _t_0 = _xs_0["tail"];
        if (_ys_0.$ === "Con") {
          const _fs_0 = _ys_0["tail"];
          $0 = _t_0;
          $1 = _fs_0;
          continue;
        } else {
          return false;
        }
      }
    }
  }
}
function $cartaoValidoComRotulos(_rotulos_0, _valores_0, _certa_0) {
  return $Bool_and($$mesmoComprimento(_rotulos_0, _valores_0), $$Bool_and($$alternativasExatasValidas(_rotulos_0), $$Bool_and($$alternativasExatasValidas(_valores_0), $$alternativaExataRepetida(_certa_0, _valores_0))));
}
function $newCard() {
  return { $: "Card", answered: false, correct: false, dismissed: false, send: { $: "SendState.NotSent" }, choice: "" };
}
function $sendIsSent(_send_0) {
  if (_send_0.$ === "SendState.Sent") {
    return true;
  } else if (_send_0.$ === "SendState.Sending") {
    return true;
  } else {
    return false;
  }
}
function $revealAllowed(_card_0) {
  const _answered_0 = _card_0["answered"];
  return _answered_0;
}
function $isSent(_card_0) {
  const _send_0 = _card_0["send"];
  return $sendIsSent(_send_0);
}
function $sendNameOf(_send_0) {
  if (_send_0.$ === "SendState.NotSent") {
    return "notSent";
  } else if (_send_0.$ === "SendState.Sending") {
    return "sending";
  } else {
    return "sent";
  }
}
function $sendName(_card_0) {
  const _send_0 = _card_0["send"];
  return $sendNameOf(_send_0);
}
function $answerBySend(_send_0, _answered_0, _correctOld_0, _dismissed_0, _choiceOld_0, _choice_0, _correct_0) {
  if (_send_0.$ === "SendState.Sent") {
    return { $: "Card", answered: _answered_0, correct: _correctOld_0, dismissed: _dismissed_0, send: { $: "SendState.Sent" }, choice: _choiceOld_0 };
  } else if (_send_0.$ === "SendState.Sending") {
    return { $: "Card", answered: _answered_0, correct: _correctOld_0, dismissed: _dismissed_0, send: { $: "SendState.Sending" }, choice: _choiceOld_0 };
  } else {
    if (_answered_0) {
      return { $: "Card", answered: true, correct: _correctOld_0, dismissed: _dismissed_0, send: { $: "SendState.NotSent" }, choice: _choiceOld_0 };
    } else {
      return { $: "Card", answered: true, correct: _correct_0, dismissed: _dismissed_0, send: { $: "SendState.NotSent" }, choice: _choice_0 };
    }
  }
}
function $answerCard(_card_0, _choice_0, _correct_0) {
  const _answered_0 = _card_0["answered"];
  const _correctOld_0 = _card_0["correct"];
  const _dismissed_0 = _card_0["dismissed"];
  const _send_0 = _card_0["send"];
  const _choiceOld_0 = _card_0["choice"];
  return $answerBySend(_send_0, _answered_0, _correctOld_0, _dismissed_0, _choiceOld_0, _choice_0, _correct_0);
}
function $concludeIfFree(_correct_0, _choice_0, _dismissed_0, _answered_0) {
  if (_dismissed_0) {
    return { $: "Conclude.Dismissed" };
  } else {
    if (!_answered_0) {
      return { $: "Conclude.NeedsAnswer" };
    } else {
      return { $: "Conclude.Start", card: { $: "Card", answered: true, correct: _correct_0, dismissed: false, send: { $: "SendState.Sending" }, choice: _choice_0 } };
    }
  }
}
function $concludeBySend(_send_0, _correct_0, _choice_0, _dismissed_0, _answered_0) {
  if (_send_0.$ === "SendState.Sent") {
    return { $: "Conclude.Already" };
  } else if (_send_0.$ === "SendState.Sending") {
    return { $: "Conclude.Already" };
  } else {
    return $concludeIfFree(_correct_0, _choice_0, _dismissed_0, _answered_0);
  }
}
function $concludeCard(_card_0) {
  const _answered_0 = _card_0["answered"];
  const _correct_0 = _card_0["correct"];
  const _dismissed_0 = _card_0["dismissed"];
  const _send_0 = _card_0["send"];
  const _choice_0 = _card_0["choice"];
  return $concludeBySend(_send_0, _correct_0, _choice_0, _dismissed_0, _answered_0);
}
function $confirmBySend(_send_0, _answered_0, _correct_0, _dismissed_0, _choice_0) {
  if (_send_0.$ === "SendState.Sending") {
    return { $: "Card", answered: _answered_0, correct: _correct_0, dismissed: _dismissed_0, send: { $: "SendState.Sent" }, choice: _choice_0 };
  } else if (_send_0.$ === "SendState.Sent") {
    return { $: "Card", answered: _answered_0, correct: _correct_0, dismissed: _dismissed_0, send: { $: "SendState.Sent" }, choice: _choice_0 };
  } else {
    return { $: "Card", answered: _answered_0, correct: _correct_0, dismissed: _dismissed_0, send: { $: "SendState.NotSent" }, choice: _choice_0 };
  }
}
function $confirmSend(_card_0) {
  const _answered_0 = _card_0["answered"];
  const _correct_0 = _card_0["correct"];
  const _dismissed_0 = _card_0["dismissed"];
  const _send_0 = _card_0["send"];
  const _choice_0 = _card_0["choice"];
  return $confirmBySend(_send_0, _answered_0, _correct_0, _dismissed_0, _choice_0);
}
function $abortIfProven(_answered_0, _correct_0, _dismissed_0, _choice_0, _provenNotSent_0) {
  if (_provenNotSent_0) {
    return { $: "Card", answered: _answered_0, correct: _correct_0, dismissed: _dismissed_0, send: { $: "SendState.NotSent" }, choice: _choice_0 };
  } else {
    return { $: "Card", answered: _answered_0, correct: _correct_0, dismissed: _dismissed_0, send: { $: "SendState.Sending" }, choice: _choice_0 };
  }
}
function $abortBySend(_send_0, _answered_0, _correct_0, _dismissed_0, _choice_0, _provenNotSent_0) {
  if (_send_0.$ === "SendState.Sending") {
    return $abortIfProven(_answered_0, _correct_0, _dismissed_0, _choice_0, _provenNotSent_0);
  } else if (_send_0.$ === "SendState.Sent") {
    return { $: "Card", answered: _answered_0, correct: _correct_0, dismissed: _dismissed_0, send: { $: "SendState.Sent" }, choice: _choice_0 };
  } else {
    return { $: "Card", answered: _answered_0, correct: _correct_0, dismissed: _dismissed_0, send: { $: "SendState.NotSent" }, choice: _choice_0 };
  }
}
function $abortSend(_card_0, _provenNotSent_0) {
  const _answered_0 = _card_0["answered"];
  const _correct_0 = _card_0["correct"];
  const _dismissed_0 = _card_0["dismissed"];
  const _send_0 = _card_0["send"];
  const _choice_0 = _card_0["choice"];
  return $abortBySend(_send_0, _answered_0, _correct_0, _dismissed_0, _choice_0, _provenNotSent_0);
}
function $dismissCard(_card_0) {
  const _answered_0 = _card_0["answered"];
  const _correct_0 = _card_0["correct"];
  const _send_0 = _card_0["send"];
  const _choice_0 = _card_0["choice"];
  return { $: "Card", answered: _answered_0, correct: _correct_0, dismissed: true, send: _send_0, choice: _choice_0 };
}
function $String_eq(_a_0, _b_0) {
  return $Cmp_is_eq($$String_order(_a_0, _b_0));
}
function $String_to_lower(_s_0) {
  if (_s_0 === "") {
    return "";
  } else {
    const _h_0 = _s_0.slice(0, char_len(_s_0));
    const _t_0 = _s_0.slice(char_len(_s_0));
    return $$Char_to_lower(_h_0) + $$String_to_lower(_t_0);
  }
}
function $Bool_and(_a_0, _b_0) {
  if (!_a_0) {
    return false;
  } else {
    return _b_0;
  }
}
function $Bool_not(_b_0) {
  if (!_b_0) {
    return true;
  } else {
    return false;
  }
}
function $String_is_empty(_s_0) {
  if (_s_0 === "") {
    return true;
  } else {
    return false;
  }
}
function $Cmp_is_eq(_c_0) {
  if (_c_0.$ === "EQ") {
    return true;
  } else {
    return false;
  }
}
function $String_order(_a_0, _b_0) {
  return $String_order_go(_a_0, _b_0, { $: "EQ" });
}
function $Char_to_lower(_c_0) {
  const _x_0 = char_code(_c_0);
  const _x_1 = $$Bool_to_u32($$Char_is_upper(_c_0));
  const _x_2 = Math.imul(_x_1, 32) >>> 0;
  return char_new(_x_0 + _x_2 >>> 0);
}
function $String_order_go($0, $1, $2) {
  for (;; ) {
    {
      const _a_0 = $0;
      const _b_0 = $1;
      const _c_0 = $2;
      if (_a_0 === "") {
        if (_b_0 !== "") {
          if (_c_0.$ === "EQ") {
            return { $: "LT" };
          } else {
            return _c_0;
          }
        } else {
          return _c_0;
        }
      } else {
        const _t_1 = _a_0.slice(0, char_len(_a_0));
        const _x_0 = char_code(_t_1);
        const _t_2 = _a_0.slice(char_len(_a_0));
        if (_b_0 === "") {
          if (_c_0.$ === "EQ") {
            return { $: "GT" };
          } else {
            return _c_0;
          }
        } else {
          const _t_3 = _b_0.slice(0, char_len(_b_0));
          const _y_0 = char_code(_t_3);
          const _t2_0 = _b_0.slice(char_len(_b_0));
          if (_c_0.$ === "EQ") {
            $0 = _t_2;
            $1 = _t2_0;
            $2 = cmp_new(_x_0, _y_0);
            continue;
          } else {
            return _c_0;
          }
        }
      }
    }
  }
}
function $Bool_to_u32(_b_0) {
  if (!_b_0) {
    return 0;
  } else {
    return 1;
  }
}
function $Char_is_upper(_c_0) {
  const _x_0 = char_code(_c_0);
  return $Bool_and(_x_0 >= 65, _x_0 <= 90);
}
var $$String_to_lower = $String_to_lower;
var $$textoIgual = $textoIgual;
var $$alternativaRepetida = $alternativaRepetida;
var $$String_is_empty = $String_is_empty;
var $$Bool_not = $Bool_not;
var $$alternativasValidas = $alternativasValidas;
var $$Bool_and = $Bool_and;
var $$String_eq = $String_eq;
var $$alternativaExataRepetida = $alternativaExataRepetida;
var $$alternativasExatasValidas = $alternativasExatasValidas;
var $$mesmoComprimento = $mesmoComprimento;
var $$String_order = $String_order;
var $$Char_to_lower = $Char_to_lower;
var $$Char_is_upper = $Char_is_upper;
var $$Bool_to_u32 = $Bool_to_u32;
var quizcard_default = {
  textoIgual: run_lib((a0, a1) => run_loop($textoIgual(str_in(a0), str_in(a1))), 2),
  alternativaRepetida: run_lib((a0, a1) => run_loop($alternativaRepetida(str_in(a0), a1)), 2),
  alternativasValidas: run_lib((a0) => run_loop($alternativasValidas(a0)), 1),
  cartaoValido: run_lib((a0, a1) => run_loop($cartaoValido(a0, str_in(a1))), 2),
  alternativaExataRepetida: run_lib((a0, a1) => run_loop($alternativaExataRepetida(str_in(a0), a1)), 2),
  alternativasExatasValidas: run_lib((a0) => run_loop($alternativasExatasValidas(a0)), 1),
  mesmoComprimento: run_lib((a0, a1) => run_loop($mesmoComprimento(a0, a1)), 2),
  cartaoValidoComRotulos: run_lib((a0, a1, a2) => run_loop($cartaoValidoComRotulos(a0, a1, str_in(a2))), 3),
  newCard: run_lib(() => run_loop($newCard()), 0),
  sendIsSent: run_lib((a0) => run_loop($sendIsSent(a0)), 1),
  revealAllowed: run_lib((a0) => run_loop($revealAllowed(a0)), 1),
  isSent: run_lib((a0) => run_loop($isSent(a0)), 1),
  sendNameOf: run_lib((a0) => str_out(run_loop($sendNameOf(a0))), 1),
  sendName: run_lib((a0) => str_out(run_loop($sendName(a0))), 1),
  answerBySend: run_lib((a0, a1, a2, a3, a4, a5, a6) => run_loop($answerBySend(a0, a1, a2, a3, str_in(a4), str_in(a5), a6)), 7),
  answerCard: run_lib((a0, a1, a2) => run_loop($answerCard(a0, str_in(a1), a2)), 3),
  concludeIfFree: run_lib((a0, a1, a2, a3) => run_loop($concludeIfFree(a0, str_in(a1), a2, a3)), 4),
  concludeBySend: run_lib((a0, a1, a2, a3, a4) => run_loop($concludeBySend(a0, a1, str_in(a2), a3, a4)), 5),
  concludeCard: run_lib((a0) => run_loop($concludeCard(a0)), 1),
  confirmBySend: run_lib((a0, a1, a2, a3, a4) => run_loop($confirmBySend(a0, a1, a2, a3, str_in(a4))), 5),
  confirmSend: run_lib((a0) => run_loop($confirmSend(a0)), 1),
  abortIfProven: run_lib((a0, a1, a2, a3, a4) => run_loop($abortIfProven(a0, a1, a2, str_in(a3), a4)), 5),
  abortBySend: run_lib((a0, a1, a2, a3, a4, a5) => run_loop($abortBySend(a0, a1, a2, a3, str_in(a4), a5)), 6),
  abortSend: run_lib((a0, a1) => run_loop($abortSend(a0, a1)), 2),
  dismissCard: run_lib((a0) => run_loop($dismissCard(a0)), 1)
};
export {
  quizcard_default as default
};
