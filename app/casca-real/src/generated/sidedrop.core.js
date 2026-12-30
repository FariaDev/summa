// GERADO de core/sidedrop.bend por `bun core/build.mjs` — não editar à mão.
// core/sidedrop.bend
function cmp_new(a, b) {
  return { $: a < b ? "LT" : a === b ? "EQ" : "GT" };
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
function $usable_if(_empty_0, _same_0) {
  if (_empty_0) {
    return false;
  } else {
    return $Bool_not(_same_0);
  }
}
function $usable(_path_0, _dragged_0) {
  return $usable_if($$String_is_empty(_path_0), $$String_eq(_path_0, _dragged_0));
}
function $pick(_path_0, _rest_0, _ok_0) {
  if (_ok_0) {
    return _path_0;
  } else {
    return _rest_0;
  }
}
function $spare(_tabs_0, _dragged_0) {
  if (_tabs_0.$ === "Nil") {
    return "";
  } else {
    const _h_0 = _tabs_0["head"];
    const _t_0 = _tabs_0["tail"];
    return $pick(_h_0, $$spare(_t_0, _dragged_0), $$usable(_h_0, _dragged_0));
  }
}
function $partner(_there_0, _here_0, _tabs_0, _dragged_0) {
  return $pick(_there_0, $$pick(_here_0, $$spare(_tabs_0, _dragged_0), $$usable(_here_0, _dragged_0)), $$usable(_there_0, _dragged_0));
}
function $place_if(_toRight_0, _dragged_0, _other_0) {
  if (_toRight_0) {
    return { $: "Sides", left: _other_0, right: _dragged_0 };
  } else {
    return { $: "Sides", left: _dragged_0, right: _other_0 };
  }
}
function $place_some(_none_0, _toRight_0, _dragged_0, _other_0) {
  if (_none_0) {
    return { $: "Sides", left: "", right: "" };
  } else {
    return $place_if(_toRight_0, _dragged_0, _other_0);
  }
}
function $place(_toRight_0, _dragged_0, _other_0) {
  return $place_some($$String_is_empty(_other_0), _toRight_0, _dragged_0, _other_0);
}
function $chosen(_toRight_0, _left_0, _right_0) {
  if (_toRight_0) {
    return _right_0;
  } else {
    return _left_0;
  }
}
function $opposite(_toRight_0, _left_0, _right_0) {
  if (_toRight_0) {
    return _left_0;
  } else {
    return _right_0;
  }
}
function $drop(_toRight_0, _dragged_0, _left_0, _right_0, _tabs_0) {
  return $place(_toRight_0, _dragged_0, $$partner($$opposite(_toRight_0, _left_0, _right_0), $$chosen(_toRight_0, _left_0, _right_0), _tabs_0, _dragged_0));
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
var $$String_is_empty = $String_is_empty;
var $$String_eq = $String_eq;
var $$spare = $spare;
var $$usable = $usable;
var $$pick = $pick;
var $$opposite = $opposite;
var $$chosen = $chosen;
var $$partner = $partner;
var $$String_order = $String_order;
var sidedrop_default = {
  "usable.if": run_lib((a0, a1) => run_loop($usable_if(a0, a1)), 2),
  usable: run_lib((a0, a1) => run_loop($usable(str_in(a0), str_in(a1))), 2),
  pick: run_lib((a0, a1, a2) => str_out(run_loop($pick(str_in(a0), str_in(a1), a2))), 3),
  spare: run_lib((a0, a1) => str_out(run_loop($spare(a0, str_in(a1)))), 2),
  partner: run_lib((a0, a1, a2, a3) => str_out(run_loop($partner(str_in(a0), str_in(a1), a2, str_in(a3)))), 4),
  "place.if": run_lib((a0, a1, a2) => run_loop($place_if(a0, str_in(a1), str_in(a2))), 3),
  "place.some": run_lib((a0, a1, a2, a3) => run_loop($place_some(a0, a1, str_in(a2), str_in(a3))), 4),
  place: run_lib((a0, a1, a2) => run_loop($place(a0, str_in(a1), str_in(a2))), 3),
  chosen: run_lib((a0, a1, a2) => str_out(run_loop($chosen(a0, str_in(a1), str_in(a2)))), 3),
  opposite: run_lib((a0, a1, a2) => str_out(run_loop($opposite(a0, str_in(a1), str_in(a2)))), 3),
  drop: run_lib((a0, a1, a2, a3, a4) => run_loop($drop(a0, str_in(a1), str_in(a2), str_in(a3), a4)), 5)
};
export {
  sidedrop_default as default
};
