// GERADO de core/passivity.bend por `bun core/build.mjs` — não editar à mão.
// core/passivity.bend
function cmp_new(a, b) {
  return { $: a < b ? "LT" : a === b ? "EQ" : "GT" };
}
function nat_chk(n) {
  if (n > 281474976710655) {
    throw "bend: a Nat past the largest immediate 2^48-1";
  }
  return n;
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
function $hasAttempt(_facts_0) {
  const _image_0 = _facts_0["image"];
  const _notebookChanged_0 = _facts_0["notebookChanged"];
  const _quiz_0 = _facts_0["quiz"];
  const _math_0 = _facts_0["math"];
  const _words_0 = _facts_0["words"];
  const _x_0 = $$Nat_is_le(12, _words_0);
  const _x_1 = _math_0 || _x_0;
  const _x_2 = _quiz_0 || _x_1;
  const _x_3 = _notebookChanged_0 || _x_2;
  return _image_0 || _x_3;
}
function $nextStreak(_streak_0, _attempted_0) {
  if (_attempted_0) {
    return 0;
  } else {
    return nat_chk(_streak_0 + 1);
  }
}
function $within(_today_0, _day_0, _days_0) {
  const _x_0 = _today_0 < _day_0 ? 0 : _today_0 - _day_0;
  return $Bool_and($$Nat_is_le(_day_0, _today_0), _x_0 < _days_0);
}
function $recordDismissal(_today_0, _previous_0) {
  if (_previous_0.$ === "NoDismissal") {
    return { $: "Dismissed", day: _today_0, raised: false };
  } else {
    const _day_0 = _previous_0["day"];
    const _raised_0 = _previous_0["raised"];
    const _x_0 = $$within(_today_0, _day_0, 14);
    const _x_1 = $$Bool_and(_raised_0, $$within(_today_0, _day_0, 30));
    return { $: "Dismissed", day: _today_0, raised: _x_0 || _x_1 };
  }
}
function $threshold_value(_raised_0) {
  if (_raised_0) {
    return 6;
  } else {
    return 4;
  }
}
function $threshold_at(_today_0, _dismissal_0) {
  if (_dismissal_0.$ === "NoDismissal") {
    return 4;
  } else {
    const _day_0 = _dismissal_0["day"];
    const _raised_0 = _dismissal_0["raised"];
    return $threshold_value($$Bool_and(_raised_0, $$within(_today_0, _day_0, 30)));
  }
}
function $threshold(_recentDismissals_0, _context_0) {
  const _today_0 = _recentDismissals_0["today"];
  const _exercise_0 = _recentDismissals_0["exercise"];
  const __0 = _recentDismissals_0["reviewRedo"];
  if (_context_0.$ === "Exercise") {
    return $threshold_at(_today_0, _exercise_0);
  } else {
    return $threshold_at(_today_0, __0);
  }
}
function $shouldWarn(_streak_0, _limit_0, _gateOpen_0, _warnedThisSession_0, _silenced_0) {
  return $Bool_and(_gateOpen_0, $$Bool_and($$Bool_not(_warnedThisSession_0), $$Bool_and($$Bool_not(_silenced_0), $$Nat_is_le(_limit_0, _streak_0))));
}
function $Nat_is_le(_a_0, _b_0) {
  return $Cmp_is_le(cmp_new(_a_0, _b_0));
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
function $Cmp_is_le(_c_0) {
  if (_c_0.$ === "GT") {
    return false;
  } else {
    return true;
  }
}
var $$Nat_is_le = $Nat_is_le;
var $$within = $within;
var $$Bool_and = $Bool_and;
var $$Bool_not = $Bool_not;
var passivity_default = {
  hasAttempt: run_lib((a0) => run_loop($hasAttempt(a0)), 1),
  nextStreak: run_lib((a0, a1) => run_loop($nextStreak(nat_in(a0), a1)), 2),
  within: run_lib((a0, a1, a2) => run_loop($within(nat_in(a0), nat_in(a1), nat_in(a2))), 3),
  recordDismissal: run_lib((a0, a1) => run_loop($recordDismissal(nat_in(a0), a1)), 2),
  "threshold.value": run_lib((a0) => run_loop($threshold_value(a0)), 1),
  "threshold.at": run_lib((a0, a1) => run_loop($threshold_at(nat_in(a0), a1)), 2),
  threshold: run_lib((a0, a1) => run_loop($threshold(a0, a1)), 2),
  shouldWarn: run_lib((a0, a1, a2, a3, a4) => run_loop($shouldWarn(nat_in(a0), nat_in(a1), a2, a3, a4)), 5)
};
export {
  passivity_default as default
};
