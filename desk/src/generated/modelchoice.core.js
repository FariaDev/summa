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
function $activeWhenSaved(_savedFound_0, _saved_0, _fallback_0) {
  if (_savedFound_0) {
    return _saved_0;
  } else {
    return _fallback_0;
  }
}
function $activeWhenReady(_hasSaved_0, _savedFound_0, _saved_0, _fallback_0) {
  if (!_hasSaved_0) {
    return _saved_0;
  } else {
    return $activeWhenSaved(_savedFound_0, _saved_0, _fallback_0);
  }
}
function $activeModel(_catalogReady_0, _hasSaved_0, _savedFound_0, _saved_0, _fallback_0) {
  if (!_catalogReady_0) {
    return _saved_0;
  } else {
    return $activeWhenReady(_hasSaved_0, _savedFound_0, _saved_0, _fallback_0);
  }
}
function $shouldNoticeReady(_hasSaved_0, _savedFound_0) {
  if (!_hasSaved_0) {
    return false;
  } else {
    return $Bool_not(_savedFound_0);
  }
}
function $shouldNotice(_catalogReady_0, _hasSaved_0, _savedFound_0) {
  if (!_catalogReady_0) {
    return false;
  } else {
    return $shouldNoticeReady(_hasSaved_0, _savedFound_0);
  }
}
function $Bool_not(_b_0) {
  if (!_b_0) {
    return true;
  } else {
    return false;
  }
}
var modelchoice_default = {
  activeWhenSaved: run_lib((a0, a1, a2) => str_out(run_loop($activeWhenSaved(a0, str_in(a1), str_in(a2)))), 3),
  activeWhenReady: run_lib((a0, a1, a2, a3) => str_out(run_loop($activeWhenReady(a0, a1, str_in(a2), str_in(a3)))), 4),
  activeModel: run_lib((a0, a1, a2, a3, a4) => str_out(run_loop($activeModel(a0, a1, a2, str_in(a3), str_in(a4)))), 5),
  shouldNoticeReady: run_lib((a0, a1) => run_loop($shouldNoticeReady(a0, a1)), 2),
  shouldNotice: run_lib((a0, a1, a2) => run_loop($shouldNotice(a0, a1, a2)), 3)
};
export {
  modelchoice_default as default
};
