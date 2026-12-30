// GERADO de core/contaconferida.bend por `bun core/build.mjs` — não editar à mão.
// core/contaconferida.bend
function cmp_new(a, b) {
  return { $: a < b ? "LT" : a === b ? "EQ" : "GT" };
}
function nat_in(n) {
  if (!Number.isInteger(n) || n < 0 || n > 2 ** 53) {
    throw "bend: expected a Nat host number: an integer from 0 to 2^53";
  }
  return n;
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
function $minimo(_temLetra_0) {
  if (_temLetra_0) {
    return 10;
  } else {
    return 1;
  }
}
function $decidir_medida(_bastam_0, _instavel_0) {
  if (_bastam_0) {
    if (!_instavel_0) {
      return { $: "Conta.Bate" };
    } else {
      return { $: "Conta.NaoDeu" };
    }
  } else {
    return { $: "Conta.NaoDeu" };
  }
}
function $decidir(_diferente_0, _temLetra_0, _iguais_0, _duvidas_0) {
  if (_diferente_0) {
    return { $: "Conta.NaoBate" };
  } else {
    return $decidir_medida($$Nat_is_ge(_iguais_0, $$minimo(_temLetra_0)), $$Nat_is_gt(_duvidas_0, _iguais_0));
  }
}
function $Nat_is_ge(_a_0, _b_0) {
  return $Cmp_is_ge(cmp_new(_a_0, _b_0));
}
function $Nat_is_gt(_a_0, _b_0) {
  return $Cmp_is_gt(cmp_new(_a_0, _b_0));
}
function $Cmp_is_ge(_c_0) {
  if (_c_0.$ === "LT") {
    return false;
  } else {
    return true;
  }
}
function $Cmp_is_gt(_c_0) {
  if (_c_0.$ === "GT") {
    return true;
  } else {
    return false;
  }
}
var $$minimo = $minimo;
var $$Nat_is_ge = $Nat_is_ge;
var $$Nat_is_gt = $Nat_is_gt;
var contaconferida_default = {
  minimo: run_lib((a0) => run_loop($minimo(a0)), 1),
  "decidir.medida": run_lib((a0, a1) => run_loop($decidir_medida(a0, a1)), 2),
  decidir: run_lib((a0, a1, a2, a3) => run_loop($decidir(a0, a1, nat_in(a2), nat_in(a3))), 4)
};
export {
  contaconferida_default as default
};
