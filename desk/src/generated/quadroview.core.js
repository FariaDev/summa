// GERADO de core/quadroview.bend por `bun core/build.mjs` — não editar à mão.
// core/quadroview.bend
function cmp_new(a, b) {
  return { $: a < b ? "LT" : a === b ? "EQ" : "GT" };
}
function nat_in(n) {
  if (!Number.isInteger(n) || n < 0 || n > 2 ** 53) {
    throw "bend: expected a Nat host number: an integer from 0 to 2^53";
  }
  return n;
}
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
function $restoreTab_has(_tabs_0, _open_0) {
  if (_tabs_0.$ === "Nil") {
    return false;
  } else {
    const _head_0 = _tabs_0["head"];
    const _tail_0 = _tabs_0["tail"];
    const _x_0 = $$String_eq(_head_0, _open_0);
    const _x_1 = $$restoreTab_has(_tail_0, _open_0);
    return _x_0 || _x_1;
  }
}
function $restoreTab_last($0, $1) {
  for (;; ) {
    {
      const _tabs_0 = $0;
      const _last_0 = $1;
      if (_tabs_0.$ === "Nil") {
        return _last_0;
      } else {
        const _head_0 = _tabs_0["head"];
        const _tail_0 = _tabs_0["tail"];
        $0 = _tail_0;
        $1 = _head_0;
        continue;
      }
    }
  }
}
function $restoreTab_pick(_matched_0, _tabs_0, _open_0) {
  if (_matched_0) {
    return _open_0;
  } else {
    return $restoreTab_last(_tabs_0, "");
  }
}
function $restoreTab(_tabs_0, _open_0) {
  return $restoreTab_pick($$restoreTab_has(_tabs_0, _open_0), _tabs_0, _open_0);
}
function $clampStep(_negative_0, _step_0, _total_0) {
  if (_negative_0) {
    return 0;
  } else {
    const _x_0 = _total_0 < 1 ? 0 : _total_0 - 1;
    return _step_0 < _x_0 ? _step_0 : _x_0;
  }
}
function $revisePiece_keep(_found_0, _input_0, _tail_0) {
  if (_found_0) {
    return { $: "Con", head: _input_0, tail: _tail_0 };
  } else {
    return _tail_0;
  }
}
function $revisePiece_inputs(_inputs_0, _names_0) {
  if (_inputs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _t_0 = _inputs_0["head"];
    const _name_0 = _t_0["name"];
    const _value_0 = _t_0["value"];
    const _tail_0 = _inputs_0["tail"];
    return $revisePiece_keep($$restoreTab_has(_names_0, _name_0), { $: "Entrada", name: _name_0, value: _value_0 }, $$revisePiece_inputs(_tail_0, _names_0));
  }
}
function $revisePiece_byKit(_same_0, _negative_0, _step_0, _total_0, _inputs_0, _names_0) {
  if (_same_0) {
    return { $: "Revisao", step: $$clampStep(_negative_0, _step_0, _total_0), inputs: $$revisePiece_inputs(_inputs_0, _names_0) };
  } else {
    return { $: "Revisao", step: 0, inputs: { $: "Nil" } };
  }
}
function $revisePiece(_oldKit_0, _newKit_0, _negative_0, _step_0, _total_0, _inputs_0, _names_0) {
  return $revisePiece_byKit($$String_eq(_oldKit_0, _newKit_0), _negative_0, _step_0, _total_0, _inputs_0, _names_0);
}
function $askStep(_painted_0, _total_0) {
  return $clampStep(false, _painted_0, _total_0);
}
function $String_eq(_a_0, _b_0) {
  return $Cmp_is_eq($$String_order(_a_0, _b_0));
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
var $$String_eq = $String_eq;
var $$restoreTab_has = $restoreTab_has;
var $$revisePiece_inputs = $revisePiece_inputs;
var $$clampStep = $clampStep;
var $$String_order = $String_order;
var quadroview_default = {
  "restoreTab.has": run_lib((a0, a1) => run_loop($restoreTab_has(a0, str_in(a1))), 2),
  "restoreTab.last": run_lib((a0, a1) => str_out(run_loop($restoreTab_last(a0, str_in(a1)))), 2),
  "restoreTab.pick": run_lib((a0, a1, a2) => str_out(run_loop($restoreTab_pick(a0, a1, str_in(a2)))), 3),
  restoreTab: run_lib((a0, a1) => str_out(run_loop($restoreTab(a0, str_in(a1)))), 2),
  clampStep: run_lib((a0, a1, a2) => run_loop($clampStep(a0, nat_in(a1), nat_in(a2))), 3),
  "revisePiece.keep": run_lib((a0, a1, a2) => run_loop($revisePiece_keep(a0, a1, a2)), 3),
  "revisePiece.inputs": run_lib((a0, a1) => run_loop($revisePiece_inputs(a0, a1)), 2),
  "revisePiece.byKit": run_lib((a0, a1, a2, a3, a4, a5) => run_loop($revisePiece_byKit(a0, a1, nat_in(a2), nat_in(a3), a4, a5)), 6),
  revisePiece: run_lib((a0, a1, a2, a3, a4, a5, a6) => run_loop($revisePiece(str_in(a0), str_in(a1), a2, nat_in(a3), nat_in(a4), a5, a6)), 7),
  askStep: run_lib((a0, a1) => run_loop($askStep(nat_in(a0), nat_in(a1))), 2)
};
export {
  quadroview_default as default
};
