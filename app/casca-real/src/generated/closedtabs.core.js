// GERADO de core/closedtabs.bend por `bun core/build.mjs` — não editar à mão.
// core/closedtabs.bend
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
function $limit() {
  return 10;
}
function $idOf(_tab_0) {
  const _id_0 = _tab_0["id"];
  return _id_0;
}
function $drop_head(_h_0, _rest_0, _same_0) {
  if (_same_0) {
    return _rest_0;
  } else {
    return { $: "Con", head: _h_0, tail: _rest_0 };
  }
}
function $forget(_stack_0, _id_0) {
  if (_stack_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _stack_0["head"];
    const _t_0 = _stack_0["tail"];
    return $drop_head(_h_0, $$forget(_t_0, _id_0), $$String_eq($$idOf(_h_0), _id_0));
  }
}
function $take(_stack_0, _n_0) {
  if (_stack_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _stack_0["head"];
    const _t_0 = _stack_0["tail"];
    if (_n_0 == 0) {
      return { $: "Nil" };
    } else {
      const _p_0 = _n_0 - 1;
      return { $: "Con", head: _h_0, tail: $$take(_t_0, _p_0) };
    }
  }
}
function $remember(_stack_0, _tab_0) {
  return $take({ $: "Con", head: _tab_0, tail: $$forget(_stack_0, $$idOf(_tab_0)) }, $$limit());
}
function $reopenable($0, $1) {
  for (;; ) {
    {
      const _open_0 = $0;
      const _stack_0 = $1;
      if (_open_0.$ === "Nil") {
        return _stack_0;
      } else {
        const _h_0 = _open_0["head"];
        const _t_0 = _open_0["tail"];
        $0 = _t_0;
        $1 = $$forget(_stack_0, _h_0);
        continue;
      }
    }
  }
}
function $slot_if(_at_0, _len_0, _over_0) {
  if (_over_0) {
    return _len_0;
  } else {
    return _at_0;
  }
}
function $slot(_at_0, _len_0) {
  return $slot_if(_at_0, _len_0, $$Nat_is_gt(_at_0, _len_0));
}
function $String_eq(_a_0, _b_0) {
  return $Cmp_is_eq($$String_order(_a_0, _b_0));
}
function $Nat_is_gt(_a_0, _b_0) {
  return $Cmp_is_gt(cmp_new(_a_0, _b_0));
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
function $Cmp_is_gt(_c_0) {
  if (_c_0.$ === "GT") {
    return true;
  } else {
    return false;
  }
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
var $$forget = $forget;
var $$idOf = $idOf;
var $$String_eq = $String_eq;
var $$take = $take;
var $$limit = $limit;
var $$Nat_is_gt = $Nat_is_gt;
var $$String_order = $String_order;
var closedtabs_default = {
  limit: run_lib(() => run_loop($limit()), 0),
  idOf: run_lib((a0) => str_out(run_loop($idOf(a0))), 1),
  "drop.head": run_lib((a0, a1, a2) => run_loop($drop_head(a0, a1, a2)), 3),
  forget: run_lib((a0, a1) => run_loop($forget(a0, str_in(a1))), 2),
  take: run_lib((a0, a1) => run_loop($take(a0, nat_in(a1))), 2),
  remember: run_lib((a0, a1) => run_loop($remember(a0, a1)), 2),
  reopenable: run_lib((a0, a1) => run_loop($reopenable(a0, a1)), 2),
  "slot.if": run_lib((a0, a1, a2) => run_loop($slot_if(nat_in(a0), nat_in(a1), a2)), 3),
  slot: run_lib((a0, a1) => run_loop($slot(nat_in(a0), nat_in(a1))), 2)
};
export {
  closedtabs_default as default
};
