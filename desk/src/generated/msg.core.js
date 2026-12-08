// GERADO de core/msg.bend por `bun core/build.mjs` — não editar à mão.
// core/msg.bend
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
function $mark() {
  return "";
}
function $sep() {
  return "";
}
function $esc() {
  return "";
}
function $charStr(_c_0) {
  return _c_0 + "";
}
function $escapeChar_go(_c_0, _code_0) {
  if (_code_0 == 57344) {
    const _x_0 = $$esc();
    const _x_1 = $$mark();
    return _x_0 + _x_1;
  } else if ((_code_0 & 3) == 0) {
    return $charStr(_c_0);
  } else if (_code_0 == 57346) {
    const _x_2 = $$esc();
    const _x_3 = $$esc();
    return _x_2 + _x_3;
  } else if ((_code_0 & 3) == 2) {
    return $charStr(_c_0);
  } else if (_code_0 == 57345) {
    const _x_4 = $$esc();
    const _x_5 = $$sep();
    return _x_4 + _x_5;
  } else {
    return $charStr(_c_0);
  }
}
function $escapeChar(_c_0) {
  return $escapeChar_go(_c_0, $$Char_to_u32(_c_0));
}
function $escapeGo($0, $1) {
  for (;; ) {
    {
      const _s_0 = $0;
      const _acc_0 = $1;
      if (_s_0 === "") {
        return $String_reverse(_acc_0);
      } else {
        const _h_0 = _s_0.slice(0, char_len(_s_0));
        const _t_0 = _s_0.slice(char_len(_s_0));
        const _x_0 = $$String_reverse($$escapeChar(_h_0));
        $0 = _t_0;
        $1 = _x_0 + _acc_0;
        continue;
      }
    }
  }
}
function $escape(_s_0) {
  return $escapeGo(_s_0, "");
}
function $escapeParts(_parts_0) {
  if (_parts_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _parts_0["head"];
    const _t_0 = _parts_0["tail"];
    return { $: "Con", head: $$escape(_h_0), tail: $$escapeParts(_t_0) };
  }
}
function $pack(_parts_0) {
  const _x_0 = $$mark();
  const _x_1 = $$String_join($$escapeParts(_parts_0), $$sep());
  return _x_0 + _x_1;
}
function $msg(_key_0) {
  return $pack({ $: "Con", head: _key_0, tail: { $: "Nil" } });
}
function $msg1(_key_0, _n1_0, _v1_0) {
  return $pack({ $: "Con", head: _key_0, tail: { $: "Con", head: _n1_0, tail: { $: "Con", head: _v1_0, tail: { $: "Nil" } } } });
}
function $msg2(_key_0, _n1_0, _v1_0, _n2_0, _v2_0) {
  return $pack({ $: "Con", head: _key_0, tail: { $: "Con", head: _n1_0, tail: { $: "Con", head: _v1_0, tail: { $: "Con", head: _n2_0, tail: { $: "Con", head: _v2_0, tail: { $: "Nil" } } } } } });
}
function $msg3(_key_0, _n1_0, _v1_0, _n2_0, _v2_0, _n3_0, _v3_0) {
  return $pack({ $: "Con", head: _key_0, tail: { $: "Con", head: _n1_0, tail: { $: "Con", head: _v1_0, tail: { $: "Con", head: _n2_0, tail: { $: "Con", head: _v2_0, tail: { $: "Con", head: _n3_0, tail: { $: "Con", head: _v3_0, tail: { $: "Nil" } } } } } } } });
}
function $msg4(_key_0, _n1_0, _v1_0, _n2_0, _v2_0, _n3_0, _v3_0, _n4_0, _v4_0) {
  return $pack({ $: "Con", head: _key_0, tail: { $: "Con", head: _n1_0, tail: { $: "Con", head: _v1_0, tail: { $: "Con", head: _n2_0, tail: { $: "Con", head: _v2_0, tail: { $: "Con", head: _n3_0, tail: { $: "Con", head: _v3_0, tail: { $: "Con", head: _n4_0, tail: { $: "Con", head: _v4_0, tail: { $: "Nil" } } } } } } } } } });
}
function $isMsg(_s_0) {
  return $String_starts_with(_s_0, $$mark());
}
function $Char_to_u32(_c_0) {
  const _x_0 = char_code(_c_0);
  return _x_0;
}
function $String_reverse(_s_0) {
  return $String_reverse_go(_s_0, "");
}
function $String_join(_xs_0, _sep_0) {
  if (_xs_0.$ === "Nil") {
    return "";
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return $String_join_go(_t_0, _h_0, _sep_0);
  }
}
function $String_starts_with(_s_0, _p_0) {
  return $String_starts_with_go(_p_0, _s_0);
}
function $String_reverse_go($0, $1) {
  for (;; ) {
    {
      const _s_0 = $0;
      const _acc_0 = $1;
      if (_s_0 === "") {
        return _acc_0;
      } else {
        const _h_0 = _s_0.slice(0, char_len(_s_0));
        const _t_0 = _s_0.slice(char_len(_s_0));
        $0 = _t_0;
        $1 = _h_0 + _acc_0;
        continue;
      }
    }
  }
}
function $String_join_go(_xs_0, _h_0, _sep_0) {
  if (_xs_0.$ === "Nil") {
    return _h_0;
  } else {
    const _h2_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    const _x_0 = $$String_join_go(_t_0, _h2_0, _sep_0);
    const _x_1 = _sep_0 + _x_0;
    return _h_0 + _x_1;
  }
}
function $String_starts_with_go($0, $1, $2) {
  let $pc = 0;
  for (;; )
    switch ($pc) {
      case 0: {
        const _p_0 = $0;
        const _s_0 = $1;
        if (_p_0 === "") {
          return true;
        } else {
          const _y_0 = _p_0.slice(0, char_len(_p_0));
          const _yt_0 = _p_0.slice(char_len(_p_0));
          if (_s_0 === "") {
            return false;
          } else {
            const _x_0 = _s_0.slice(0, char_len(_s_0));
            const _xt_0 = _s_0.slice(char_len(_s_0));
            $0 = _yt_0;
            $1 = _xt_0;
            $2 = $$Char_is_eq(_x_0, _y_0);
            $pc = 1;
            continue;
          }
        }
      }
      case 1: {
        const _pt_0 = $0;
        const _t_0 = $1;
        const _same_0 = $2;
        if (!_same_0) {
          return false;
        } else {
          $0 = _pt_0;
          $1 = _t_0;
          $pc = 0;
          continue;
        }
      }
    }
}
function $Char_is_eq(_a_0, _b_0) {
  const _x_0 = char_code(_a_0);
  const _y_0 = char_code(_b_0);
  return _x_0 === _y_0;
}
var $$esc = $esc;
var $$mark = $mark;
var $$sep = $sep;
var $$Char_to_u32 = $Char_to_u32;
var $$escapeChar = $escapeChar;
var $$String_reverse = $String_reverse;
var $$escape = $escape;
var $$escapeParts = $escapeParts;
var $$String_join = $String_join;
var $$String_join_go = $String_join_go;
var $$Char_is_eq = $Char_is_eq;
var msg_default = {
  mark: run_lib(() => str_out(run_loop($mark())), 0),
  sep: run_lib(() => str_out(run_loop($sep())), 0),
  esc: run_lib(() => str_out(run_loop($esc())), 0),
  charStr: run_lib((a0) => str_out(run_loop($charStr(str_in(a0)))), 1),
  "escapeChar.go": run_lib((a0, a1) => str_out(run_loop($escapeChar_go(str_in(a0), a1))), 2),
  escapeChar: run_lib((a0) => str_out(run_loop($escapeChar(str_in(a0)))), 1),
  escapeGo: run_lib((a0, a1) => str_out(run_loop($escapeGo(str_in(a0), str_in(a1)))), 2),
  escape: run_lib((a0) => str_out(run_loop($escape(str_in(a0)))), 1),
  escapeParts: run_lib((a0) => run_loop($escapeParts(a0)), 1),
  pack: run_lib((a0) => str_out(run_loop($pack(a0))), 1),
  msg: run_lib((a0) => str_out(run_loop($msg(str_in(a0)))), 1),
  msg1: run_lib((a0, a1, a2) => str_out(run_loop($msg1(str_in(a0), str_in(a1), str_in(a2)))), 3),
  msg2: run_lib((a0, a1, a2, a3, a4) => str_out(run_loop($msg2(str_in(a0), str_in(a1), str_in(a2), str_in(a3), str_in(a4)))), 5),
  msg3: run_lib((a0, a1, a2, a3, a4, a5, a6) => str_out(run_loop($msg3(str_in(a0), str_in(a1), str_in(a2), str_in(a3), str_in(a4), str_in(a5), str_in(a6)))), 7),
  msg4: run_lib((a0, a1, a2, a3, a4, a5, a6, a7, a8) => str_out(run_loop($msg4(str_in(a0), str_in(a1), str_in(a2), str_in(a3), str_in(a4), str_in(a5), str_in(a6), str_in(a7), str_in(a8)))), 9),
  isMsg: run_lib((a0) => run_loop($isMsg(str_in(a0))), 1)
};
export {
  msg_default as default
};
