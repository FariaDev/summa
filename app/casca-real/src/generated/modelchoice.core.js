// GERADO de core/modelchoice.bend por `bun core/build.mjs` — não editar à mão.
// core/modelchoice.bend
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
function $activeModel(_refused_0, _saved_0, _fallback_0, _applied_0) {
  if (_refused_0) {
    if (_applied_0) {
      return _fallback_0;
    } else {
      return _saved_0;
    }
  } else {
    return _saved_0;
  }
}
function $shouldNotice(_refused_0, _hasSaved_0) {
  if (_refused_0) {
    return _hasSaved_0;
  } else {
    return false;
  }
}
var modelchoice_default = {
  activeModel: run_lib((a0, a1, a2, a3) => str_out(run_loop($activeModel(a0, str_in(a1), str_in(a2), a3))), 4),
  shouldNotice: run_lib((a0, a1) => run_loop($shouldNotice(a0, a1)), 2)
};
export {
  modelchoice_default as default
};
