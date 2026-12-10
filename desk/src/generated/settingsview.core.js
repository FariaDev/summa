// GERADO de core/settingsview.bend por `bun core/build.mjs` — não editar à mão.
// core/settingsview.bend
function cmp_new(a, b) {
  return { $: a < b ? "LT" : a === b ? "EQ" : "GT" };
}
function nat_divmod(a, b) {
  return b === 0 ? { $: "Tuple", fst: 0, snd: a } : { $: "Tuple", fst: Math.trunc(a / b), snd: a % b };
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
function $msg_mark() {
  return "";
}
function $msg_sep() {
  return "";
}
function $msg_esc() {
  return "";
}
function $msg_charStr(_c_0) {
  return _c_0 + "";
}
function $msg_escapeChar_go(_c_0, _code_0) {
  if (_code_0 == 57344) {
    const _x_0 = $$msg_esc();
    const _x_1 = $$msg_mark();
    return _x_0 + _x_1;
  } else if ((_code_0 & 3) == 0) {
    return $msg_charStr(_c_0);
  } else if (_code_0 == 57346) {
    const _x_2 = $$msg_esc();
    const _x_3 = $$msg_esc();
    return _x_2 + _x_3;
  } else if ((_code_0 & 3) == 2) {
    return $msg_charStr(_c_0);
  } else if (_code_0 == 57345) {
    const _x_4 = $$msg_esc();
    const _x_5 = $$msg_sep();
    return _x_4 + _x_5;
  } else {
    return $msg_charStr(_c_0);
  }
}
function $msg_escapeChar(_c_0) {
  return $msg_escapeChar_go(_c_0, $$Char_to_u32(_c_0));
}
function $msg_escapeGo($0, $1) {
  for (;; ) {
    {
      const _s_0 = $0;
      const _acc_0 = $1;
      if (_s_0 === "") {
        return $String_reverse(_acc_0);
      } else {
        const _h_0 = _s_0.slice(0, char_len(_s_0));
        const _t_0 = _s_0.slice(char_len(_s_0));
        const _x_0 = $$String_reverse($$msg_escapeChar(_h_0));
        $0 = _t_0;
        $1 = _x_0 + _acc_0;
        continue;
      }
    }
  }
}
function $msg_escape(_s_0) {
  return $msg_escapeGo(_s_0, "");
}
function $msg_escapeParts(_parts_0) {
  if (_parts_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _parts_0["head"];
    const _t_0 = _parts_0["tail"];
    return { $: "Con", head: $$msg_escape(_h_0), tail: $$msg_escapeParts(_t_0) };
  }
}
function $msg_pack(_parts_0) {
  const _x_0 = $$msg_mark();
  const _x_1 = $$String_join($$msg_escapeParts(_parts_0), $$msg_sep());
  return _x_0 + _x_1;
}
function $msg_msg(_key_0) {
  return $msg_pack({ $: "Con", head: _key_0, tail: { $: "Nil" } });
}
function $msg_msg1(_key_0, _n1_0, _v1_0) {
  return $msg_pack({ $: "Con", head: _key_0, tail: { $: "Con", head: _n1_0, tail: { $: "Con", head: _v1_0, tail: { $: "Nil" } } } });
}
function $msg_msg2(_key_0, _n1_0, _v1_0, _n2_0, _v2_0) {
  return $msg_pack({ $: "Con", head: _key_0, tail: { $: "Con", head: _n1_0, tail: { $: "Con", head: _v1_0, tail: { $: "Con", head: _n2_0, tail: { $: "Con", head: _v2_0, tail: { $: "Nil" } } } } } });
}
function $msg_msg3(_key_0, _n1_0, _v1_0, _n2_0, _v2_0, _n3_0, _v3_0) {
  return $msg_pack({ $: "Con", head: _key_0, tail: { $: "Con", head: _n1_0, tail: { $: "Con", head: _v1_0, tail: { $: "Con", head: _n2_0, tail: { $: "Con", head: _v2_0, tail: { $: "Con", head: _n3_0, tail: { $: "Con", head: _v3_0, tail: { $: "Nil" } } } } } } } });
}
function $msg_msg4(_key_0, _n1_0, _v1_0, _n2_0, _v2_0, _n3_0, _v3_0, _n4_0, _v4_0) {
  return $msg_pack({ $: "Con", head: _key_0, tail: { $: "Con", head: _n1_0, tail: { $: "Con", head: _v1_0, tail: { $: "Con", head: _n2_0, tail: { $: "Con", head: _v2_0, tail: { $: "Con", head: _n3_0, tail: { $: "Con", head: _v3_0, tail: { $: "Con", head: _n4_0, tail: { $: "Con", head: _v4_0, tail: { $: "Nil" } } } } } } } } } });
}
function $msg_isMsg(_s_0) {
  return $String_starts_with(_s_0, $$msg_mark());
}
function $view_attr(_name_0, _value_0) {
  return { $: "ViewAttr", name: _name_0, value: _value_0 };
}
function $view_classOn(_name_0, _on_0) {
  return { $: "ViewClass", name: _name_0, on: _on_0 };
}
function $view_viewEl(_tag_0, _attrs_0, _kids_0) {
  return { $: "ViewEl", tag: _tag_0, attrs: _attrs_0, kids: _kids_0 };
}
function $view_viewText(_s_0) {
  return { $: "ViewText", text: _s_0 };
}
function $view_viewKey(_tag_0, _key_0, _attrs_0, _kids_0) {
  return $view_viewEl(_tag_0, { $: "Con", head: { $: "ViewAttr", name: "key", value: _key_0 }, tail: _attrs_0 }, _kids_0);
}
function $view_tagOf(_n_0) {
  if (_n_0.$ === "ViewEl") {
    const _tag_0 = _n_0["tag"];
    return _tag_0;
  } else {
    return "";
  }
}
function $view_attrsOf(_n_0) {
  if (_n_0.$ === "ViewEl") {
    const _attrs_0 = _n_0["attrs"];
    return _attrs_0;
  } else {
    return { $: "Nil" };
  }
}
function $view_kidsOf(_n_0) {
  if (_n_0.$ === "ViewEl") {
    const _kids_0 = _n_0["kids"];
    return _kids_0;
  } else {
    return { $: "Nil" };
  }
}
function $view_textOf(_n_0) {
  if (_n_0.$ === "ViewEl") {
    return "";
  } else {
    const _text_0 = _n_0["text"];
    return _text_0;
  }
}
function $view_isText(_n_0) {
  if (_n_0.$ === "ViewEl") {
    return false;
  } else {
    return true;
  }
}
function $view_attrGet_choose(_av_0, _rest_0, _same_0) {
  if (_same_0) {
    return { $: "Some", value: _av_0 };
  } else {
    return _rest_0;
  }
}
function $view_attrGet_go(_attrs_0, _name_0) {
  if (_attrs_0.$ === "Nil") {
    return { $: "None" };
  } else {
    const _t_0 = _attrs_0["head"];
    const _an_0 = _t_0["name"];
    const _av_0 = _t_0["value"];
    const _t_1 = _attrs_0["tail"];
    return $view_attrGet_choose(_av_0, $$view_attrGet_go(_t_1, _name_0), $$String_eq(_an_0, _name_0));
  }
}
function $view_attrGet(_attrs_0, _name_0) {
  return $view_attrGet_go(_attrs_0, _name_0);
}
function $view_attrWhen(_cond_0, _a_0) {
  if (_cond_0) {
    return { $: "Con", head: _a_0, tail: { $: "Nil" } };
  } else {
    return { $: "Nil" };
  }
}
function $view_attrConcat(_xs_0, _ys_0) {
  return $List_append(_xs_0, _ys_0);
}
function $view_attrJoin(_xss_0) {
  return $List_concat(_xss_0);
}
function $view_attrId(_value_0) {
  return { $: "ViewAttr", name: "id", value: _value_0 };
}
function $view_attrClass(_value_0) {
  return { $: "ViewAttr", name: "class", value: _value_0 };
}
function $view_attrType(_value_0) {
  return { $: "ViewAttr", name: "type", value: _value_0 };
}
function $view_attrTitle(_value_0) {
  return { $: "ViewAttr", name: "title", value: _value_0 };
}
function $view_attrKey(_value_0) {
  return { $: "ViewAttr", name: "key", value: _value_0 };
}
function $view_attrOn(_event_0, _handler_0) {
  return { $: "ViewAttr", name: "on:" + _event_0, value: _handler_0 };
}
function $view_attrData(_name_0, _value_0) {
  return { $: "ViewAttr", name: "data-" + _name_0, value: _value_0 };
}
function $view_attrAria(_name_0, _value_0) {
  return { $: "ViewAttr", name: "aria-" + _name_0, value: _value_0 };
}
function $view_boolStr(_on_0) {
  if (_on_0) {
    return "true";
  } else {
    return "false";
  }
}
function $view_attrBool(_name_0, _on_0) {
  return { $: "ViewAttr", name: _name_0, value: $$view_boolStr(_on_0) };
}
function $view_classAppend_empty(_acc_0, _name_0, _empty_0) {
  if (_empty_0) {
    return _name_0;
  } else {
    const _x_0 = " " + _name_0;
    return _acc_0 + _x_0;
  }
}
function $view_classAppend(_acc_0, _name_0) {
  return $view_classAppend_empty(_acc_0, _name_0, $$String_is_empty(_acc_0));
}
function $view_classNext_emptyName(_name_0, _acc_0, _emptyName_0) {
  if (_emptyName_0) {
    return _acc_0;
  } else {
    return $view_classAppend(_acc_0, _name_0);
  }
}
function $view_classNext_on(_name_0, _on_0, _acc_0) {
  if (!_on_0) {
    return _acc_0;
  } else {
    return $view_classNext_emptyName(_name_0, _acc_0, $$String_is_empty(_name_0));
  }
}
function $view_classValue_go($0, $1) {
  for (;; ) {
    {
      const _xs_0 = $0;
      const _acc_0 = $1;
      if (_xs_0.$ === "Nil") {
        return _acc_0;
      } else {
        const _t_0 = _xs_0["head"];
        const _name_0 = _t_0["name"];
        const _on_0 = _t_0["on"];
        const _t_1 = _xs_0["tail"];
        $0 = _t_1;
        $1 = $$view_classNext_on(_name_0, _on_0, _acc_0);
        continue;
      }
    }
  }
}
function $view_classValue(_xs_0) {
  return $view_classValue_go(_xs_0, "");
}
function $view_classes(_xs_0) {
  return { $: "ViewAttr", name: "class", value: $$view_classValue(_xs_0) };
}
function $view_viewWhen(_cond_0, _node_0) {
  if (_cond_0) {
    return { $: "Con", head: _node_0, tail: { $: "Nil" } };
  } else {
    return { $: "Nil" };
  }
}
function $view_viewWhenAll(_cond_0, _nodes_0) {
  if (_cond_0) {
    return _nodes_0;
  } else {
    return { $: "Nil" };
  }
}
function $view_viewConcat(_xs_0, _ys_0) {
  return $List_append(_xs_0, _ys_0);
}
function $view_viewJoin(_xss_0) {
  return $List_concat(_xss_0);
}
function $view_viewMapText(_xs_0) {
  return $view_viewMap_0(_xs_0);
}
function $view_asTextI(_i_0, _s_0) {
  return $view_viewText(_s_0);
}
function $view_viewMapTextI_go(_xs_0, _i_0) {
  return $view_viewMapI_go_0(_xs_0, _i_0);
}
function $view_viewMapTextI(_xs_0) {
  return $view_viewMapTextI_go(_xs_0, 0);
}
function $pdfnav_maxName() {
  return 60;
}
function $pdfnav_maxPath() {
  return 1024;
}
function $pdfnav_maxBookmarks() {
  return 200;
}
function $pdfnav_maxOutline() {
  return 40;
}
function $pdfnav_maxDepth() {
  return 3;
}
function $pdfnav_cutName_if(_text_0, _limit_0, _over_0) {
  if (!_over_0) {
    return _text_0;
  } else {
    return $String_take(_text_0, _limit_0);
  }
}
function $pdfnav_cutName(_text_0, _limit_0) {
  return $pdfnav_cutName_if(_text_0, _limit_0, $$Nat_is_gt([...str_out(_text_0)].length, _limit_0));
}
function $pdfnav_fitName(_text_0) {
  return $pdfnav_cutName($$String_trim(_text_0), $$pdfnav_maxName());
}
function $pdfnav_keepName_blank(_blank_0) {
  if (_blank_0) {
    return false;
  } else {
    return true;
  }
}
function $pdfnav_keepName(_name_0) {
  return $pdfnav_keepName_blank($$String_is_empty($$String_trim(_name_0)));
}
function $pdfnav_pageLabel(_page_0) {
  const _x_0 = $$Nat_show(_page_0);
  return "p. " + _x_0;
}
function $pdfnav_bookmarkLabel(_name_0) {
  return _name_0;
}
function $pdfnav_bookmarkTitle(_name_0, _page_0) {
  return $msg_msg2("pdf.ref.title", "name", _name_0, "page", $$Nat_show(_page_0));
}
function $pdfnav_bookmarkAria(_name_0, _page_0) {
  return $msg_msg2("pdf.nav.bookmarkAria", "name", _name_0, "page", $$Nat_show(_page_0));
}
function $pdfnav_removeLabel() {
  return $msg_msg("common.remove");
}
function $pdfnav_removeTitle(_name_0) {
  return $msg_msg1("pdf.nav.removeTitle", "name", _name_0);
}
function $pdfnav_removeAria(_name_0) {
  return $msg_msg1("pdf.nav.removeTitle", "name", _name_0);
}
function $pdfnav_saveLabel() {
  return $msg_msg("pdf.nav.save");
}
function $pdfnav_saveTitle() {
  return $msg_msg("pdf.nav.saveTitle");
}
function $pdfnav_favoritesTitle() {
  return $msg_msg("pdf.nav.favorites");
}
function $pdfnav_favoritesEmpty() {
  return $msg_msg("pdf.nav.favoritesEmpty");
}
function $pdfnav_outlineTitle() {
  return $msg_msg("pdf.nav.outline");
}
function $pdfnav_outlineEmpty() {
  return $msg_msg("pdf.nav.outlineEmpty");
}
function $pdfnav_navButtonLabel() {
  return $msg_msg("pdf.nav.button");
}
function $pdfnav_navButtonTitle() {
  return $msg_msg("pdf.nav.button");
}
function $pdfnav_navAria(_label_0) {
  return $msg_msg1("pdf.nav.ariaOf", "label", _label_0);
}
function $pdfnav_navBackLabel() {
  return $msg_msg("pdf.nav.back");
}
function $pdfnav_navBackTitle() {
  return $msg_msg("pdf.nav.backTitle");
}
function $pdfnav_navBackAria(_label_0) {
  return $msg_msg1("pdf.nav.backAria", "label", _label_0);
}
function $pdfnav_bookmarkDialogTitle() {
  return $msg_msg("pdf.nav.dialogTitle");
}
function $pdfnav_bookmarkNameLabel() {
  return $msg_msg("pdf.nav.nameLabel");
}
function $pdfnav_bookmarkDialogHint(_name_0, _page_0) {
  const _x_0 = $$pdfnav_pageLabel(_page_0);
  const _x_1 = ", " + _x_0;
  return _name_0 + _x_1;
}
function $pdfnav_bookmarkSaveLabel() {
  return $msg_msg("common.save");
}
function $pdfnav_bookmarkCancelLabel() {
  return $msg_msg("common.cancel");
}
function $pdfnav_pageFloor_if(_page_0, _low_0) {
  if (_low_0) {
    return 1;
  } else {
    return _page_0;
  }
}
function $pdfnav_pageFloor(_page_0) {
  return $pdfnav_pageFloor_if(_page_0, _page_0 < 1);
}
function $pdfnav_fitPath(_text_0) {
  return $pdfnav_cutName($$String_trim(_text_0), $$pdfnav_maxPath());
}
function $pdfnav_newBookmark(_name_0, _path_0, _page_0) {
  return { $: "Bookmark", name: $$pdfnav_fitName(_name_0), path: $$pdfnav_fitPath(_path_0), page: $$pdfnav_pageFloor(_page_0) };
}
function $pdfnav_keepBookmark_path(_noPath_0) {
  if (_noPath_0) {
    return false;
  } else {
    return true;
  }
}
function $pdfnav_keepBookmark(_bm_0) {
  const _name_0 = _bm_0["name"];
  const _path_0 = _bm_0["path"];
  return $Bool_and($$pdfnav_keepName_blank($$String_is_empty($$String_trim(_name_0))), $$pdfnav_keepBookmark_path($$String_is_empty($$String_trim(_path_0))));
}
function $pdfnav_sameBookmark(_a_0, _b_0) {
  const _name_0 = _a_0["name"];
  const _path_0 = _a_0["path"];
  const _name2_0 = _b_0["name"];
  const _path2_0 = _b_0["path"];
  return $Bool_and($$String_eq(_name_0, _name2_0), $$String_eq(_path_0, _path2_0));
}
function $pdfnav_dropSame_head(_h_0, _rest_0, _same_0) {
  if (_same_0) {
    return _rest_0;
  } else {
    return { $: "Con", head: _h_0, tail: _rest_0 };
  }
}
function $pdfnav_dropSame_go(_bs_0, _bm_0) {
  if (_bs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _bs_0["head"];
    const _t_0 = _bs_0["tail"];
    return $pdfnav_dropSame_head(_h_0, $$pdfnav_dropSame_go(_t_0, _bm_0), $$pdfnav_sameBookmark(_h_0, _bm_0));
  }
}
function $pdfnav_takeList_go(_xs_0, _n_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    if (_n_0 == 0) {
      return { $: "Nil" };
    } else {
      const _p_0 = _n_0 - 1;
      return { $: "Con", head: _h_0, tail: $$pdfnav_takeList_go(_t_0, _p_0) };
    }
  }
}
function $pdfnav_addBookmark(_bs_0, _bm_0) {
  return $pdfnav_takeList_go({ $: "Con", head: _bm_0, tail: $$pdfnav_dropSame_go(_bs_0, _bm_0) }, $$pdfnav_maxBookmarks());
}
function $pdfnav_removeBookmark(_bs_0, _bm_0) {
  return $pdfnav_dropSame_go(_bs_0, _bm_0);
}
function $pdfnav_emptyBooks(_bs_0) {
  return $Nat_is_eq($$List_length(_bs_0), 0);
}
function $pdfnav_emptyOutline(_os_0) {
  return $Nat_is_eq($$List_length(_os_0), 0);
}
function $pdfnav_bookmarkRow(_id_0, _bm_0, _currentPath_0) {
  const _name_0 = _bm_0["name"];
  const _path_0 = _bm_0["path"];
  const _page_0 = _bm_0["page"];
  return $view_viewEl("div", { $: "Con", head: $$view_attrClass("nav-row"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewEl("button", { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_classes({ $: "Con", head: $$view_classOn("nav-bookmark", true), tail: { $: "Con", head: $$view_classOn("current", $$String_eq(_path_0, _currentPath_0)), tail: { $: "Nil" } } }), tail: { $: "Con", head: $$view_attrData("id", $$Nat_show(_id_0)), tail: { $: "Con", head: $$view_attrData("page", $$Nat_show(_page_0)), tail: { $: "Con", head: $$view_attrData("path", _path_0), tail: { $: "Con", head: $$view_attrTitle($$pdfnav_bookmarkTitle(_name_0, _page_0)), tail: { $: "Con", head: $$view_attrAria("label", $$pdfnav_bookmarkAria(_name_0, _page_0)), tail: { $: "Con", head: $$view_attrOn("click", "OpenBookmark"), tail: { $: "Nil" } } } } } } } } }, { $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("nav-name"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText($$pdfnav_bookmarkLabel(_name_0)), tail: { $: "Nil" } }), tail: { $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("nav-page"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText($$pdfnav_pageLabel(_page_0)), tail: { $: "Nil" } }), tail: { $: "Nil" } } }), tail: { $: "Con", head: $$view_viewEl("button", { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_classes({ $: "Con", head: $$view_classOn("icon-btn", true), tail: { $: "Con", head: $$view_classOn("nav-bookmark-remove", true), tail: { $: "Nil" } } }), tail: { $: "Con", head: $$view_attrData("icon", "minus"), tail: { $: "Con", head: $$view_attrData("id", $$Nat_show(_id_0)), tail: { $: "Con", head: $$view_attrTitle($$pdfnav_removeTitle(_name_0)), tail: { $: "Con", head: $$view_attrAria("label", $$pdfnav_removeAria(_name_0)), tail: { $: "Con", head: $$view_attrOn("click", "RemoveBookmark"), tail: { $: "Nil" } } } } } } } }, { $: "Nil" }), tail: { $: "Nil" } } });
}
function $pdfnav_bookmarkRows_go(_bs_0, _currentPath_0, _i_0) {
  if (_bs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _bs_0["head"];
    const _t_0 = _bs_0["tail"];
    return { $: "Con", head: $$pdfnav_bookmarkRow(_i_0, _h_0, _currentPath_0), tail: $$pdfnav_bookmarkRows_go(_t_0, _currentPath_0, nat_chk(_i_0 + 1)) };
  }
}
function $pdfnav_bookmarkRows(_bs_0, _currentPath_0) {
  return $pdfnav_bookmarkRows_go(_bs_0, _currentPath_0, 0);
}
function $pdfnav_clampDepth_if(_depth_0, _over_0) {
  if (_over_0) {
    return $pdfnav_maxDepth();
  } else {
    return _depth_0;
  }
}
function $pdfnav_clampDepth(_depth_0) {
  return $pdfnav_clampDepth_if(_depth_0, $$Nat_is_gt(_depth_0, $$pdfnav_maxDepth()));
}
function $pdfnav_outlineDepth(_depth_0) {
  return $Nat_show($$pdfnav_clampDepth(_depth_0));
}
function $pdfnav_outlineLabel(_title_0, _page_0) {
  return $msg_msg2("pdf.nav.goTo", "page", $$Nat_show(_page_0), "title", _title_0);
}
function $pdfnav_outlineRow(_o_0) {
  const _title_0 = _o_0["title"];
  const _page_0 = _o_0["page"];
  const _depth_0 = _o_0["depth"];
  return $view_viewEl("button", { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_attrClass("nav-outline"), tail: { $: "Con", head: $$view_attrData("depth", $$pdfnav_outlineDepth(_depth_0)), tail: { $: "Con", head: $$view_attrData("page", $$Nat_show(_page_0)), tail: { $: "Con", head: $$view_attrTitle($$pdfnav_outlineLabel(_title_0, _page_0)), tail: { $: "Con", head: $$view_attrAria("label", $$pdfnav_outlineLabel(_title_0, _page_0)), tail: { $: "Con", head: $$view_attrOn("click", "OpenOutline"), tail: { $: "Nil" } } } } } } } }, { $: "Con", head: $$view_viewText(_title_0), tail: { $: "Nil" } });
}
function $pdfnav_outlineRows(_os_0) {
  return $view_viewMap_1(_os_0);
}
function $pdfnav_navEmpty(_text_0) {
  return $view_viewEl("p", { $: "Con", head: $$view_attrClass("nav-empty"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText(_text_0), tail: { $: "Nil" } });
}
function $pdfnav_navSaveButton() {
  return $view_viewEl("button", { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_attrClass("nav-save"), tail: { $: "Con", head: $$view_attrTitle($$pdfnav_saveTitle()), tail: { $: "Con", head: $$view_attrAria("label", $$pdfnav_saveTitle()), tail: { $: "Con", head: $$view_attrOn("click", "SaveBookmark"), tail: { $: "Nil" } } } } } }, { $: "Con", head: $$view_viewText($$pdfnav_saveLabel()), tail: { $: "Nil" } });
}
function $pdfnav_navSection(_title_0, _empty_0, _emptyText_0, _rows_0) {
  return $view_viewEl("div", { $: "Con", head: $$view_attrClass("nav-section"), tail: { $: "Nil" } }, $$view_viewJoin({ $: "Con", head: { $: "Con", head: $$view_viewEl("h4", { $: "Nil" }, { $: "Con", head: $$view_viewText(_title_0), tail: { $: "Nil" } }), tail: { $: "Nil" } }, tail: { $: "Con", head: $$view_viewWhen(_empty_0, $$pdfnav_navEmpty(_emptyText_0)), tail: { $: "Con", head: _rows_0, tail: { $: "Nil" } } } }));
}
function $pdfnav_navPopover(_open_0, _bs_0, _os_0, _currentPath_0) {
  return $view_viewEl("div", $$view_attrJoin({ $: "Con", head: { $: "Con", head: $$view_classes({ $: "Con", head: $$view_classOn("pdf-nav-pop", true), tail: { $: "Nil" } }), tail: { $: "Nil" } }, tail: { $: "Con", head: $$view_attrWhen($$Bool_not(_open_0), $$view_attr("hidden", "")), tail: { $: "Con", head: { $: "Con", head: $$view_attrAria("label", $$pdfnav_navButtonTitle()), tail: { $: "Nil" } }, tail: { $: "Nil" } } } }), { $: "Con", head: $$pdfnav_navSaveButton(), tail: { $: "Con", head: $$pdfnav_navSection($$pdfnav_favoritesTitle(), $$pdfnav_emptyBooks(_bs_0), $$pdfnav_favoritesEmpty(), $$pdfnav_bookmarkRows(_bs_0, _currentPath_0)), tail: { $: "Con", head: $$pdfnav_navSection($$pdfnav_outlineTitle(), $$pdfnav_emptyOutline(_os_0), $$pdfnav_outlineEmpty(), $$pdfnav_outlineRows(_os_0)), tail: { $: "Nil" } } } });
}
function $updatenotice_isVer(_v_0) {
  if (_v_0.$ === "NoVer") {
    return false;
  } else {
    return true;
  }
}
function $updatenotice_tripleNewer(_am_0, _an_0, _ap_0, _bm_0, _bn_0, _bp_0) {
  const _x_0 = _an_0 > _bn_0;
  const _x_1 = $$Bool_and(_an_0 === _bn_0, _ap_0 > _bp_0);
  const _x_2 = _am_0 > _bm_0;
  const _x_3 = $$Bool_and(_am_0 === _bm_0, _x_0 || _x_1);
  return _x_2 || _x_3;
}
function $updatenotice_verNewer(_a_0, _b_0) {
  if (_a_0.$ === "NoVer") {
    return false;
  } else {
    const _am_0 = _a_0["major"];
    const _an_0 = _a_0["minor"];
    const _ap_0 = _a_0["patch"];
    if (_b_0.$ === "NoVer") {
      return false;
    } else {
      const _bm_0 = _b_0["major"];
      const _bn_0 = _b_0["minor"];
      const _bp_0 = _b_0["patch"];
      return $updatenotice_tripleNewer(_am_0, _an_0, _ap_0, _bm_0, _bn_0, _bp_0);
    }
  }
}
function $updatenotice_verPick(_c_0, _a_0, _b_0) {
  if (_c_0) {
    return _a_0;
  } else {
    return _b_0;
  }
}
function $updatenotice_verMax(_a_0, _b_0) {
  const _x_0 = $$Bool_not($$updatenotice_isVer(_a_0));
  const _x_1 = $$updatenotice_verNewer(_b_0, _a_0);
  return $updatenotice_verPick(_x_0 || _x_1, _b_0, _a_0);
}
function $updatenotice_emptyMemory() {
  return { $: "Memory", seen: { $: "NoVer" }, ignored: { $: "NoVer" }, remindDay: 0 };
}
function $updatenotice_ignoredCovers(_latest_0, _ignored_0) {
  return $Bool_and($$updatenotice_isVer(_ignored_0), $$Bool_not($$updatenotice_verNewer(_latest_0, _ignored_0)));
}
function $updatenotice_newerThanSeen(_latest_0, _seen_0) {
  const _x_0 = $$Bool_not($$updatenotice_isVer(_seen_0));
  const _x_1 = $$updatenotice_verNewer(_latest_0, _seen_0);
  return _x_0 || _x_1;
}
function $updatenotice_targetVersion(_available_0, _latest_0, _installed_0) {
  return $updatenotice_verPick(_available_0, _latest_0, _installed_0);
}
function $updatenotice_noticeFrom(_available_0, _unreachable_0, _quiet_0, _newer_0, _ahead_0) {
  return { $: "Notice", available: _available_0, unreachable: _unreachable_0, showLine: $$Bool_and(_available_0, $$Bool_not(_quiet_0)), showDot: $$Bool_and($$Bool_and(_available_0, $$Bool_not(_quiet_0)), _newer_0), ahead: _ahead_0 };
}
function $updatenotice_noticeOf(_installed_0, _latest_0, _tested_0, _m_0, _today_0) {
  const _seen_0 = _m_0["seen"];
  const _ignored_0 = _m_0["ignored"];
  const _remindDay_0 = _m_0["remindDay"];
  const _x_0 = $$updatenotice_ignoredCovers(_latest_0, _ignored_0);
  const _x_1 = _today_0 < _remindDay_0;
  return $updatenotice_noticeFrom($$updatenotice_verNewer(_latest_0, _installed_0), $$Bool_not($$updatenotice_isVer(_latest_0)), _x_0 || _x_1, $$updatenotice_newerThanSeen(_latest_0, _seen_0), $$updatenotice_verNewer($$updatenotice_targetVersion($$updatenotice_verNewer(_latest_0, _installed_0), _latest_0, _installed_0), _tested_0));
}
function $updatenotice_seenAfterOpen(_seen_0, _latest_0, _available_0) {
  return $updatenotice_verPick(_available_0, $$updatenotice_verMax(_seen_0, _latest_0), _seen_0);
}
function $updatenotice_afterOpen(_m_0, _installed_0, _latest_0) {
  const _seen_0 = _m_0["seen"];
  const _ignored_0 = _m_0["ignored"];
  const _remindDay_0 = _m_0["remindDay"];
  return { $: "Memory", seen: $$updatenotice_seenAfterOpen(_seen_0, _latest_0, $$updatenotice_verNewer(_latest_0, _installed_0)), ignored: _ignored_0, remindDay: _remindDay_0 };
}
function $updatenotice_afterPostpone(_m_0, _today_0) {
  const _ignored_0 = _m_0["ignored"];
  return { $: "Memory", seen: { $: "NoVer" }, ignored: _ignored_0, remindDay: _today_0 + 1 >>> 0 };
}
function $updatenotice_afterIgnore(_m_0, _latest_0) {
  const _seen_0 = _m_0["seen"];
  const _ignored_0 = _m_0["ignored"];
  const _remindDay_0 = _m_0["remindDay"];
  return { $: "Memory", seen: _seen_0, ignored: $$updatenotice_verMax(_ignored_0, _latest_0), remindDay: _remindDay_0 };
}
function $updatenotice_noticeText(_name_0, _version_0) {
  return $msg_msg2("update.noticeAvailable", "name", _name_0, "version", _version_0);
}
function $updatenotice_aheadText() {
  return $msg_msg("update.ahead");
}
function $updatenotice_offlineText() {
  return $msg_msg("update.offline");
}
function $updatenotice_remindLabel() {
  return $msg_msg("update.remind");
}
function $updatenotice_ignoreLabel() {
  return $msg_msg("update.ignore");
}
function $updatenotice_updateLabel() {
  return $msg_msg("update.update");
}
function $updatenotice_copyLabel() {
  return $msg_msg("common.copy");
}
function $updatenotice_cancelLabel() {
  return $msg_msg("common.cancel");
}
function $updatenotice_closeLabel() {
  return $msg_msg("common.close");
}
function $updatenotice_waitHint() {
  return $msg_msg("update.waitHint");
}
function $updatenotice_waitShort() {
  return $msg_msg("update.waitShort");
}
function $updatenotice_settingsTitle(_dot_0) {
  if (_dot_0) {
    return $msg_msg("chrome.settings.withUpdate");
  } else {
    return $msg_msg("chrome.settings");
  }
}
function $updatenotice_aheadWarning(_version_0, _tested_0) {
  return $msg_msg2("update.aheadWarning", "version", _version_0, "tested", _tested_0);
}
function $updatenotice_runningText() {
  return $msg_msg("update.running");
}
function $updatenotice_willRunText() {
  return $msg_msg("update.willRun");
}
function $updatenotice_relinkedText() {
  return $msg_msg("update.relinked");
}
function $updatenotice_doneSentence_same(_name_0, _before_0) {
  return $msg_msg2("update.sameVersion", "name", _name_0, "version", _before_0);
}
function $updatenotice_doneSentence_changed(_name_0, _after_0, _relinked_0) {
  if (_relinked_0) {
    return $msg_msg2("update.updatedRelinked", "name", _name_0, "version", _after_0);
  } else {
    return $msg_msg2("update.updated", "name", _name_0, "version", _after_0);
  }
}
function $updatenotice_doneSentence_improved(_name_0, _before_0, _after_0, _relinked_0, _improved_0) {
  if (_improved_0) {
    return $updatenotice_doneSentence_changed(_name_0, _after_0, _relinked_0);
  } else {
    return $updatenotice_doneSentence_same(_name_0, _before_0);
  }
}
function $updatenotice_doneSentence_known(_name_0, _before_0, _after_0, _relinked_0, _known_0, _improved_0) {
  if (!_known_0) {
    return $msg_msg1("update.unreadable", "name", _name_0);
  } else {
    return $updatenotice_doneSentence_improved(_name_0, _before_0, _after_0, _relinked_0, _improved_0);
  }
}
function $updatenotice_doneSentence_ok(_name_0, _beforeV_0, _afterV_0, _before_0, _after_0, _relinked_0) {
  return $updatenotice_doneSentence_known(_name_0, _before_0, _after_0, _relinked_0, $$updatenotice_isVer(_afterV_0), $$updatenotice_verNewer(_afterV_0, _beforeV_0));
}
function $updatenotice_doneSentence(_name_0, _ok_0, _beforeV_0, _afterV_0, _before_0, _after_0, _relinked_0) {
  if (_ok_0) {
    return $updatenotice_doneSentence_ok(_name_0, _beforeV_0, _afterV_0, _before_0, _after_0, _relinked_0);
  } else {
    return $msg_msg1("update.failedRun", "name", _name_0);
  }
}
function $updatenotice_noticeIcon() {
  return $view_viewEl("span", { $: "Con", head: $$view_attrClass("update-icon"), tail: { $: "Con", head: $$view_attrData("state", "new"), tail: { $: "Con", head: $$view_attrAria("hidden", "true"), tail: { $: "Nil" } } } }, { $: "Con", head: $$view_viewText("↑"), tail: { $: "Nil" } });
}
function $updatenotice_noticeButton(_id_0, _handler_0, _label_0) {
  return $view_viewEl("button", { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_attrClass("notice-btn"), tail: { $: "Con", head: $$view_attrData("id", _id_0), tail: { $: "Con", head: $$view_attrOn("click", _handler_0), tail: { $: "Nil" } } } } }, { $: "Con", head: $$view_viewText(_label_0), tail: { $: "Nil" } });
}
function $updatenotice_noticeLineText(_name_0, _version_0, _ahead_0) {
  return $view_viewEl("p", { $: "Con", head: $$view_attrClass("update-text"), tail: { $: "Nil" } }, $$view_viewJoin({ $: "Con", head: { $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("update-main"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText($$updatenotice_noticeText(_name_0, _version_0)), tail: { $: "Nil" } }), tail: { $: "Nil" } }, tail: { $: "Con", head: $$view_viewWhen(_ahead_0, $$view_viewEl("span", { $: "Con", head: $$view_attrClass("update-muted"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText(" · "), tail: { $: "Con", head: $$view_viewText($$updatenotice_aheadText()), tail: { $: "Nil" } } })), tail: { $: "Nil" } } }));
}
function $updatenotice_noticeLineBody(_id_0, _name_0, _version_0, _ahead_0, _leading_0) {
  return $view_viewEl("div", { $: "Con", head: $$view_attrClass("about-notice"), tail: { $: "Con", head: $$view_attrData("id", _id_0), tail: { $: "Nil" } } }, $$view_viewJoin({ $: "Con", head: { $: "Con", head: $$updatenotice_noticeIcon(), tail: { $: "Con", head: $$updatenotice_noticeLineText(_name_0, _version_0, _ahead_0), tail: { $: "Nil" } } }, tail: { $: "Con", head: _leading_0, tail: { $: "Con", head: { $: "Con", head: $$updatenotice_noticeButton(_id_0, "PostponeNotice", $$updatenotice_remindLabel()), tail: { $: "Con", head: $$updatenotice_noticeButton(_id_0, "IgnoreNotice", $$updatenotice_ignoreLabel()), tail: { $: "Nil" } } }, tail: { $: "Nil" } } } }));
}
function $updatenotice_noticeLineNode(_l_0) {
  const _id_0 = _l_0["id"];
  const _name_0 = _l_0["name"];
  const _version_0 = _l_0["version"];
  const _ahead_0 = _l_0["ahead"];
  return $updatenotice_noticeLineBody(_id_0, _name_0, _version_0, _ahead_0, { $: "Nil" });
}
function $updatenotice_noticeLines(_ls_0) {
  if (_ls_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _ls_0["head"];
    const _t_0 = _ls_0["tail"];
    return { $: "Con", head: $$updatenotice_noticeLineNode(_h_0), tail: $$updatenotice_noticeLines(_t_0) };
  }
}
function $updatenotice_showsNotice(_s_0) {
  if (_s_0.$ === "About") {
    return true;
  } else {
    return true;
  }
}
function $updatenotice_seesLine(_s_0, _lineVisible_0) {
  return $Bool_and($$updatenotice_showsNotice(_s_0), _lineVisible_0);
}
function $updatenotice_seeAboutLabel() {
  return $msg_msg("update.seeAbout");
}
function $updatenotice_seeAboutButton(_id_0) {
  return $view_viewEl("button", { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_attrClass("notice-btn"), tail: { $: "Con", head: $$view_attrData("id", _id_0), tail: { $: "Con", head: $$view_attrOn("click", "OpenAboutFromNotice"), tail: { $: "Nil" } } } } }, { $: "Con", head: $$view_viewText($$updatenotice_seeAboutLabel()), tail: { $: "Nil" } });
}
function $updatenotice_noticeLineFor(_s_0, _l_0) {
  if (_s_0.$ === "About") {
    return $updatenotice_noticeLineNode(_l_0);
  } else {
    const _id_0 = _l_0["id"];
    const _name_0 = _l_0["name"];
    const _version_0 = _l_0["version"];
    const _ahead_0 = _l_0["ahead"];
    return $updatenotice_noticeLineBody(_id_0, _name_0, _version_0, _ahead_0, { $: "Con", head: $$updatenotice_seeAboutButton(_id_0), tail: { $: "Nil" } });
  }
}
function $updatenotice_noticeLinesFor(_s_0, _ls_0) {
  if (_ls_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _ls_0["head"];
    const _t_0 = _ls_0["tail"];
    return { $: "Con", head: $$updatenotice_noticeLineFor(_s_0, _h_0), tail: $$updatenotice_noticeLinesFor(_s_0, _t_0) };
  }
}
function $updatenotice_hasAction(_a_0) {
  if (_a_0.$ === "ToolNone") {
    return false;
  } else if (_a_0.$ === "ToolAsk") {
    return true;
  } else if (_a_0.$ === "ToolWait") {
    return true;
  } else {
    return true;
  }
}
function $updatenotice_askButton(_command_0) {
  return $view_viewEl("button", { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_attrClass("component-update tool-ask"), tail: { $: "Con", head: $$view_attrData("command", _command_0), tail: { $: "Con", head: $$view_attrOn("click", "AskUpdate"), tail: { $: "Nil" } } } } }, { $: "Con", head: $$view_viewText($$updatenotice_updateLabel()), tail: { $: "Nil" } });
}
function $updatenotice_waitNodes() {
  return { $: "Con", head: $$view_viewEl("button", { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_attrClass("component-update tool-ask"), tail: { $: "Con", head: $$view_attr("disabled", ""), tail: { $: "Con", head: $$view_attr("title", $$updatenotice_waitHint()), tail: { $: "Con", head: $$view_attrAria("describedby", "tool-wait-hint"), tail: { $: "Nil" } } } } } }, { $: "Con", head: $$view_viewText($$updatenotice_updateLabel()), tail: { $: "Nil" } }), tail: { $: "Con", head: $$view_viewEl("small", { $: "Con", head: $$view_attrClass("component-wait"), tail: { $: "Con", head: $$view_attrId("tool-wait-hint"), tail: { $: "Nil" } } }, { $: "Con", head: $$view_viewText($$updatenotice_waitShort()), tail: { $: "Nil" } }), tail: { $: "Nil" } } };
}
function $updatenotice_copyButton(_command_0) {
  return $view_viewEl("button", { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_attrClass("component-update tool-copy"), tail: { $: "Con", head: $$view_attrData("command", _command_0), tail: { $: "Con", head: $$view_attrAria("label", $$msg_msg1("update.copyAria", "command", _command_0)), tail: { $: "Con", head: $$view_attrOn("click", "CopyCommand"), tail: { $: "Nil" } } } } } }, { $: "Con", head: $$view_viewText($$updatenotice_copyLabel()), tail: { $: "Nil" } });
}
function $updatenotice_actionNodes(_a_0) {
  if (_a_0.$ === "ToolNone") {
    return { $: "Nil" };
  } else if (_a_0.$ === "ToolAsk") {
    const _command_0 = _a_0["command"];
    return { $: "Con", head: $$updatenotice_askButton(_command_0), tail: { $: "Nil" } };
  } else if (_a_0.$ === "ToolWait") {
    return $updatenotice_waitNodes();
  } else {
    const _command_1 = _a_0["command"];
    return { $: "Con", head: $$updatenotice_copyButton(_command_1), tail: { $: "Nil" } };
  }
}
function $updatenotice_commandNode(_command_0) {
  return $view_viewEl("code", { $: "Con", head: $$view_attrClass("run-command"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText(_command_0), tail: { $: "Nil" } });
}
function $updatenotice_runLine(_label_0, _command_0) {
  return $view_viewEl("p", { $: "Con", head: $$view_attrClass("run-line"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText(_label_0), tail: { $: "Con", head: $$updatenotice_commandNode(_command_0), tail: { $: "Nil" } } });
}
function $updatenotice_outputNode(_output_0) {
  return $view_viewWhen($$Bool_not($$String_is_empty(_output_0)), $$view_viewEl("pre", { $: "Con", head: $$view_attrClass("run-output"), tail: { $: "Con", head: $$view_attr("tabindex", "0"), tail: { $: "Con", head: $$view_attr("role", "log"), tail: { $: "Con", head: $$view_attrAria("label", $$msg_msg("update.outputAria")), tail: { $: "Nil" } } } } }, { $: "Con", head: $$view_viewText(_output_0), tail: { $: "Nil" } }));
}
function $updatenotice_runButton(_label_0, _handler_0, _cls_0) {
  return $view_viewEl("button", { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_attrClass(_cls_0), tail: { $: "Con", head: $$view_attrOn("click", _handler_0), tail: { $: "Nil" } } } }, { $: "Con", head: $$view_viewText(_label_0), tail: { $: "Nil" } });
}
function $updatenotice_donePhase(_ok_0) {
  if (_ok_0) {
    return "done";
  } else {
    return "failed";
  }
}
function $updatenotice_runPanel(_phase_0, _kids_0) {
  return $view_viewEl("div", { $: "Con", head: $$view_attrClass("component-run"), tail: { $: "Con", head: $$view_attrData("phase", _phase_0), tail: { $: "Con", head: $$view_attr("role", "group"), tail: { $: "Nil" } } } }, _kids_0);
}
function $updatenotice_confirmNodes(_command_0, _warning_0) {
  return $updatenotice_runPanel("confirm", $$view_viewJoin({ $: "Con", head: { $: "Con", head: $$updatenotice_runLine($$updatenotice_willRunText(), _command_0), tail: { $: "Nil" } }, tail: { $: "Con", head: $$view_viewWhen($$Bool_not($$String_is_empty(_warning_0)), $$view_viewEl("p", { $: "Con", head: $$view_attrClass("run-warn"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText(_warning_0), tail: { $: "Nil" } })), tail: { $: "Con", head: { $: "Con", head: $$view_viewEl("div", { $: "Con", head: $$view_attrClass("run-actions"), tail: { $: "Nil" } }, { $: "Con", head: $$updatenotice_runButton($$updatenotice_cancelLabel(), "CancelRun", "run-cancel"), tail: { $: "Con", head: $$updatenotice_runButton($$updatenotice_updateLabel(), "ConfirmRun", "primary run-confirm"), tail: { $: "Nil" } } }), tail: { $: "Nil" } }, tail: { $: "Nil" } } } }));
}
function $updatenotice_busyNodes(_command_0, _output_0) {
  return $view_viewEl("div", { $: "Con", head: $$view_attrClass("component-run"), tail: { $: "Con", head: $$view_attrData("phase", "busy"), tail: { $: "Con", head: $$view_attr("role", "group"), tail: { $: "Con", head: $$view_attrAria("live", "polite"), tail: { $: "Nil" } } } } }, $$view_viewJoin({ $: "Con", head: { $: "Con", head: $$updatenotice_runLine($$updatenotice_runningText(), _command_0), tail: { $: "Nil" } }, tail: { $: "Con", head: $$updatenotice_outputNode(_output_0), tail: { $: "Nil" } } }));
}
function $updatenotice_doneNodes(_ok_0, _sentence_0, _output_0) {
  return $updatenotice_runPanel($$updatenotice_donePhase(_ok_0), $$view_viewJoin({ $: "Con", head: { $: "Con", head: $$view_viewEl("p", { $: "Con", head: $$view_attrClass("run-line run-result"), tail: { $: "Con", head: $$view_attr("role", "status"), tail: { $: "Nil" } } }, { $: "Con", head: $$view_viewText(_sentence_0), tail: { $: "Nil" } }), tail: { $: "Nil" } }, tail: { $: "Con", head: $$updatenotice_outputNode(_output_0), tail: { $: "Con", head: { $: "Con", head: $$view_viewEl("div", { $: "Con", head: $$view_attrClass("run-actions"), tail: { $: "Nil" } }, { $: "Con", head: $$updatenotice_runButton($$updatenotice_closeLabel(), "CloseRun", "run-close"), tail: { $: "Nil" } }), tail: { $: "Nil" } }, tail: { $: "Nil" } } } }));
}
function $updatenotice_runNodes(_r_0) {
  if (_r_0.$ === "RunNone") {
    return { $: "Nil" };
  } else if (_r_0.$ === "RunConfirm") {
    const _command_0 = _r_0["command"];
    const _warning_0 = _r_0["warning"];
    return { $: "Con", head: $$updatenotice_confirmNodes(_command_0, _warning_0), tail: { $: "Nil" } };
  } else if (_r_0.$ === "RunBusy") {
    const _command_1 = _r_0["command"];
    const _output_0 = _r_0["output"];
    return { $: "Con", head: $$updatenotice_busyNodes(_command_1, _output_0), tail: { $: "Nil" } };
  } else {
    const _ok_0 = _r_0["ok"];
    const _sentence_0 = _r_0["sentence"];
    const _output_1 = _r_0["output"];
    return { $: "Con", head: $$updatenotice_doneNodes(_ok_0, _sentence_0, _output_1), tail: { $: "Nil" } };
  }
}
function $dialogsview_textOr_if(_raw_0, _fallback_0, _empty_0) {
  if (_empty_0) {
    return _fallback_0;
  } else {
    return _raw_0;
  }
}
function $dialogsview_textOr(_raw_0, _fallback_0) {
  return $dialogsview_textOr_if(_raw_0, _fallback_0, $$String_is_empty(_raw_0));
}
function $dialogsview_lastPartFrom(_m_0) {
  if (_m_0.$ === "None") {
    return "";
  } else {
    const _h_0 = _m_0["value"];
    return _h_0;
  }
}
function $dialogsview_lastPart(_xs_0) {
  return $dialogsview_lastPartFrom($$List_last(_xs_0));
}
function $dialogsview_fileBase(_path_0) {
  return $dialogsview_lastPart($$String_split($$dialogsview_lastPart($$String_split(_path_0, "/")), "\\"));
}
function $dialogsview_hintAttrs(_hint_0) {
  return $view_attrWhen($$Bool_not($$String_is_empty(_hint_0)), { $: "ViewAttr", name: "placeholder", value: _hint_0 });
}
function $dialogsview_valueAttr(_value_0) {
  return $view_attrWhen($$Bool_not($$String_is_empty(_value_0)), { $: "ViewAttr", name: "value", value: _value_0 });
}
function $dialogsview_labelAria(_label_0) {
  return $view_attrWhen($$Bool_not($$String_is_empty(_label_0)), $$view_attrAria("label", _label_0));
}
function $dialogsview_textareaKids_if(_value_0, _empty_0) {
  if (_empty_0) {
    return { $: "Nil" };
  } else {
    return { $: "Con", head: $$view_viewText(_value_0), tail: { $: "Nil" } };
  }
}
function $dialogsview_textareaKids(_value_0) {
  return $dialogsview_textareaKids_if(_value_0, $$String_is_empty(_value_0));
}
function $dialogsview_optionNode(_selected_0, _o_0) {
  const _label_0 = _o_0["label"];
  const _value_0 = _o_0["value"];
  return $view_viewEl("option", $$view_attrJoin({ $: "Con", head: { $: "Con", head: { $: "ViewAttr", name: "value", value: _value_0 }, tail: { $: "Nil" } }, tail: { $: "Con", head: $$view_attrWhen($$String_eq(_value_0, _selected_0), { $: "ViewAttr", name: "selected", value: "" }), tail: { $: "Nil" } } }), { $: "Con", head: $$view_viewText(_label_0), tail: { $: "Nil" } });
}
function $dialogsview_optionNodes_go(_selected_0, _xs_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return { $: "Con", head: $$dialogsview_optionNode(_selected_0, _h_0), tail: $$dialogsview_optionNodes_go(_selected_0, _t_0) };
  }
}
function $dialogsview_optionNodes(_selected_0, _xs_0) {
  return $dialogsview_optionNodes_go(_selected_0, _xs_0);
}
function $dialogsview_fieldControl(_f_0) {
  if (_f_0.$ === "FieldText") {
    const _label_0 = _f_0["label"];
    const _value_0 = _f_0["value"];
    const _hint_0 = _f_0["hint"];
    return $view_viewEl("input", $$view_attrJoin({ $: "Con", head: { $: "Con", head: $$view_attrId("dialog-value"), tail: { $: "Con", head: $$view_attrType("text"), tail: { $: "Nil" } } }, tail: { $: "Con", head: $$dialogsview_labelAria(_label_0), tail: { $: "Con", head: $$dialogsview_valueAttr(_value_0), tail: { $: "Con", head: $$dialogsview_hintAttrs(_hint_0), tail: { $: "Nil" } } } } }), { $: "Nil" });
  } else if (_f_0.$ === "FieldEditor") {
    const _label_1 = _f_0["label"];
    const _value_1 = _f_0["value"];
    const _hint_1 = _f_0["hint"];
    return $view_viewEl("textarea", $$view_attrJoin({ $: "Con", head: { $: "Con", head: $$view_attrId("dialog-value"), tail: { $: "Nil" } }, tail: { $: "Con", head: $$dialogsview_labelAria(_label_1), tail: { $: "Con", head: $$dialogsview_hintAttrs(_hint_1), tail: { $: "Nil" } } } }), $$dialogsview_textareaKids(_value_1));
  } else if (_f_0.$ === "FieldPick") {
    const _label_2 = _f_0["label"];
    const _value_2 = _f_0["value"];
    const _options_0 = _f_0["options"];
    return $view_viewEl("select", $$view_attrJoin({ $: "Con", head: { $: "Con", head: $$view_attrId("dialog-value"), tail: { $: "Nil" } }, tail: { $: "Con", head: $$dialogsview_labelAria(_label_2), tail: { $: "Nil" } } }), $$dialogsview_optionNodes(_value_2, _options_0));
  } else {
    const _label_3 = _f_0["label"];
    const _value_3 = _f_0["value"];
    const _on_0 = _f_0["on"];
    return $view_viewEl("label", { $: "Nil" }, { $: "Con", head: $$view_viewEl("input", $$view_attrJoin({ $: "Con", head: { $: "Con", head: $$view_attrId("dialog-value"), tail: { $: "Con", head: $$view_attrType("checkbox"), tail: { $: "Nil" } } }, tail: { $: "Con", head: $$dialogsview_valueAttr(_value_3), tail: { $: "Con", head: $$view_attrWhen(_on_0, { $: "ViewAttr", name: "checked", value: "" }), tail: { $: "Nil" } } } }), { $: "Nil" }), tail: { $: "Con", head: $$view_viewText(_label_3), tail: { $: "Nil" } } });
  }
}
function $dialogsview_piFields(_fs_0) {
  if (_fs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _fs_0["head"];
    const _t_0 = _fs_0["tail"];
    return { $: "Con", head: $$dialogsview_fieldControl(_h_0), tail: $$dialogsview_piFields(_t_0) };
  }
}
function $dialogsview_piTitle(_raw_0) {
  return $dialogsview_textOr(_raw_0, $$msg_msg("dialog.tutor"));
}
function $dialogsview_piMessage(_raw_0) {
  return _raw_0;
}
function $dialogsview_dialogOkLabel(_raw_0) {
  return $dialogsview_textOr(_raw_0, $$msg_msg("dialog.continue"));
}
function $dialogsview_piOkNode(_label_0) {
  return $view_viewEl("button", { $: "Con", head: $$view_attrId("dialog-ok"), tail: { $: "Con", head: $$view_attr("value", "ok"), tail: { $: "Con", head: $$view_attrClass("primary"), tail: { $: "Nil" } } } }, { $: "Con", head: $$view_viewText($$dialogsview_dialogOkLabel(_label_0)), tail: { $: "Nil" } });
}
function $dialogsview_endDayTitle() {
  return $msg_msg("dialogs.endDay.title");
}
function $dialogsview_endDayLead() {
  return $msg_msg("dialogs.endDay.lead");
}
function $dialogsview_endDayWhereLabel() {
  return $msg_msg("dialogs.endDay.where");
}
function $dialogsview_endDayNextLabel() {
  return $msg_msg("dialogs.endDay.next");
}
function $dialogsview_endDayCancelLabel() {
  return $msg_msg("common.cancel");
}
function $dialogsview_endDaySaveLabel() {
  return $msg_msg("dialogs.endDay.save");
}
function $dialogsview_endDayField(_id_0, _label_0, _value_0) {
  return $view_viewEl("label", { $: "Nil" }, { $: "Con", head: $$view_viewText(_label_0), tail: { $: "Con", head: $$view_viewEl("textarea", { $: "Con", head: $$view_attrId(_id_0), tail: { $: "Con", head: $$view_attr("rows", "2"), tail: { $: "Con", head: $$view_attr("required", ""), tail: { $: "Nil" } } } }, $$dialogsview_textareaKids(_value_0)), tail: { $: "Nil" } } });
}
function $dialogsview_endDayActions() {
  return $view_viewEl("div", { $: "Con", head: $$view_attrClass("dialog-actions"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewEl("button", { $: "Con", head: $$view_attr("value", "cancel"), tail: { $: "Con", head: $$view_attr("formnovalidate", ""), tail: { $: "Nil" } } }, { $: "Con", head: $$view_viewText($$dialogsview_endDayCancelLabel()), tail: { $: "Nil" } }), tail: { $: "Con", head: $$view_viewEl("button", { $: "Con", head: $$view_attrId("end-day-save"), tail: { $: "Con", head: $$view_attr("value", "ok"), tail: { $: "Con", head: $$view_attrClass("primary"), tail: { $: "Nil" } } } }, { $: "Con", head: $$view_viewText($$dialogsview_endDaySaveLabel()), tail: { $: "Nil" } }), tail: { $: "Nil" } } });
}
function $dialogsview_endDayChildren(_whereText_0, _nextText_0) {
  return { $: "Con", head: $$view_viewEl("h2", { $: "Con", head: $$view_attrId("end-day-title"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText($$dialogsview_endDayTitle()), tail: { $: "Nil" } }), tail: { $: "Con", head: $$view_viewEl("p", { $: "Con", head: $$view_attrClass("help-lead"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText($$dialogsview_endDayLead()), tail: { $: "Nil" } }), tail: { $: "Con", head: $$dialogsview_endDayField("end-where", $$dialogsview_endDayWhereLabel(), _whereText_0), tail: { $: "Con", head: $$dialogsview_endDayField("end-next", $$dialogsview_endDayNextLabel(), _nextText_0), tail: { $: "Con", head: $$dialogsview_endDayActions(), tail: { $: "Nil" } } } } } };
}
function $dialogsview_bookmarkNameInput(_value_0) {
  return $view_viewEl("input", { $: "Con", head: $$view_attrId("bookmark-name"), tail: { $: "Con", head: $$view_attrType("text"), tail: { $: "Con", head: $$view_attr("value", _value_0), tail: { $: "Con", head: $$view_attr("required", ""), tail: { $: "Nil" } } } } }, { $: "Nil" });
}
function $dialogsview_bookmarkActions() {
  return $view_viewEl("div", { $: "Con", head: $$view_attrClass("dialog-actions"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewEl("button", { $: "Con", head: $$view_attr("value", "cancel"), tail: { $: "Con", head: $$view_attr("formnovalidate", ""), tail: { $: "Nil" } } }, { $: "Con", head: $$view_viewText($$pdfnav_bookmarkCancelLabel()), tail: { $: "Nil" } }), tail: { $: "Con", head: $$view_viewEl("button", { $: "Con", head: $$view_attrId("bookmark-save"), tail: { $: "Con", head: $$view_attr("value", "ok"), tail: { $: "Con", head: $$view_attrClass("primary"), tail: { $: "Nil" } } } }, { $: "Con", head: $$view_viewText($$pdfnav_bookmarkSaveLabel()), tail: { $: "Nil" } }), tail: { $: "Nil" } } });
}
function $dialogsview_bookmarkChildren(_name_0, _hint_0) {
  return { $: "Con", head: $$view_viewEl("h2", { $: "Con", head: $$view_attrId("bookmark-title"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText($$pdfnav_bookmarkDialogTitle()), tail: { $: "Nil" } }), tail: { $: "Con", head: $$view_viewEl("p", { $: "Con", head: $$view_attrClass("help-lead"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText(_hint_0), tail: { $: "Nil" } }), tail: { $: "Con", head: $$view_viewEl("label", { $: "Nil" }, { $: "Con", head: $$view_viewText($$pdfnav_bookmarkNameLabel()), tail: { $: "Con", head: $$dialogsview_bookmarkNameInput(_name_0), tail: { $: "Nil" } } }), tail: { $: "Con", head: $$dialogsview_bookmarkActions(), tail: { $: "Nil" } } } } };
}
function $dialogsview_imageFallback() {
  return $msg_msg("dialogs.image.fallback");
}
function $dialogsview_imageTitle(_file_0) {
  return $dialogsview_textOr($$dialogsview_fileBase(_file_0), $$dialogsview_imageFallback());
}
function $dialogsview_imageTitleNode(_file_0) {
  return $view_viewText($$dialogsview_imageTitle(_file_0));
}
function $dialogsview_imageCopyLabel() {
  return $msg_msg("common.copy");
}
function $dialogsview_imageOpenLabel() {
  return $msg_msg("dialogs.image.openPreview");
}
function $dialogsview_imageActions(_hasFile_0) {
  return { $: "Con", head: $$view_viewEl("button", { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_attrId("image-copy"), tail: { $: "Con", head: $$view_attrOn("click", "ImageCopy"), tail: { $: "Nil" } } } }, { $: "Con", head: $$view_viewText($$dialogsview_imageCopyLabel()), tail: { $: "Nil" } }), tail: { $: "Con", head: $$view_viewEl("button", $$view_attrJoin({ $: "Con", head: { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_attrId("image-open"), tail: { $: "Con", head: $$view_attrOn("click", "ImageOpen"), tail: { $: "Nil" } } } }, tail: { $: "Con", head: $$view_attrWhen($$Bool_not(_hasFile_0), { $: "ViewAttr", name: "hidden", value: "" }), tail: { $: "Nil" } } }), { $: "Con", head: $$view_viewText($$dialogsview_imageOpenLabel()), tail: { $: "Nil" } }), tail: { $: "Nil" } } };
}
function $dialogsview_helpVersion_if(_version_0, _missing_0) {
  if (_missing_0) {
    return "";
  } else {
    return "Summa " + _version_0;
  }
}
function $dialogsview_helpVersion(_version_0) {
  return $dialogsview_helpVersion_if(_version_0, $$String_is_empty(_version_0));
}
function $dialogsview_helpVersionNode(_version_0) {
  return $view_viewText($$dialogsview_helpVersion(_version_0));
}
function $dialogsview_helpFlags(_studyContext_0, _endDay_0, _refsToggle_0, _conferir_0) {
  return { $: "HelpFlags", studyContext: _studyContext_0, endDay: _endDay_0, refsToggle: _refsToggle_0, conferir: _conferir_0 };
}
function $dialogsview_helpChrome(_version_0, _flags_0) {
  const _studyContext_0 = _flags_0["studyContext"];
  const _endDay_0 = _flags_0["endDay"];
  const _refsToggle_0 = _flags_0["refsToggle"];
  const _conferir_0 = _flags_0["conferir"];
  return { $: "HelpChrome", version: $$dialogsview_helpVersion(_version_0), studyHidden: $$Bool_not(_studyContext_0), endDayHidden: $$Bool_not(_endDay_0), refsHidden: $$Bool_not(_refsToggle_0), conferirHidden: $$Bool_not(_conferir_0) };
}
function $dialogsview_aboutLead_if(_version_0, _missing_0) {
  if (_missing_0) {
    return "";
  } else {
    return $msg_msg1("about.lead", "version", _version_0);
  }
}
function $dialogsview_aboutLead(_version_0) {
  return $dialogsview_aboutLead_if(_version_0, $$String_is_empty(_version_0));
}
function $dialogsview_aboutLeadNode(_version_0) {
  return $view_viewText($$dialogsview_aboutLead(_version_0));
}
function $dialogsview_originShown(_o_0) {
  if (_o_0.$ === "OriginNormal") {
    return true;
  } else if (_o_0.$ === "OriginDev") {
    return true;
  } else if (_o_0.$ === "OriginUnavailable") {
    return true;
  } else {
    return false;
  }
}
function $dialogsview_originLabel(_o_0) {
  if (_o_0.$ === "OriginNormal") {
    return $msg_msg("about.origin.normal");
  } else if (_o_0.$ === "OriginDev") {
    const _t_0 = _o_0["worktree"];
    if (_t_0) {
      return $msg_msg("about.origin.worktree");
    } else {
      return $msg_msg("about.origin.dev");
    }
  } else if (_o_0.$ === "OriginUnavailable") {
    return $msg_msg("about.origin.unavailable");
  } else {
    return "";
  }
}
function $dialogsview_originPath(_o_0) {
  if (_o_0.$ === "OriginNormal") {
    return "";
  } else if (_o_0.$ === "OriginDev") {
    const _path_0 = _o_0["path"];
    return _path_0;
  } else if (_o_0.$ === "OriginUnavailable") {
    const _path_1 = _o_0["path"];
    return _path_1;
  } else {
    return "";
  }
}
function $dialogsview_originPathNode(_path_0) {
  return $view_viewEl("code", { $: "Con", head: $$view_attrClass("about-origin-path"), tail: { $: "Con", head: $$view_attrTitle(_path_0), tail: { $: "Nil" } } }, { $: "Con", head: $$view_viewText(_path_0), tail: { $: "Nil" } });
}
function $dialogsview_originChildrenShown(_o_0) {
  return $view_viewConcat({ $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("about-origin-label"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText($$dialogsview_originLabel(_o_0)), tail: { $: "Nil" } }), tail: { $: "Nil" } }, $$view_viewWhenAll($$Bool_not($$String_is_empty($$dialogsview_originPath(_o_0))), { $: "Con", head: $$view_viewText(" · "), tail: { $: "Con", head: $$dialogsview_originPathNode($$dialogsview_originPath(_o_0)), tail: { $: "Nil" } } }));
}
function $dialogsview_originChildren(_o_0) {
  if (_o_0.$ === "OriginNormal") {
    return $dialogsview_originChildrenShown({ $: "OriginNormal" });
  } else if (_o_0.$ === "OriginDev") {
    const __0 = _o_0["worktree"];
    const __1 = _o_0["path"];
    return $dialogsview_originChildrenShown({ $: "OriginDev", worktree: __0, path: __1 });
  } else if (_o_0.$ === "OriginUnavailable") {
    const __2 = _o_0["path"];
    return $dialogsview_originChildrenShown({ $: "OriginUnavailable", path: __2 });
  } else {
    return { $: "Nil" };
  }
}
function $dialogsview_emptyCourse() {
  return { $: "SettingsCourse", id: "", name: "", path: "" };
}
function $dialogsview_courseRow(_course_0) {
  const _id_0 = _course_0["id"];
  const _name_0 = _course_0["name"];
  const _path_0 = _course_0["path"];
  return $view_viewEl("div", { $: "Con", head: $$view_attrClass("cfg-course"), tail: { $: "Con", head: $$view_attrData("id", _id_0), tail: { $: "Nil" } } }, { $: "Con", head: $$view_viewEl("input", $$view_attrJoin({ $: "Con", head: { $: "Con", head: $$view_attrClass("cfg-name"), tail: { $: "Con", head: $$view_attr("placeholder", $$msg_msg("settings.course.nameColumn")), tail: { $: "Con", head: $$view_attrAria("label", $$msg_msg("settings.course.nameLabel")), tail: { $: "Nil" } } } }, tail: { $: "Con", head: $$dialogsview_valueAttr(_name_0), tail: { $: "Nil" } } }), { $: "Nil" }), tail: { $: "Con", head: $$view_viewEl("input", $$view_attrJoin({ $: "Con", head: { $: "Con", head: $$view_attrClass("cfg-path"), tail: { $: "Con", head: $$view_attr("placeholder", $$msg_msg("settings.course.folderColumn")), tail: { $: "Con", head: $$view_attr("spellcheck", "false"), tail: { $: "Con", head: $$view_attrAria("label", $$msg_msg("settings.course.folderLabel")), tail: { $: "Nil" } } } } }, tail: { $: "Con", head: $$dialogsview_valueAttr(_path_0), tail: { $: "Nil" } } }), { $: "Nil" }), tail: { $: "Con", head: $$view_viewEl("button", { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_attrClass("cfg-browse"), tail: { $: "Con", head: $$view_attrOn("click", "BrowseCourse"), tail: { $: "Nil" } } } }, { $: "Con", head: $$view_viewText($$msg_msg("settings.course.choose")), tail: { $: "Nil" } }), tail: { $: "Con", head: $$view_viewEl("button", { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_attrClass("cfg-remove icon-btn"), tail: { $: "Con", head: $$view_attrAria("label", $$msg_msg("settings.course.remove")), tail: { $: "Con", head: $$view_attrTitle($$msg_msg("settings.courses.removeNote")), tail: { $: "Con", head: $$view_attrOn("click", "RemoveCourse"), tail: { $: "Nil" } } } } } }, { $: "Con", head: $$view_viewText("×"), tail: { $: "Nil" } }), tail: { $: "Nil" } } } } });
}
function $dialogsview_courseHead() {
  return $view_viewEl("div", { $: "Con", head: $$view_attrClass("cfg-course-head"), tail: { $: "Con", head: $$view_attrAria("hidden", "true"), tail: { $: "Nil" } } }, { $: "Con", head: $$view_viewEl("span", { $: "Nil" }, { $: "Con", head: $$view_viewText($$msg_msg("settings.course.nameColumn")), tail: { $: "Nil" } }), tail: { $: "Con", head: $$view_viewEl("span", { $: "Nil" }, { $: "Con", head: $$view_viewText($$msg_msg("settings.course.folderColumn")), tail: { $: "Nil" } }), tail: { $: "Nil" } } });
}
function $dialogsview_courseRows_go(_cs_0) {
  if (_cs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _cs_0["head"];
    const _t_0 = _cs_0["tail"];
    return { $: "Con", head: $$dialogsview_courseRow(_h_0), tail: $$dialogsview_courseRows_go(_t_0) };
  }
}
function $dialogsview_courseRows(_cs_0) {
  if (_cs_0.$ === "Nil") {
    return { $: "Con", head: $$dialogsview_courseRow($$dialogsview_emptyCourse()), tail: { $: "Nil" } };
  } else {
    const _h_0 = _cs_0["head"];
    const _t_0 = _cs_0["tail"];
    return { $: "Con", head: $$dialogsview_courseRow(_h_0), tail: $$dialogsview_courseRows_go(_t_0) };
  }
}
function $dialogsview_updateMayRestart(_s_0, _clicked_0) {
  if (_s_0.$ === "UpdateStaged") {
    return _clicked_0;
  } else {
    return false;
  }
}
function $dialogsview_checkUpdateLabel() {
  return $msg_msg("update.check");
}
function $dialogsview_updateIdleText() {
  return $msg_msg("update.idle");
}
function $dialogsview_updateCheckingText() {
  return $msg_msg("update.checking");
}
function $dialogsview_updateNoneText() {
  return $msg_msg("update.none");
}
function $dialogsview_updateNoneRest_if(_current_0, _noChecked_0, _checked_0) {
  if (_noChecked_0) {
    return $msg_msg1("update.youAreOn", "version", _current_0);
  } else {
    return _checked_0;
  }
}
function $dialogsview_updateNoneRest(_current_0, _checked_0) {
  return $dialogsview_updateNoneRest_if(_current_0, $$String_is_empty(_checked_0), _checked_0);
}
function $dialogsview_updateFailedText() {
  return $msg_msg("update.failed");
}
function $dialogsview_updateFailedRest() {
  return $msg_msg("update.failedRest");
}
function $dialogsview_updateRateLimitedText() {
  return $msg_msg("update.rateLimited");
}
function $dialogsview_updateRateLimitedRest(_time_0) {
  return $msg_msg1("update.rateLimitedRest", "time", _time_0);
}
function $dialogsview_updateOfflineText() {
  return $msg_msg("update.offlineCheck");
}
function $dialogsview_updateUnverifiableText() {
  return $msg_msg("update.unverifiable");
}
function $dialogsview_updateLegacyOriginText() {
  return $msg_msg("update.legacyOrigin");
}
function $dialogsview_updateDirtyCloneText(_files_0) {
  return $msg_msg1("update.dirtyClone", "files", _files_0);
}
function $dialogsview_updateReadyText(_version_0) {
  return $msg_msg1("update.ready", "version", _version_0);
}
function $dialogsview_updateNotesLabel() {
  return $msg_msg("update.notes");
}
function $dialogsview_updateApplyLabel() {
  return $msg_msg("update.apply");
}
function $dialogsview_updateApplyingText() {
  return $msg_msg("update.applying");
}
function $dialogsview_updateDoneText(_version_0) {
  return $msg_msg1("update.done", "version", _version_0);
}
function $dialogsview_updateRecoveredText_if(_version_0, _reason_0, _emptyReason_0) {
  if (_emptyReason_0) {
    return $msg_msg1("update.recovered", "version", _version_0);
  } else {
    return $msg_msg2("update.recovered.reason", "version", _version_0, "reason", _reason_0);
  }
}
function $dialogsview_updateRecoveredText(_version_0, _reason_0) {
  return $dialogsview_updateRecoveredText_if(_version_0, _reason_0, $$String_is_empty(_reason_0));
}
function $dialogsview_updateIncompleteText_if(_version_0, _reason_0, _emptyReason_0) {
  if (_emptyReason_0) {
    return $msg_msg1("update.incomplete", "version", _version_0);
  } else {
    return $msg_msg2("update.incomplete.reason", "version", _version_0, "reason", _reason_0);
  }
}
function $dialogsview_updateIncompleteText(_version_0, _reason_0) {
  return $dialogsview_updateIncompleteText_if(_version_0, _reason_0, $$String_is_empty(_reason_0));
}
function $dialogsview_updateLogLabel() {
  return $msg_msg("update.log");
}
function $dialogsview_updateIcon_if(_kind_0, _glyph_0, _isOk_0) {
  if (_isOk_0) {
    return $view_viewEl("span", { $: "Con", head: $$view_attrClass("update-icon"), tail: { $: "Con", head: $$view_attrData("state", _kind_0), tail: { $: "Con", head: $$view_attrData("icon", "check"), tail: { $: "Con", head: $$view_attrAria("hidden", "true"), tail: { $: "Nil" } } } } }, { $: "Nil" });
  } else {
    return $view_viewEl("span", { $: "Con", head: $$view_attrClass("update-icon"), tail: { $: "Con", head: $$view_attrData("state", _kind_0), tail: { $: "Con", head: $$view_attrAria("hidden", "true"), tail: { $: "Nil" } } } }, { $: "Con", head: $$view_viewText(_glyph_0), tail: { $: "Nil" } });
  }
}
function $dialogsview_updateIcon(_kind_0, _glyph_0) {
  return $dialogsview_updateIcon_if(_kind_0, _glyph_0, $$String_eq(_kind_0, "ok"));
}
function $dialogsview_updateLineNode(_text_0) {
  return $view_viewEl("p", { $: "Con", head: $$view_attrClass("update-text"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("update-main"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText(_text_0), tail: { $: "Nil" } }), tail: { $: "Nil" } });
}
function $dialogsview_updateLine2(_main_0, _rest_0) {
  return $view_viewEl("p", { $: "Con", head: $$view_attrClass("update-text"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("update-main"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText(_main_0), tail: { $: "Nil" } }), tail: { $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("update-muted"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText(" "), tail: { $: "Con", head: $$view_viewText(_rest_0), tail: { $: "Nil" } } }), tail: { $: "Nil" } } });
}
function $dialogsview_releaseNotesButton(_url_0) {
  return $view_viewEl("button", { $: "Con", head: $$view_attrId("update-notes"), tail: { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_attrOn("click", "OpenLink"), tail: { $: "Con", head: $$view_attrData("url", _url_0), tail: { $: "Nil" } } } } }, { $: "Con", head: $$view_viewText($$dialogsview_updateNotesLabel()), tail: { $: "Nil" } });
}
function $dialogsview_updateLogButton() {
  return $view_viewEl("button", { $: "Con", head: $$view_attrId("update-log"), tail: { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_attrOn("click", "OpenLog"), tail: { $: "Nil" } } } }, { $: "Con", head: $$view_viewText($$dialogsview_updateLogLabel()), tail: { $: "Nil" } });
}
function $dialogsview_applyUpdateButton() {
  return $view_viewEl("button", { $: "Con", head: $$view_attrId("update-apply"), tail: { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_attrClass("primary"), tail: { $: "Con", head: $$view_attrOn("click", "ApplyUpdate"), tail: { $: "Nil" } } } } }, { $: "Con", head: $$view_viewText($$dialogsview_updateApplyLabel()), tail: { $: "Nil" } });
}
function $dialogsview_applyingUpdateButton() {
  return $view_viewEl("button", { $: "Con", head: $$view_attrId("update-apply"), tail: { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_attrClass("primary"), tail: { $: "Con", head: $$view_attrOn("click", "ApplyUpdate"), tail: { $: "Con", head: $$view_attr("disabled", ""), tail: { $: "Nil" } } } } } }, { $: "Con", head: $$view_viewText($$dialogsview_updateApplyLabel()), tail: { $: "Nil" } });
}
function $dialogsview_checkUpdateButton() {
  return $view_viewEl("button", { $: "Con", head: $$view_attrId("update-check"), tail: { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_attrClass("icon-btn"), tail: { $: "Con", head: $$view_attrAria("label", $$dialogsview_checkUpdateLabel()), tail: { $: "Con", head: $$view_attr("title", $$dialogsview_checkUpdateLabel()), tail: { $: "Con", head: $$view_attrOn("click", "CheckUpdate"), tail: { $: "Nil" } } } } } } }, { $: "Con", head: $$view_viewText("↻"), tail: { $: "Nil" } });
}
function $dialogsview_updateReadyChildren(_version_0, _url_0) {
  return $view_viewJoin({ $: "Con", head: { $: "Con", head: $$dialogsview_updateIcon("new", "↑"), tail: { $: "Nil" } }, tail: { $: "Con", head: { $: "Con", head: $$dialogsview_updateLineNode($$dialogsview_updateReadyText(_version_0)), tail: { $: "Nil" } }, tail: { $: "Con", head: $$view_viewWhen($$Bool_not($$String_is_empty(_url_0)), $$dialogsview_releaseNotesButton(_url_0)), tail: { $: "Con", head: { $: "Con", head: $$dialogsview_applyUpdateButton(), tail: { $: "Nil" } }, tail: { $: "Nil" } } } } });
}
function $dialogsview_updateNotesNode(_notes_0) {
  return $view_viewEl("p", { $: "Con", head: $$view_attrClass("update-notes"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText(_notes_0), tail: { $: "Nil" } });
}
function $dialogsview_updateAction(_id_0, _intent_0, _label_0, _style_0) {
  return $view_viewEl("button", { $: "Con", head: $$view_attrId(_id_0), tail: { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_attrClass(_style_0), tail: { $: "Con", head: $$view_attrOn("click", _intent_0), tail: { $: "Nil" } } } } }, { $: "Con", head: $$view_viewText($$msg_msg(_label_0)), tail: { $: "Nil" } });
}
function $dialogsview_updateRestartButton() {
  return $dialogsview_updateAction("update-restart", "RestartUpdate", "update.restart", "primary");
}
function $dialogsview_aboutUpdateChildren(_s_0) {
  if (_s_0.$ === "UpdateIdle") {
    return { $: "Con", head: $$dialogsview_updateIcon("idle", ""), tail: { $: "Con", head: $$dialogsview_updateLineNode($$dialogsview_updateIdleText()), tail: { $: "Con", head: $$dialogsview_checkUpdateButton(), tail: { $: "Nil" } } } };
  } else if (_s_0.$ === "UpdateChecking") {
    return { $: "Con", head: $$dialogsview_updateIcon("busy", "…"), tail: { $: "Con", head: $$dialogsview_updateLineNode($$dialogsview_updateCheckingText()), tail: { $: "Nil" } } };
  } else if (_s_0.$ === "UpdateNone") {
    const _current_0 = _s_0["current"];
    const _checked_0 = _s_0["checked"];
    return { $: "Con", head: $$dialogsview_updateIcon("ok", "✓"), tail: { $: "Con", head: $$dialogsview_updateLine2($$dialogsview_updateNoneText(), $$dialogsview_updateNoneRest(_current_0, _checked_0)), tail: { $: "Con", head: $$dialogsview_checkUpdateButton(), tail: { $: "Nil" } } } };
  } else if (_s_0.$ === "UpdateReady") {
    const _version_0 = _s_0["version"];
    const _notes_0 = _s_0["notes"];
    const _url_0 = _s_0["url"];
    return $view_viewConcat($$dialogsview_updateReadyChildren(_version_0, _url_0), $$view_viewWhen($$Bool_not($$String_is_empty(_notes_0)), $$dialogsview_updateNotesNode(_notes_0)));
  } else if (_s_0.$ === "UpdateAvailable") {
    const _version_1 = _s_0["version"];
    const _size_0 = _s_0["size"];
    const _url_1 = _s_0["url"];
    return $view_viewJoin({ $: "Con", head: { $: "Con", head: $$dialogsview_updateIcon("new", "↑"), tail: { $: "Con", head: $$dialogsview_updateLineNode($$msg_msg2("update.availableSize", "version", _version_1, "size", _size_0)), tail: { $: "Nil" } } }, tail: { $: "Con", head: $$view_viewWhen($$Bool_not($$String_is_empty(_url_1)), $$dialogsview_releaseNotesButton(_url_1)), tail: { $: "Con", head: { $: "Con", head: $$dialogsview_applyUpdateButton(), tail: { $: "Nil" } }, tail: { $: "Nil" } } } });
  } else if (_s_0.$ === "UpdateFailed") {
    return { $: "Con", head: $$dialogsview_updateIcon("warn", "!"), tail: { $: "Con", head: $$dialogsview_updateLine2($$dialogsview_updateFailedText(), $$dialogsview_updateFailedRest()), tail: { $: "Con", head: $$dialogsview_checkUpdateButton(), tail: { $: "Nil" } } } };
  } else if (_s_0.$ === "UpdateRateLimited") {
    const _time_0 = _s_0["time"];
    return { $: "Con", head: $$dialogsview_updateIcon("warn", "!"), tail: { $: "Con", head: $$dialogsview_updateLine2($$dialogsview_updateRateLimitedText(), $$dialogsview_updateRateLimitedRest(_time_0)), tail: { $: "Con", head: $$dialogsview_checkUpdateButton(), tail: { $: "Nil" } } } };
  } else if (_s_0.$ === "UpdateOffline") {
    return { $: "Con", head: $$dialogsview_updateIcon("warn", "!"), tail: { $: "Con", head: $$dialogsview_updateLineNode($$dialogsview_updateOfflineText()), tail: { $: "Con", head: $$dialogsview_checkUpdateButton(), tail: { $: "Nil" } } } };
  } else if (_s_0.$ === "UpdateUnverifiable") {
    return { $: "Con", head: $$dialogsview_updateIcon("warn", "!"), tail: { $: "Con", head: $$dialogsview_updateLineNode($$dialogsview_updateUnverifiableText()), tail: { $: "Con", head: $$dialogsview_checkUpdateButton(), tail: { $: "Nil" } } } };
  } else if (_s_0.$ === "UpdateLegacyOrigin") {
    return { $: "Con", head: $$dialogsview_updateIcon("warn", "!"), tail: { $: "Con", head: $$dialogsview_updateLineNode($$dialogsview_updateLegacyOriginText()), tail: { $: "Con", head: $$dialogsview_checkUpdateButton(), tail: { $: "Nil" } } } };
  } else if (_s_0.$ === "UpdateDirtyClone") {
    const _files_0 = _s_0["files"];
    return { $: "Con", head: $$dialogsview_updateIcon("warn", "!"), tail: { $: "Con", head: $$dialogsview_updateLineNode($$dialogsview_updateDirtyCloneText(_files_0)), tail: { $: "Con", head: $$dialogsview_checkUpdateButton(), tail: { $: "Nil" } } } };
  } else if (_s_0.$ === "UpdateApplying") {
    return { $: "Con", head: $$dialogsview_updateIcon("busy", "…"), tail: { $: "Con", head: $$dialogsview_updateLineNode($$dialogsview_updateApplyingText()), tail: { $: "Con", head: $$dialogsview_applyingUpdateButton(), tail: { $: "Nil" } } } };
  } else if (_s_0.$ === "UpdateDownloading") {
    const _display_0 = _s_0["display"];
    return { $: "Con", head: $$dialogsview_updateIcon("download", ""), tail: { $: "Con", head: $$dialogsview_updateLineNode(_display_0), tail: { $: "Con", head: $$dialogsview_updateAction("update-cancel", "CancelUpdate", "update.cancel", ""), tail: { $: "Nil" } } } };
  } else if (_s_0.$ === "UpdateVerifying") {
    const _version_3 = _s_0["version"];
    return { $: "Con", head: $$dialogsview_updateIcon("download", ""), tail: { $: "Con", head: $$dialogsview_updateLineNode($$msg_msg1("update.verifying", "version", _version_3)), tail: { $: "Nil" } } };
  } else if (_s_0.$ === "UpdateStaged") {
    const _version_4 = _s_0["version"];
    return { $: "Con", head: $$dialogsview_updateIcon("ok", "✓"), tail: { $: "Con", head: $$dialogsview_updateLineNode($$msg_msg1("update.staged", "version", _version_4)), tail: { $: "Con", head: $$dialogsview_updateAction("update-later", "PostponeUpdate", "update.later", ""), tail: { $: "Con", head: $$dialogsview_updateRestartButton(), tail: { $: "Nil" } } } } };
  } else if (_s_0.$ === "UpdateTransferFailed") {
    const _reason_0 = _s_0["reason"];
    return { $: "Con", head: $$dialogsview_updateIcon("warn", "!"), tail: { $: "Con", head: $$dialogsview_updateLine2($$msg_msg("update.transferFailed"), $$msg_msg1("update.transferFailureDetail", "reason", _reason_0)), tail: { $: "Con", head: $$dialogsview_updateAction("update-retry", "ApplyUpdate", "update.retry", "primary"), tail: { $: "Nil" } } } };
  } else if (_s_0.$ === "UpdateInstalled") {
    const _version_5 = _s_0["version"];
    const _url_2 = _s_0["url"];
    return { $: "Con", head: $$dialogsview_updateIcon("ok", "✓"), tail: { $: "Con", head: $$dialogsview_updateLineNode($$dialogsview_updateDoneText(_version_5)), tail: { $: "Con", head: $$dialogsview_releaseNotesButton(_url_2), tail: { $: "Nil" } } } };
  } else if (_s_0.$ === "UpdateDone") {
    const _version_6 = _s_0["version"];
    return { $: "Con", head: $$dialogsview_updateIcon("ok", "✓"), tail: { $: "Con", head: $$dialogsview_updateLineNode($$dialogsview_updateDoneText(_version_6)), tail: { $: "Con", head: $$dialogsview_checkUpdateButton(), tail: { $: "Nil" } } } };
  } else if (_s_0.$ === "UpdateRecovered") {
    const _version_7 = _s_0["version"];
    const _reason_1 = _s_0["reason"];
    return { $: "Con", head: $$dialogsview_updateIcon("warn", "!"), tail: { $: "Con", head: $$dialogsview_updateLineNode($$dialogsview_updateRecoveredText(_version_7, _reason_1)), tail: { $: "Con", head: $$dialogsview_updateLogButton(), tail: { $: "Con", head: $$dialogsview_checkUpdateButton(), tail: { $: "Nil" } } } } };
  } else {
    const _version_8 = _s_0["version"];
    const _reason_2 = _s_0["reason"];
    return { $: "Con", head: $$dialogsview_updateIcon("warn", "!"), tail: { $: "Con", head: $$dialogsview_updateLineNode($$dialogsview_updateIncompleteText(_version_8, _reason_2)), tail: { $: "Con", head: $$dialogsview_updateLogButton(), tail: { $: "Con", head: $$dialogsview_checkUpdateButton(), tail: { $: "Nil" } } } } };
  }
}
function $dialogsview_componentIds() {
  return { $: "Con", head: "opencode", tail: { $: "Con", head: "node", tail: { $: "Con", head: "xournal", tail: { $: "Nil" } } } };
}
function $dialogsview_componentStateText(_s_0) {
  if (_s_0.$ === "CompOk") {
    return $msg_msg("component.ok");
  } else if (_s_0.$ === "CompUnknown") {
    return $msg_msg("component.unknown");
  } else if (_s_0.$ === "CompOffline") {
    return $updatenotice_offlineText();
  } else if (_s_0.$ === "CompOutdated") {
    const _latest_0 = _s_0["latest"];
    return $msg_msg1("component.outdated", "latest", _latest_0);
  } else if (_s_0.$ === "CompWarn") {
    const _note_0 = _s_0["note"];
    return _note_0;
  } else {
    return $msg_msg("component.checking");
  }
}
function $dialogsview_componentVersionText(_version_0) {
  return $dialogsview_textOr(_version_0, "—");
}
function $dialogsview_componentLinkLabel(_label_0) {
  return $dialogsview_textOr(_label_0, $$msg_msg("component.openSite"));
}
function $dialogsview_nodeTooOld(_major_0, _minor_0) {
  const _x_0 = _major_0 < 22;
  const _x_1 = $$Bool_and(_major_0 === 22, _minor_0 < 19);
  return _x_0 || _x_1;
}
function $dialogsview_nodeWarnText() {
  return $msg_msg("component.nodeTooOld");
}
function $dialogsview_nodeState_if(_old_0) {
  if (_old_0) {
    return { $: "CompWarn", note: $$dialogsview_nodeWarnText() };
  } else {
    return { $: "CompOk" };
  }
}
function $dialogsview_nodeState(_major_0, _minor_0) {
  return $dialogsview_nodeState_if($$dialogsview_nodeTooOld(_major_0, _minor_0));
}
function $dialogsview_componentLinkButton(_url_0, _label_0) {
  return $view_viewEl("button", { $: "Con", head: $$view_attrClass("component-link"), tail: { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_attrOn("click", "OpenLink"), tail: { $: "Con", head: $$view_attrData("url", _url_0), tail: { $: "Nil" } } } } }, { $: "Con", head: $$view_viewText($$dialogsview_componentLinkLabel(_label_0)), tail: { $: "Nil" } });
}
function $dialogsview_componentDot(_s_0) {
  if (_s_0.$ === "CompOk") {
    return "ok";
  } else if (_s_0.$ === "CompUnknown") {
    return "muted";
  } else if (_s_0.$ === "CompOffline") {
    return "muted";
  } else if (_s_0.$ === "CompOutdated") {
    return "new";
  } else if (_s_0.$ === "CompWarn") {
    return "warn";
  } else {
    return "busy";
  }
}
function $dialogsview_componentShowsHint(_s_0) {
  if (_s_0.$ === "CompOk") {
    return false;
  } else if (_s_0.$ === "CompChecking") {
    return false;
  } else if (_s_0.$ === "CompUnknown") {
    return true;
  } else if (_s_0.$ === "CompOffline") {
    return true;
  } else if (_s_0.$ === "CompOutdated") {
    return true;
  } else {
    return true;
  }
}
function $dialogsview_componentDescription_xournal(_isXournal_0) {
  if (_isXournal_0) {
    return $msg_msg("component.desc.xournal");
  } else {
    return "";
  }
}
function $dialogsview_componentDescription_node(_isNode_0, _isXournal_0) {
  if (_isNode_0) {
    return $msg_msg("component.desc.node");
  } else {
    return $dialogsview_componentDescription_xournal(_isXournal_0);
  }
}
function $dialogsview_componentDescription_pick(_isOpencode_0, _isNode_0, _isXournal_0) {
  if (_isOpencode_0) {
    return $msg_msg("component.desc.opencode");
  } else {
    return $dialogsview_componentDescription_node(_isNode_0, _isXournal_0);
  }
}
function $dialogsview_componentDescription(_id_0) {
  return $dialogsview_componentDescription_pick($$String_eq(_id_0, "opencode"), $$String_eq(_id_0, "node"), $$String_eq(_id_0, "xournal"));
}
function $dialogsview_componentHintNode(_parts_0) {
  return $view_viewEl("small", { $: "Con", head: $$view_attrClass("component-hint"), tail: { $: "Nil" } }, _parts_0);
}
function $dialogsview_componentNote(_desc_0, _hint_0, _show_0) {
  return $view_viewJoin({ $: "Con", head: $$view_viewWhen($$Bool_not($$String_is_empty(_desc_0)), $$view_viewText(_desc_0)), tail: { $: "Con", head: $$view_viewWhen($$Bool_and(_show_0, $$Bool_and($$Bool_not($$String_is_empty(_desc_0)), $$Bool_not($$String_is_empty(_hint_0)))), $$view_viewText(" ")), tail: { $: "Con", head: $$view_viewWhen($$Bool_and(_show_0, $$Bool_not($$String_is_empty(_hint_0))), $$view_viewText(_hint_0)), tail: { $: "Nil" } } } });
}
function $dialogsview_componentNoteNodes(_parts_0) {
  if (_parts_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _parts_0["head"];
    const _t_0 = _parts_0["tail"];
    return { $: "Con", head: $$dialogsview_componentHintNode({ $: "Con", head: _h_0, tail: _t_0 }), tail: { $: "Nil" } };
  }
}
function $dialogsview_componentActions(_link_0, _label_0, _action_0) {
  return $view_viewEl("div", { $: "Con", head: $$view_attrClass("component-actions"), tail: { $: "Nil" } }, $$view_viewJoin({ $: "Con", head: $$view_viewWhen($$Bool_not($$String_is_empty(_link_0)), $$dialogsview_componentLinkButton(_link_0, _label_0)), tail: { $: "Con", head: $$updatenotice_actionNodes(_action_0), tail: { $: "Nil" } } }));
}
function $dialogsview_componentAheadNode() {
  return $view_viewEl("span", { $: "Con", head: $$view_attrClass("component-ahead"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText($$updatenotice_aheadText()), tail: { $: "Nil" } });
}
function $dialogsview_componentHead(_label_0, _version_0, _state_0, _ahead_0) {
  return $view_viewEl("div", { $: "Con", head: $$view_attrClass("component-head"), tail: { $: "Nil" } }, $$view_viewJoin({ $: "Con", head: { $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("component-name"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText(_label_0), tail: { $: "Nil" } }), tail: { $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("component-version"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText($$dialogsview_componentVersionText(_version_0)), tail: { $: "Nil" } }), tail: { $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("component-dot"), tail: { $: "Con", head: $$view_attrData("state", $$dialogsview_componentDot(_state_0)), tail: { $: "Con", head: $$view_attrAria("hidden", "true"), tail: { $: "Nil" } } } }, { $: "Nil" }), tail: { $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("component-state"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText($$dialogsview_componentStateText(_state_0)), tail: { $: "Nil" } }), tail: { $: "Nil" } } } } }, tail: { $: "Con", head: $$view_viewWhen(_ahead_0, $$dialogsview_componentAheadNode()), tail: { $: "Nil" } } }));
}
function $dialogsview_componentRowNode(_r_0) {
  const _id_0 = _r_0["id"];
  const _label_0 = _r_0["label"];
  const _version_0 = _r_0["version"];
  const _state_0 = _r_0["state"];
  const _hint_0 = _r_0["hint"];
  const _link_0 = _r_0["link"];
  const _linkLabel_0 = _r_0["linkLabel"];
  const _action_0 = _r_0["action"];
  const _ahead_0 = _r_0["ahead"];
  const _run_0 = _r_0["run"];
  const _x_0 = $$Bool_not($$String_is_empty(_link_0));
  const _x_1 = $$updatenotice_hasAction(_action_0);
  return $view_viewEl("div", { $: "Con", head: $$view_attrClass("component-row"), tail: { $: "Con", head: $$view_attrData("id", _id_0), tail: { $: "Nil" } } }, $$view_viewJoin({ $: "Con", head: { $: "Con", head: $$view_viewEl("div", { $: "Con", head: $$view_attrClass("component-main"), tail: { $: "Nil" } }, $$view_viewJoin({ $: "Con", head: { $: "Con", head: $$dialogsview_componentHead(_label_0, _version_0, _state_0, _ahead_0), tail: { $: "Nil" } }, tail: { $: "Con", head: $$dialogsview_componentNoteNodes($$dialogsview_componentNote($$dialogsview_componentDescription(_id_0), _hint_0, $$dialogsview_componentShowsHint(_state_0))), tail: { $: "Nil" } } })), tail: { $: "Nil" } }, tail: { $: "Con", head: $$view_viewWhen(_x_0 || _x_1, $$dialogsview_componentActions(_link_0, _linkLabel_0, _action_0)), tail: { $: "Con", head: $$updatenotice_runNodes(_run_0), tail: { $: "Nil" } } } }));
}
function $dialogsview_componentRows_go(_rs_0) {
  if (_rs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _rs_0["head"];
    const _t_0 = _rs_0["tail"];
    return { $: "Con", head: $$dialogsview_componentRowNode(_h_0), tail: $$dialogsview_componentRows_go(_t_0) };
  }
}
function $dialogsview_componentRows(_rs_0) {
  return $dialogsview_componentRows_go(_rs_0);
}
function $dialogsview_courseList(_cs_0) {
  return { $: "Con", head: $$dialogsview_courseHead(), tail: $$dialogsview_courseRows(_cs_0) };
}
function $firstSection() {
  return "materias";
}
function $sectionIds() {
  return { $: "Con", head: "materias", tail: { $: "Con", head: "leitores", tail: { $: "Con", head: "abas", tail: { $: "Con", head: "mesa", tail: { $: "Con", head: "avisos", tail: { $: "Con", head: "pastas", tail: { $: "Nil" } } } } } } };
}
function $pickText(_hit_0, _found_0, _rest_0) {
  if (_hit_0) {
    return _found_0;
  } else {
    return _rest_0;
  }
}
function $sectionLabel(_id_0) {
  return $pickText($$String_eq(_id_0, "materias"), $$msg_msg("settings.sec.courses"), $$pickText($$String_eq(_id_0, "leitores"), $$msg_msg("settings.sec.readers"), $$pickText($$String_eq(_id_0, "abas"), $$msg_msg("settings.sec.tabs"), $$pickText($$String_eq(_id_0, "mesa"), $$msg_msg("settings.sec.features"), $$pickText($$String_eq(_id_0, "avisos"), $$msg_msg("settings.sec.appearance"), $$pickText($$String_eq(_id_0, "pastas"), $$msg_msg("settings.sec.folders"), ""))))));
}
function $isSection(_id_0) {
  const _x_0 = $$String_eq(_id_0, "avisos");
  const _x_1 = $$String_eq(_id_0, "pastas");
  const _x_2 = $$String_eq(_id_0, "mesa");
  const _x_3 = _x_0 || _x_1;
  const _x_4 = $$String_eq(_id_0, "abas");
  const _x_5 = _x_2 || _x_3;
  const _x_6 = $$String_eq(_id_0, "leitores");
  const _x_7 = _x_4 || _x_5;
  const _x_8 = $$String_eq(_id_0, "materias");
  const _x_9 = _x_6 || _x_7;
  return _x_8 || _x_9;
}
function $activeSection(_id_0) {
  return $pickText($$isSection(_id_0), _id_0, $$firstSection());
}
function $nextSection(_id_0) {
  return $pickText($$String_eq(_id_0, "materias"), "leitores", $$pickText($$String_eq(_id_0, "leitores"), "abas", $$pickText($$String_eq(_id_0, "abas"), "mesa", $$pickText($$String_eq(_id_0, "mesa"), "avisos", $$pickText($$String_eq(_id_0, "avisos"), "pastas", "materias")))));
}
function $prevSection(_id_0) {
  return $pickText($$String_eq(_id_0, "materias"), "pastas", $$pickText($$String_eq(_id_0, "leitores"), "materias", $$pickText($$String_eq(_id_0, "abas"), "leitores", $$pickText($$String_eq(_id_0, "mesa"), "abas", $$pickText($$String_eq(_id_0, "avisos"), "mesa", "avisos")))));
}
function $tabId(_id_0) {
  return "settings-tab-" + _id_0;
}
function $paneId(_id_0) {
  return "settings-sec-" + _id_0;
}
function $navButton(_active_0, _id_0) {
  return $view_viewEl("button", $$view_attrJoin({ $: "Con", head: { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_attrId($$tabId(_id_0)), tail: { $: "Con", head: $$view_attrClass("settings-tab"), tail: { $: "Con", head: $$view_attrData("sec", _id_0), tail: { $: "Con", head: $$view_attrAria("controls", $$paneId(_id_0)), tail: { $: "Con", head: $$view_attrOn("click", "SelectSection"), tail: { $: "Nil" } } } } } } }, tail: { $: "Con", head: $$view_attrWhen($$String_eq(_active_0, _id_0), $$view_attrAria("current", "page")), tail: { $: "Nil" } } }), { $: "Con", head: $$view_viewText($$sectionLabel(_id_0)), tail: { $: "Nil" } });
}
function $navButtons_go(_active_0, _ids_0) {
  if (_ids_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _ids_0["head"];
    const _t_0 = _ids_0["tail"];
    return { $: "Con", head: $$navButton(_active_0, _h_0), tail: $$navButtons_go(_active_0, _t_0) };
  }
}
function $navChildren(_active_0) {
  return $navButtons_go($$activeSection(_active_0), $$sectionIds());
}
function $footerHint(_id_0) {
  return $pickText($$String_eq($$activeSection(_id_0), "pastas"), $$msg_msg("settings.hint.paths"), "");
}
function $footerHintNode(_id_0) {
  return $view_viewText($$footerHint(_id_0));
}
function $busyHint() {
  return $msg_msg("settings.hint.busy");
}
function $saveBlocked(_busy_0, _dirty_0) {
  return $Bool_and(_busy_0, _dirty_0);
}
function $liveSection(_id_0) {
  return $String_eq($$activeSection(_id_0), "avisos");
}
function $showsSaveActions(_id_0, _dirty_0) {
  return $Bool_not($$Bool_and($$liveSection(_id_0), $$Bool_not(_dirty_0)));
}
function $footerHintFor(_id_0, _busy_0, _dirty_0) {
  return $pickText($$saveBlocked(_busy_0, _dirty_0), $$busyHint(), $$footerHint(_id_0));
}
function $footerHintForNode(_id_0, _busy_0, _dirty_0) {
  return $view_viewText($$footerHintFor(_id_0, _busy_0, _dirty_0));
}
function $missingFolderText() {
  return $msg_msg("settings.error.folder");
}
function $duplicateText() {
  return $msg_msg("settings.error.duplicate");
}
function $rowTouched(_name_0, _path_0) {
  return $Bool_not($$Bool_and($$String_is_empty($$String_trim(_name_0)), $$String_is_empty($$String_trim(_path_0))));
}
function $rowId(_id_0, _name_0, _path_0) {
  return $dialogsview_textOr($$String_trim(_id_0), $$dialogsview_textOr($$String_trim(_name_0), $$dialogsview_fileBase($$String_trim(_path_0))));
}
function $hasString(_x_0, _xs_0) {
  if (_xs_0.$ === "Nil") {
    return false;
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    const _x_1 = $$String_eq(_h_0, _x_0);
    const _x_2 = $$hasString(_x_0, _t_0);
    return _x_1 || _x_2;
  }
}
function $issue(_row_0, _field_0, _message_0) {
  return { $: "SettingsIssue", section: "materias", row: _row_0, field: _field_0, message: _message_0 };
}
function $rowIssues_dup(_row_0, _dup_0) {
  if (_dup_0) {
    return { $: "Con", head: $$issue(_row_0, "name", $$duplicateText()), tail: { $: "Nil" } };
  } else {
    return { $: "Nil" };
  }
}
function $rowIssues_folder(_noFolder_0, _row_0, _id_0, _seen_0) {
  if (_noFolder_0) {
    return { $: "Con", head: $$issue(_row_0, "path", $$missingFolderText()), tail: { $: "Nil" } };
  } else {
    return $rowIssues_dup(_row_0, $$hasString(_id_0, _seen_0));
  }
}
function $rowIssues_touched(_touched_0, _row_0, _id_0, _noFolder_0, _seen_0) {
  if (_touched_0) {
    return $rowIssues_folder(_noFolder_0, _row_0, _id_0, _seen_0);
  } else {
    return { $: "Nil" };
  }
}
function $seenAfter_keep(_keep_0, _id_0, _seen_0) {
  if (_keep_0) {
    return { $: "Con", head: _id_0, tail: _seen_0 };
  } else {
    return _seen_0;
  }
}
function $seenAfter(_touched_0, _noFolder_0, _id_0, _seen_0) {
  return $seenAfter_keep($$Bool_and(_touched_0, $$Bool_not(_noFolder_0)), _id_0, _seen_0);
}
function $settingsIssues_go(_rows_0, _i_0, _seen_0) {
  if (_rows_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _t_0 = _rows_0["head"];
    const _id_0 = _t_0["id"];
    const _name_0 = _t_0["name"];
    const _path_0 = _t_0["path"];
    const _t_1 = _rows_0["tail"];
    const _eff_0 = $$rowId(_id_0, _name_0, _path_0);
    const _touched_0 = $$rowTouched(_name_0, _path_0);
    const _noFolder_0 = $$String_is_empty($$String_trim(_path_0));
    return $List_append($$rowIssues_touched(_touched_0, _i_0, _eff_0, _noFolder_0, _seen_0), $$settingsIssues_go(_t_1, nat_chk(_i_0 + 1), $$seenAfter(_touched_0, _noFolder_0, _eff_0, _seen_0)));
  }
}
function $settingsIssues(_rows_0) {
  return $settingsIssues_go(_rows_0, 0, { $: "Nil" });
}
function $issueSection(_xs_0) {
  if (_xs_0.$ === "Nil") {
    return "";
  } else {
    const _t_0 = _xs_0["head"];
    const _section_0 = _t_0["section"];
    return _section_0;
  }
}
function $errorId(_id_0) {
  return "settings-error-" + _id_0;
}
function $errorNode(_id_0, _message_0) {
  return $view_viewEl("p", { $: "Con", head: $$view_attrId($$errorId(_id_0)), tail: { $: "Con", head: $$view_attrClass("cfg-error"), tail: { $: "Con", head: $$view_attr("role", "alert"), tail: { $: "Nil" } } } }, { $: "Con", head: $$view_viewText(_message_0), tail: { $: "Nil" } });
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
function $String_eq(_a_0, _b_0) {
  return $Cmp_is_eq($$String_order(_a_0, _b_0));
}
function $List_append(_xs_0, _ys_0) {
  if (_xs_0.$ === "Nil") {
    return _ys_0;
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return { $: "Con", head: _h_0, tail: $$List_append(_t_0, _ys_0) };
  }
}
function $List_concat(_xss_0) {
  if (_xss_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xss_0["head"];
    const _t_0 = _xss_0["tail"];
    return $List_append(_h_0, $$List_concat(_t_0));
  }
}
function $String_is_empty(_s_0) {
  if (_s_0 === "") {
    return true;
  } else {
    return false;
  }
}
function $view_viewMap_0(_xs_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return { $: "Con", head: $$view_viewText(_h_0), tail: $$view_viewMap_0(_t_0) };
  }
}
function $view_viewMapI_go_0(_xs_0, _i_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return { $: "Con", head: $$view_asTextI(_i_0, _h_0), tail: $$view_viewMapI_go_0(_t_0, nat_chk(_i_0 + 1)) };
  }
}
function $String_take(_s_0, _n_0) {
  if (_s_0 === "") {
    return "";
  } else {
    const _h_0 = _s_0.slice(0, char_len(_s_0));
    const _t_0 = _s_0.slice(char_len(_s_0));
    if (_n_0 == 0) {
      return "";
    } else {
      const _p_0 = _n_0 - 1;
      return _h_0 + $$String_take(_t_0, _p_0);
    }
  }
}
function $Nat_is_gt(_a_0, _b_0) {
  return $Cmp_is_gt(cmp_new(_a_0, _b_0));
}
function $String_trim(_s_0) {
  return $String_trim_end($$String_trim_start(_s_0));
}
function $Nat_show(_n_0) {
  const _m_0 = _n_0;
  return $Nat_show_fin(_m_0, "", $$Nat_show_put(nat_divmod(_m_0, 10)));
}
function $Bool_and(_a_0, _b_0) {
  if (!_a_0) {
    return false;
  } else {
    return _b_0;
  }
}
function $Nat_is_eq(_a_0, _b_0) {
  return $Cmp_is_eq(cmp_new(_a_0, _b_0));
}
function $List_length(_xs_0) {
  if (_xs_0.$ === "Nil") {
    return 0;
  } else {
    const _t_0 = _xs_0["tail"];
    return nat_chk($$List_length(_t_0) + 1);
  }
}
function $view_viewMap_1(_xs_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return { $: "Con", head: $$pdfnav_outlineRow(_h_0), tail: $$view_viewMap_1(_t_0) };
  }
}
function $Bool_not(_b_0) {
  if (!_b_0) {
    return true;
  } else {
    return false;
  }
}
function $List_last(_xs_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "None" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return { $: "Some", value: $$List_last_go(_t_0, _h_0) };
  }
}
function $String_split(_s_0, _sep_0) {
  if (_s_0 === "") {
    return { $: "Con", head: "", tail: { $: "Nil" } };
  } else {
    const _h_0 = _s_0.slice(0, char_len(_s_0));
    const _t_0 = _s_0.slice(char_len(_s_0));
    return $String_split_fin(_h_0, $$String_split(_t_0, _sep_0), $$Char_is_eq(_h_0, _sep_0));
  }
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
function $String_trim_end(_s_0) {
  return $String_reverse($$String_trim_start($$String_reverse(_s_0)));
}
function $String_trim_start($0, $1, $2) {
  let $pc = 0;
  for (;; )
    switch ($pc) {
      case 0: {
        const _s_0 = $0;
        if (_s_0 === "") {
          return "";
        } else {
          const _h_0 = _s_0.slice(0, char_len(_s_0));
          const _t_0 = _s_0.slice(char_len(_s_0));
          $0 = _t_0;
          $1 = _h_0;
          $2 = $$Char_is_space(_h_0);
          $pc = 1;
          continue;
        }
      }
      case 1: {
        const _t_0 = $0;
        const _h_0 = $1;
        const _space_0 = $2;
        if (!_space_0) {
          return _h_0 + _t_0;
        } else {
          $0 = _t_0;
          $pc = 0;
          continue;
        }
      }
    }
}
function $Nat_show_fin($0, $1, $2) {
  let $pc = 0;
  for (;; )
    switch ($pc) {
      case 0: {
        const _g_0 = $0;
        const _acc_0 = $1;
        const _dq_0 = $2;
        const _d_0 = _dq_0["fst"];
        const _t_0 = _dq_0["snd"];
        if (_t_0 == 0) {
          return _d_0 + _acc_0;
        } else {
          $0 = _g_0;
          $1 = _t_0;
          $2 = _d_0 + _acc_0;
          $pc = 1;
          continue;
        }
      }
      case 1: {
        const _f_0 = $0;
        const _n_0 = $1;
        const _acc_0 = $2;
        if (_f_0 == 0) {
          return _acc_0;
        } else {
          const _g_0 = _f_0 - 1;
          $0 = _g_0;
          $1 = _acc_0;
          $2 = $$Nat_show_put(nat_divmod(_n_0, 10));
          $pc = 0;
          continue;
        }
      }
    }
}
function $Nat_show_put(_qr_0) {
  const _q_0 = _qr_0["fst"];
  const _r_0 = _qr_0["snd"];
  const _x_0 = nat_chk(48 + _r_0);
  return { $: "Tuple", fst: char_new(_x_0 >>> 0), snd: _q_0 };
}
function $List_last_go($0, $1) {
  for (;; ) {
    {
      const _xs_0 = $0;
      const _last_0 = $1;
      if (_xs_0.$ === "Nil") {
        return _last_0;
      } else {
        const _h_0 = _xs_0["head"];
        const _t_0 = _xs_0["tail"];
        $0 = _t_0;
        $1 = _h_0;
        continue;
      }
    }
  }
}
function $String_split_fin(_c_0, _r_0, _cut_0) {
  if (!_cut_0) {
    return $String_split_push(_c_0, _r_0);
  } else {
    return { $: "Con", head: "", tail: _r_0 };
  }
}
function $Char_is_eq(_a_0, _b_0) {
  const _x_0 = char_code(_a_0);
  const _y_0 = char_code(_b_0);
  return _x_0 === _y_0;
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
function $Char_is_space(_c_0) {
  const _x_0 = char_code(_c_0);
  const _x_1 = _x_0 === 32;
  const _x_2 = $$Bool_and(_x_0 >= 9, _x_0 <= 13);
  return _x_1 || _x_2;
}
function $String_split_push(_c_0, _ps_0) {
  if (_ps_0.$ === "Nil") {
    return { $: "Con", head: _c_0 + "", tail: { $: "Nil" } };
  } else {
    const _h_0 = _ps_0["head"];
    const _t_0 = _ps_0["tail"];
    return { $: "Con", head: _c_0 + _h_0, tail: _t_0 };
  }
}
var $$msg_esc = $msg_esc;
var $$msg_mark = $msg_mark;
var $$msg_sep = $msg_sep;
var $$Char_to_u32 = $Char_to_u32;
var $$msg_escapeChar = $msg_escapeChar;
var $$String_reverse = $String_reverse;
var $$msg_escape = $msg_escape;
var $$msg_escapeParts = $msg_escapeParts;
var $$String_join = $String_join;
var $$view_attrGet_go = $view_attrGet_go;
var $$String_eq = $String_eq;
var $$view_boolStr = $view_boolStr;
var $$String_is_empty = $String_is_empty;
var $$view_classNext_on = $view_classNext_on;
var $$view_classValue = $view_classValue;
var $$Nat_is_gt = $Nat_is_gt;
var $$String_trim = $String_trim;
var $$pdfnav_maxName = $pdfnav_maxName;
var $$Nat_show = $Nat_show;
var $$pdfnav_pageLabel = $pdfnav_pageLabel;
var $$pdfnav_maxPath = $pdfnav_maxPath;
var $$pdfnav_fitName = $pdfnav_fitName;
var $$pdfnav_fitPath = $pdfnav_fitPath;
var $$pdfnav_pageFloor = $pdfnav_pageFloor;
var $$pdfnav_keepName_blank = $pdfnav_keepName_blank;
var $$pdfnav_keepBookmark_path = $pdfnav_keepBookmark_path;
var $$pdfnav_dropSame_go = $pdfnav_dropSame_go;
var $$pdfnav_sameBookmark = $pdfnav_sameBookmark;
var $$pdfnav_takeList_go = $pdfnav_takeList_go;
var $$pdfnav_maxBookmarks = $pdfnav_maxBookmarks;
var $$List_length = $List_length;
var $$view_attrClass = $view_attrClass;
var $$view_attrType = $view_attrType;
var $$view_classOn = $view_classOn;
var $$view_classes = $view_classes;
var $$view_attrData = $view_attrData;
var $$pdfnav_bookmarkTitle = $pdfnav_bookmarkTitle;
var $$view_attrTitle = $view_attrTitle;
var $$pdfnav_bookmarkAria = $pdfnav_bookmarkAria;
var $$view_attrAria = $view_attrAria;
var $$view_attrOn = $view_attrOn;
var $$pdfnav_bookmarkLabel = $pdfnav_bookmarkLabel;
var $$view_viewText = $view_viewText;
var $$view_viewEl = $view_viewEl;
var $$pdfnav_removeTitle = $pdfnav_removeTitle;
var $$pdfnav_removeAria = $pdfnav_removeAria;
var $$pdfnav_bookmarkRow = $pdfnav_bookmarkRow;
var $$pdfnav_bookmarkRows_go = $pdfnav_bookmarkRows_go;
var $$pdfnav_maxDepth = $pdfnav_maxDepth;
var $$pdfnav_clampDepth = $pdfnav_clampDepth;
var $$pdfnav_outlineDepth = $pdfnav_outlineDepth;
var $$pdfnav_outlineLabel = $pdfnav_outlineLabel;
var $$pdfnav_saveTitle = $pdfnav_saveTitle;
var $$pdfnav_saveLabel = $pdfnav_saveLabel;
var $$pdfnav_navEmpty = $pdfnav_navEmpty;
var $$view_viewWhen = $view_viewWhen;
var $$view_viewJoin = $view_viewJoin;
var $$Bool_not = $Bool_not;
var $$view_attr = $view_attr;
var $$view_attrWhen = $view_attrWhen;
var $$pdfnav_navButtonTitle = $pdfnav_navButtonTitle;
var $$view_attrJoin = $view_attrJoin;
var $$pdfnav_navSaveButton = $pdfnav_navSaveButton;
var $$pdfnav_favoritesTitle = $pdfnav_favoritesTitle;
var $$pdfnav_emptyBooks = $pdfnav_emptyBooks;
var $$pdfnav_favoritesEmpty = $pdfnav_favoritesEmpty;
var $$pdfnav_bookmarkRows = $pdfnav_bookmarkRows;
var $$pdfnav_navSection = $pdfnav_navSection;
var $$pdfnav_outlineTitle = $pdfnav_outlineTitle;
var $$pdfnav_emptyOutline = $pdfnav_emptyOutline;
var $$pdfnav_outlineEmpty = $pdfnav_outlineEmpty;
var $$pdfnav_outlineRows = $pdfnav_outlineRows;
var $$Bool_and = $Bool_and;
var $$updatenotice_isVer = $updatenotice_isVer;
var $$updatenotice_verNewer = $updatenotice_verNewer;
var $$updatenotice_ignoredCovers = $updatenotice_ignoredCovers;
var $$updatenotice_newerThanSeen = $updatenotice_newerThanSeen;
var $$updatenotice_targetVersion = $updatenotice_targetVersion;
var $$updatenotice_verMax = $updatenotice_verMax;
var $$updatenotice_seenAfterOpen = $updatenotice_seenAfterOpen;
var $$updatenotice_noticeText = $updatenotice_noticeText;
var $$updatenotice_aheadText = $updatenotice_aheadText;
var $$updatenotice_noticeIcon = $updatenotice_noticeIcon;
var $$updatenotice_noticeLineText = $updatenotice_noticeLineText;
var $$updatenotice_remindLabel = $updatenotice_remindLabel;
var $$updatenotice_noticeButton = $updatenotice_noticeButton;
var $$updatenotice_ignoreLabel = $updatenotice_ignoreLabel;
var $$updatenotice_noticeLineNode = $updatenotice_noticeLineNode;
var $$updatenotice_noticeLines = $updatenotice_noticeLines;
var $$updatenotice_showsNotice = $updatenotice_showsNotice;
var $$updatenotice_seeAboutLabel = $updatenotice_seeAboutLabel;
var $$updatenotice_seeAboutButton = $updatenotice_seeAboutButton;
var $$updatenotice_noticeLineFor = $updatenotice_noticeLineFor;
var $$updatenotice_noticeLinesFor = $updatenotice_noticeLinesFor;
var $$updatenotice_updateLabel = $updatenotice_updateLabel;
var $$updatenotice_waitHint = $updatenotice_waitHint;
var $$view_attrId = $view_attrId;
var $$updatenotice_waitShort = $updatenotice_waitShort;
var $$msg_msg1 = $msg_msg1;
var $$updatenotice_copyLabel = $updatenotice_copyLabel;
var $$updatenotice_askButton = $updatenotice_askButton;
var $$updatenotice_copyButton = $updatenotice_copyButton;
var $$updatenotice_commandNode = $updatenotice_commandNode;
var $$msg_msg = $msg_msg;
var $$updatenotice_willRunText = $updatenotice_willRunText;
var $$updatenotice_runLine = $updatenotice_runLine;
var $$updatenotice_cancelLabel = $updatenotice_cancelLabel;
var $$updatenotice_runButton = $updatenotice_runButton;
var $$updatenotice_runningText = $updatenotice_runningText;
var $$updatenotice_outputNode = $updatenotice_outputNode;
var $$updatenotice_donePhase = $updatenotice_donePhase;
var $$updatenotice_closeLabel = $updatenotice_closeLabel;
var $$updatenotice_confirmNodes = $updatenotice_confirmNodes;
var $$updatenotice_busyNodes = $updatenotice_busyNodes;
var $$updatenotice_doneNodes = $updatenotice_doneNodes;
var $$List_last = $List_last;
var $$String_split = $String_split;
var $$dialogsview_lastPart = $dialogsview_lastPart;
var $$dialogsview_optionNode = $dialogsview_optionNode;
var $$dialogsview_optionNodes_go = $dialogsview_optionNodes_go;
var $$dialogsview_labelAria = $dialogsview_labelAria;
var $$dialogsview_valueAttr = $dialogsview_valueAttr;
var $$dialogsview_hintAttrs = $dialogsview_hintAttrs;
var $$dialogsview_textareaKids = $dialogsview_textareaKids;
var $$dialogsview_optionNodes = $dialogsview_optionNodes;
var $$dialogsview_fieldControl = $dialogsview_fieldControl;
var $$dialogsview_piFields = $dialogsview_piFields;
var $$dialogsview_dialogOkLabel = $dialogsview_dialogOkLabel;
var $$dialogsview_endDayCancelLabel = $dialogsview_endDayCancelLabel;
var $$dialogsview_endDaySaveLabel = $dialogsview_endDaySaveLabel;
var $$dialogsview_endDayTitle = $dialogsview_endDayTitle;
var $$dialogsview_endDayLead = $dialogsview_endDayLead;
var $$dialogsview_endDayWhereLabel = $dialogsview_endDayWhereLabel;
var $$dialogsview_endDayField = $dialogsview_endDayField;
var $$dialogsview_endDayNextLabel = $dialogsview_endDayNextLabel;
var $$dialogsview_endDayActions = $dialogsview_endDayActions;
var $$pdfnav_bookmarkCancelLabel = $pdfnav_bookmarkCancelLabel;
var $$pdfnav_bookmarkSaveLabel = $pdfnav_bookmarkSaveLabel;
var $$pdfnav_bookmarkDialogTitle = $pdfnav_bookmarkDialogTitle;
var $$pdfnav_bookmarkNameLabel = $pdfnav_bookmarkNameLabel;
var $$dialogsview_bookmarkNameInput = $dialogsview_bookmarkNameInput;
var $$dialogsview_bookmarkActions = $dialogsview_bookmarkActions;
var $$dialogsview_fileBase = $dialogsview_fileBase;
var $$dialogsview_imageFallback = $dialogsview_imageFallback;
var $$dialogsview_imageTitle = $dialogsview_imageTitle;
var $$dialogsview_imageCopyLabel = $dialogsview_imageCopyLabel;
var $$dialogsview_imageOpenLabel = $dialogsview_imageOpenLabel;
var $$dialogsview_helpVersion = $dialogsview_helpVersion;
var $$dialogsview_aboutLead = $dialogsview_aboutLead;
var $$dialogsview_originLabel = $dialogsview_originLabel;
var $$dialogsview_originPath = $dialogsview_originPath;
var $$dialogsview_originPathNode = $dialogsview_originPathNode;
var $$view_viewWhenAll = $view_viewWhenAll;
var $$dialogsview_courseRow = $dialogsview_courseRow;
var $$dialogsview_courseRows_go = $dialogsview_courseRows_go;
var $$dialogsview_emptyCourse = $dialogsview_emptyCourse;
var $$dialogsview_updateNotesLabel = $dialogsview_updateNotesLabel;
var $$dialogsview_updateLogLabel = $dialogsview_updateLogLabel;
var $$dialogsview_updateApplyLabel = $dialogsview_updateApplyLabel;
var $$dialogsview_checkUpdateLabel = $dialogsview_checkUpdateLabel;
var $$dialogsview_updateIcon = $dialogsview_updateIcon;
var $$dialogsview_updateReadyText = $dialogsview_updateReadyText;
var $$dialogsview_updateLineNode = $dialogsview_updateLineNode;
var $$dialogsview_releaseNotesButton = $dialogsview_releaseNotesButton;
var $$dialogsview_applyUpdateButton = $dialogsview_applyUpdateButton;
var $$dialogsview_updateIdleText = $dialogsview_updateIdleText;
var $$dialogsview_checkUpdateButton = $dialogsview_checkUpdateButton;
var $$dialogsview_updateCheckingText = $dialogsview_updateCheckingText;
var $$dialogsview_updateNoneText = $dialogsview_updateNoneText;
var $$dialogsview_updateNoneRest = $dialogsview_updateNoneRest;
var $$dialogsview_updateLine2 = $dialogsview_updateLine2;
var $$dialogsview_updateReadyChildren = $dialogsview_updateReadyChildren;
var $$dialogsview_updateNotesNode = $dialogsview_updateNotesNode;
var $$msg_msg2 = $msg_msg2;
var $$dialogsview_updateFailedText = $dialogsview_updateFailedText;
var $$dialogsview_updateFailedRest = $dialogsview_updateFailedRest;
var $$dialogsview_updateRateLimitedText = $dialogsview_updateRateLimitedText;
var $$dialogsview_updateRateLimitedRest = $dialogsview_updateRateLimitedRest;
var $$dialogsview_updateOfflineText = $dialogsview_updateOfflineText;
var $$dialogsview_updateUnverifiableText = $dialogsview_updateUnverifiableText;
var $$dialogsview_updateLegacyOriginText = $dialogsview_updateLegacyOriginText;
var $$dialogsview_updateDirtyCloneText = $dialogsview_updateDirtyCloneText;
var $$dialogsview_updateApplyingText = $dialogsview_updateApplyingText;
var $$dialogsview_applyingUpdateButton = $dialogsview_applyingUpdateButton;
var $$dialogsview_updateAction = $dialogsview_updateAction;
var $$dialogsview_updateRestartButton = $dialogsview_updateRestartButton;
var $$dialogsview_updateDoneText = $dialogsview_updateDoneText;
var $$dialogsview_updateRecoveredText = $dialogsview_updateRecoveredText;
var $$dialogsview_updateLogButton = $dialogsview_updateLogButton;
var $$dialogsview_updateIncompleteText = $dialogsview_updateIncompleteText;
var $$dialogsview_nodeWarnText = $dialogsview_nodeWarnText;
var $$dialogsview_nodeTooOld = $dialogsview_nodeTooOld;
var $$dialogsview_componentLinkLabel = $dialogsview_componentLinkLabel;
var $$dialogsview_componentHintNode = $dialogsview_componentHintNode;
var $$dialogsview_componentLinkButton = $dialogsview_componentLinkButton;
var $$updatenotice_actionNodes = $updatenotice_actionNodes;
var $$dialogsview_componentVersionText = $dialogsview_componentVersionText;
var $$dialogsview_componentDot = $dialogsview_componentDot;
var $$dialogsview_componentStateText = $dialogsview_componentStateText;
var $$dialogsview_componentAheadNode = $dialogsview_componentAheadNode;
var $$dialogsview_componentHead = $dialogsview_componentHead;
var $$dialogsview_componentDescription = $dialogsview_componentDescription;
var $$dialogsview_componentShowsHint = $dialogsview_componentShowsHint;
var $$dialogsview_componentNote = $dialogsview_componentNote;
var $$dialogsview_componentNoteNodes = $dialogsview_componentNoteNodes;
var $$updatenotice_hasAction = $updatenotice_hasAction;
var $$dialogsview_componentActions = $dialogsview_componentActions;
var $$updatenotice_runNodes = $updatenotice_runNodes;
var $$dialogsview_componentRowNode = $dialogsview_componentRowNode;
var $$dialogsview_componentRows_go = $dialogsview_componentRows_go;
var $$dialogsview_courseHead = $dialogsview_courseHead;
var $$dialogsview_courseRows = $dialogsview_courseRows;
var $$pickText = $pickText;
var $$isSection = $isSection;
var $$firstSection = $firstSection;
var $$tabId = $tabId;
var $$paneId = $paneId;
var $$sectionLabel = $sectionLabel;
var $$navButton = $navButton;
var $$navButtons_go = $navButtons_go;
var $$activeSection = $activeSection;
var $$sectionIds = $sectionIds;
var $$footerHint = $footerHint;
var $$liveSection = $liveSection;
var $$saveBlocked = $saveBlocked;
var $$busyHint = $busyHint;
var $$footerHintFor = $footerHintFor;
var $$dialogsview_textOr = $dialogsview_textOr;
var $$hasString = $hasString;
var $$duplicateText = $duplicateText;
var $$issue = $issue;
var $$missingFolderText = $missingFolderText;
var $$rowId = $rowId;
var $$rowTouched = $rowTouched;
var $$rowIssues_touched = $rowIssues_touched;
var $$seenAfter = $seenAfter;
var $$settingsIssues_go = $settingsIssues_go;
var $$errorId = $errorId;
var $$String_order = $String_order;
var $$List_append = $List_append;
var $$List_concat = $List_concat;
var $$view_viewMap_0 = $view_viewMap_0;
var $$view_asTextI = $view_asTextI;
var $$view_viewMapI_go_0 = $view_viewMapI_go_0;
var $$String_take = $String_take;
var $$String_trim_start = $String_trim_start;
var $$Nat_show_put = $Nat_show_put;
var $$pdfnav_outlineRow = $pdfnav_outlineRow;
var $$view_viewMap_1 = $view_viewMap_1;
var $$List_last_go = $List_last_go;
var $$Char_is_eq = $Char_is_eq;
var $$String_join_go = $String_join_go;
var $$Char_is_space = $Char_is_space;
var settingsview_default = {
  "msg:mark": run_lib(() => str_out(run_loop($msg_mark())), 0),
  "msg:sep": run_lib(() => str_out(run_loop($msg_sep())), 0),
  "msg:esc": run_lib(() => str_out(run_loop($msg_esc())), 0),
  "msg:charStr": run_lib((a0) => str_out(run_loop($msg_charStr(str_in(a0)))), 1),
  "msg:escapeChar.go": run_lib((a0, a1) => str_out(run_loop($msg_escapeChar_go(str_in(a0), a1))), 2),
  "msg:escapeChar": run_lib((a0) => str_out(run_loop($msg_escapeChar(str_in(a0)))), 1),
  "msg:escapeGo": run_lib((a0, a1) => str_out(run_loop($msg_escapeGo(str_in(a0), str_in(a1)))), 2),
  "msg:escape": run_lib((a0) => str_out(run_loop($msg_escape(str_in(a0)))), 1),
  "msg:escapeParts": run_lib((a0) => run_loop($msg_escapeParts(a0)), 1),
  "msg:pack": run_lib((a0) => str_out(run_loop($msg_pack(a0))), 1),
  "msg:msg": run_lib((a0) => str_out(run_loop($msg_msg(str_in(a0)))), 1),
  "msg:msg1": run_lib((a0, a1, a2) => str_out(run_loop($msg_msg1(str_in(a0), str_in(a1), str_in(a2)))), 3),
  "msg:msg2": run_lib((a0, a1, a2, a3, a4) => str_out(run_loop($msg_msg2(str_in(a0), str_in(a1), str_in(a2), str_in(a3), str_in(a4)))), 5),
  "msg:msg3": run_lib((a0, a1, a2, a3, a4, a5, a6) => str_out(run_loop($msg_msg3(str_in(a0), str_in(a1), str_in(a2), str_in(a3), str_in(a4), str_in(a5), str_in(a6)))), 7),
  "msg:msg4": run_lib((a0, a1, a2, a3, a4, a5, a6, a7, a8) => str_out(run_loop($msg_msg4(str_in(a0), str_in(a1), str_in(a2), str_in(a3), str_in(a4), str_in(a5), str_in(a6), str_in(a7), str_in(a8)))), 9),
  "msg:isMsg": run_lib((a0) => run_loop($msg_isMsg(str_in(a0))), 1),
  "view:attr": run_lib((a0, a1) => run_loop($view_attr(str_in(a0), str_in(a1))), 2),
  "view:classOn": run_lib((a0, a1) => run_loop($view_classOn(str_in(a0), a1)), 2),
  "view:viewEl": run_lib((a0, a1, a2) => run_loop($view_viewEl(str_in(a0), a1, a2)), 3),
  "view:viewText": run_lib((a0) => run_loop($view_viewText(str_in(a0))), 1),
  "view:viewKey": run_lib((a0, a1, a2, a3) => run_loop($view_viewKey(str_in(a0), str_in(a1), a2, a3)), 4),
  "view:tagOf": run_lib((a0) => str_out(run_loop($view_tagOf(a0))), 1),
  "view:attrsOf": run_lib((a0) => run_loop($view_attrsOf(a0)), 1),
  "view:kidsOf": run_lib((a0) => run_loop($view_kidsOf(a0)), 1),
  "view:textOf": run_lib((a0) => str_out(run_loop($view_textOf(a0))), 1),
  "view:isText": run_lib((a0) => run_loop($view_isText(a0)), 1),
  "view:attrGet.choose": run_lib((a0, a1, a2) => run_loop($view_attrGet_choose(str_in(a0), a1, a2)), 3),
  "view:attrGet.go": run_lib((a0, a1) => run_loop($view_attrGet_go(a0, str_in(a1))), 2),
  "view:attrGet": run_lib((a0, a1) => run_loop($view_attrGet(a0, str_in(a1))), 2),
  "view:attrWhen": run_lib((a0, a1) => run_loop($view_attrWhen(a0, a1)), 2),
  "view:attrConcat": run_lib((a0, a1) => run_loop($view_attrConcat(a0, a1)), 2),
  "view:attrJoin": run_lib((a0) => run_loop($view_attrJoin(a0)), 1),
  "view:attrId": run_lib((a0) => run_loop($view_attrId(str_in(a0))), 1),
  "view:attrClass": run_lib((a0) => run_loop($view_attrClass(str_in(a0))), 1),
  "view:attrType": run_lib((a0) => run_loop($view_attrType(str_in(a0))), 1),
  "view:attrTitle": run_lib((a0) => run_loop($view_attrTitle(str_in(a0))), 1),
  "view:attrKey": run_lib((a0) => run_loop($view_attrKey(str_in(a0))), 1),
  "view:attrOn": run_lib((a0, a1) => run_loop($view_attrOn(str_in(a0), str_in(a1))), 2),
  "view:attrData": run_lib((a0, a1) => run_loop($view_attrData(str_in(a0), str_in(a1))), 2),
  "view:attrAria": run_lib((a0, a1) => run_loop($view_attrAria(str_in(a0), str_in(a1))), 2),
  "view:boolStr": run_lib((a0) => str_out(run_loop($view_boolStr(a0))), 1),
  "view:attrBool": run_lib((a0, a1) => run_loop($view_attrBool(str_in(a0), a1)), 2),
  "view:classAppend.empty": run_lib((a0, a1, a2) => str_out(run_loop($view_classAppend_empty(str_in(a0), str_in(a1), a2))), 3),
  "view:classAppend": run_lib((a0, a1) => str_out(run_loop($view_classAppend(str_in(a0), str_in(a1)))), 2),
  "view:classNext.emptyName": run_lib((a0, a1, a2) => str_out(run_loop($view_classNext_emptyName(str_in(a0), str_in(a1), a2))), 3),
  "view:classNext.on": run_lib((a0, a1, a2) => str_out(run_loop($view_classNext_on(str_in(a0), a1, str_in(a2)))), 3),
  "view:classValue.go": run_lib((a0, a1) => str_out(run_loop($view_classValue_go(a0, str_in(a1)))), 2),
  "view:classValue": run_lib((a0) => str_out(run_loop($view_classValue(a0))), 1),
  "view:classes": run_lib((a0) => run_loop($view_classes(a0)), 1),
  "view:viewWhen": run_lib((a0, a1) => run_loop($view_viewWhen(a0, a1)), 2),
  "view:viewWhenAll": run_lib((a0, a1) => run_loop($view_viewWhenAll(a0, a1)), 2),
  "view:viewConcat": run_lib((a0, a1) => run_loop($view_viewConcat(a0, a1)), 2),
  "view:viewJoin": run_lib((a0) => run_loop($view_viewJoin(a0)), 1),
  "view:viewMapText": run_lib((a0) => run_loop($view_viewMapText(a0)), 1),
  "view:asTextI": run_lib((a0, a1) => run_loop($view_asTextI(nat_in(a0), str_in(a1))), 2),
  "view:viewMapTextI.go": run_lib((a0, a1) => run_loop($view_viewMapTextI_go(a0, nat_in(a1))), 2),
  "view:viewMapTextI": run_lib((a0) => run_loop($view_viewMapTextI(a0)), 1),
  "pdfnav:maxName": run_lib(() => run_loop($pdfnav_maxName()), 0),
  "pdfnav:maxPath": run_lib(() => run_loop($pdfnav_maxPath()), 0),
  "pdfnav:maxBookmarks": run_lib(() => run_loop($pdfnav_maxBookmarks()), 0),
  "pdfnav:maxOutline": run_lib(() => run_loop($pdfnav_maxOutline()), 0),
  "pdfnav:maxDepth": run_lib(() => run_loop($pdfnav_maxDepth()), 0),
  "pdfnav:cutName.if": run_lib((a0, a1, a2) => str_out(run_loop($pdfnav_cutName_if(str_in(a0), nat_in(a1), a2))), 3),
  "pdfnav:cutName": run_lib((a0, a1) => str_out(run_loop($pdfnav_cutName(str_in(a0), nat_in(a1)))), 2),
  "pdfnav:fitName": run_lib((a0) => str_out(run_loop($pdfnav_fitName(str_in(a0)))), 1),
  "pdfnav:keepName.blank": run_lib((a0) => run_loop($pdfnav_keepName_blank(a0)), 1),
  "pdfnav:keepName": run_lib((a0) => run_loop($pdfnav_keepName(str_in(a0))), 1),
  "pdfnav:pageLabel": run_lib((a0) => str_out(run_loop($pdfnav_pageLabel(nat_in(a0)))), 1),
  "pdfnav:bookmarkLabel": run_lib((a0) => str_out(run_loop($pdfnav_bookmarkLabel(str_in(a0)))), 1),
  "pdfnav:bookmarkTitle": run_lib((a0, a1) => str_out(run_loop($pdfnav_bookmarkTitle(str_in(a0), nat_in(a1)))), 2),
  "pdfnav:bookmarkAria": run_lib((a0, a1) => str_out(run_loop($pdfnav_bookmarkAria(str_in(a0), nat_in(a1)))), 2),
  "pdfnav:removeLabel": run_lib(() => str_out(run_loop($pdfnav_removeLabel())), 0),
  "pdfnav:removeTitle": run_lib((a0) => str_out(run_loop($pdfnav_removeTitle(str_in(a0)))), 1),
  "pdfnav:removeAria": run_lib((a0) => str_out(run_loop($pdfnav_removeAria(str_in(a0)))), 1),
  "pdfnav:saveLabel": run_lib(() => str_out(run_loop($pdfnav_saveLabel())), 0),
  "pdfnav:saveTitle": run_lib(() => str_out(run_loop($pdfnav_saveTitle())), 0),
  "pdfnav:favoritesTitle": run_lib(() => str_out(run_loop($pdfnav_favoritesTitle())), 0),
  "pdfnav:favoritesEmpty": run_lib(() => str_out(run_loop($pdfnav_favoritesEmpty())), 0),
  "pdfnav:outlineTitle": run_lib(() => str_out(run_loop($pdfnav_outlineTitle())), 0),
  "pdfnav:outlineEmpty": run_lib(() => str_out(run_loop($pdfnav_outlineEmpty())), 0),
  "pdfnav:navButtonLabel": run_lib(() => str_out(run_loop($pdfnav_navButtonLabel())), 0),
  "pdfnav:navButtonTitle": run_lib(() => str_out(run_loop($pdfnav_navButtonTitle())), 0),
  "pdfnav:navAria": run_lib((a0) => str_out(run_loop($pdfnav_navAria(str_in(a0)))), 1),
  "pdfnav:navBackLabel": run_lib(() => str_out(run_loop($pdfnav_navBackLabel())), 0),
  "pdfnav:navBackTitle": run_lib(() => str_out(run_loop($pdfnav_navBackTitle())), 0),
  "pdfnav:navBackAria": run_lib((a0) => str_out(run_loop($pdfnav_navBackAria(str_in(a0)))), 1),
  "pdfnav:bookmarkDialogTitle": run_lib(() => str_out(run_loop($pdfnav_bookmarkDialogTitle())), 0),
  "pdfnav:bookmarkNameLabel": run_lib(() => str_out(run_loop($pdfnav_bookmarkNameLabel())), 0),
  "pdfnav:bookmarkDialogHint": run_lib((a0, a1) => str_out(run_loop($pdfnav_bookmarkDialogHint(str_in(a0), nat_in(a1)))), 2),
  "pdfnav:bookmarkSaveLabel": run_lib(() => str_out(run_loop($pdfnav_bookmarkSaveLabel())), 0),
  "pdfnav:bookmarkCancelLabel": run_lib(() => str_out(run_loop($pdfnav_bookmarkCancelLabel())), 0),
  "pdfnav:pageFloor.if": run_lib((a0, a1) => run_loop($pdfnav_pageFloor_if(nat_in(a0), a1)), 2),
  "pdfnav:pageFloor": run_lib((a0) => run_loop($pdfnav_pageFloor(nat_in(a0))), 1),
  "pdfnav:fitPath": run_lib((a0) => str_out(run_loop($pdfnav_fitPath(str_in(a0)))), 1),
  "pdfnav:newBookmark": run_lib((a0, a1, a2) => run_loop($pdfnav_newBookmark(str_in(a0), str_in(a1), nat_in(a2))), 3),
  "pdfnav:keepBookmark.path": run_lib((a0) => run_loop($pdfnav_keepBookmark_path(a0)), 1),
  "pdfnav:keepBookmark": run_lib((a0) => run_loop($pdfnav_keepBookmark(a0)), 1),
  "pdfnav:sameBookmark": run_lib((a0, a1) => run_loop($pdfnav_sameBookmark(a0, a1)), 2),
  "pdfnav:dropSame.head": run_lib((a0, a1, a2) => run_loop($pdfnav_dropSame_head(a0, a1, a2)), 3),
  "pdfnav:dropSame.go": run_lib((a0, a1) => run_loop($pdfnav_dropSame_go(a0, a1)), 2),
  "pdfnav:takeList.go": run_lib((a0, a1) => run_loop($pdfnav_takeList_go(a0, nat_in(a1))), 2),
  "pdfnav:addBookmark": run_lib((a0, a1) => run_loop($pdfnav_addBookmark(a0, a1)), 2),
  "pdfnav:removeBookmark": run_lib((a0, a1) => run_loop($pdfnav_removeBookmark(a0, a1)), 2),
  "pdfnav:emptyBooks": run_lib((a0) => run_loop($pdfnav_emptyBooks(a0)), 1),
  "pdfnav:emptyOutline": run_lib((a0) => run_loop($pdfnav_emptyOutline(a0)), 1),
  "pdfnav:bookmarkRow": run_lib((a0, a1, a2) => run_loop($pdfnav_bookmarkRow(nat_in(a0), a1, str_in(a2))), 3),
  "pdfnav:bookmarkRows.go": run_lib((a0, a1, a2) => run_loop($pdfnav_bookmarkRows_go(a0, str_in(a1), nat_in(a2))), 3),
  "pdfnav:bookmarkRows": run_lib((a0, a1) => run_loop($pdfnav_bookmarkRows(a0, str_in(a1))), 2),
  "pdfnav:clampDepth.if": run_lib((a0, a1) => run_loop($pdfnav_clampDepth_if(nat_in(a0), a1)), 2),
  "pdfnav:clampDepth": run_lib((a0) => run_loop($pdfnav_clampDepth(nat_in(a0))), 1),
  "pdfnav:outlineDepth": run_lib((a0) => str_out(run_loop($pdfnav_outlineDepth(nat_in(a0)))), 1),
  "pdfnav:outlineLabel": run_lib((a0, a1) => str_out(run_loop($pdfnav_outlineLabel(str_in(a0), nat_in(a1)))), 2),
  "pdfnav:outlineRow": run_lib((a0) => run_loop($pdfnav_outlineRow(a0)), 1),
  "pdfnav:outlineRows": run_lib((a0) => run_loop($pdfnav_outlineRows(a0)), 1),
  "pdfnav:navEmpty": run_lib((a0) => run_loop($pdfnav_navEmpty(str_in(a0))), 1),
  "pdfnav:navSaveButton": run_lib(() => run_loop($pdfnav_navSaveButton()), 0),
  "pdfnav:navSection": run_lib((a0, a1, a2, a3) => run_loop($pdfnav_navSection(str_in(a0), a1, str_in(a2), a3)), 4),
  "pdfnav:navPopover": run_lib((a0, a1, a2, a3) => run_loop($pdfnav_navPopover(a0, a1, a2, str_in(a3))), 4),
  "updatenotice:isVer": run_lib((a0) => run_loop($updatenotice_isVer(a0)), 1),
  "updatenotice:tripleNewer": run_lib((a0, a1, a2, a3, a4, a5) => run_loop($updatenotice_tripleNewer(a0, a1, a2, a3, a4, a5)), 6),
  "updatenotice:verNewer": run_lib((a0, a1) => run_loop($updatenotice_verNewer(a0, a1)), 2),
  "updatenotice:verPick": run_lib((a0, a1, a2) => run_loop($updatenotice_verPick(a0, a1, a2)), 3),
  "updatenotice:verMax": run_lib((a0, a1) => run_loop($updatenotice_verMax(a0, a1)), 2),
  "updatenotice:emptyMemory": run_lib(() => run_loop($updatenotice_emptyMemory()), 0),
  "updatenotice:ignoredCovers": run_lib((a0, a1) => run_loop($updatenotice_ignoredCovers(a0, a1)), 2),
  "updatenotice:newerThanSeen": run_lib((a0, a1) => run_loop($updatenotice_newerThanSeen(a0, a1)), 2),
  "updatenotice:targetVersion": run_lib((a0, a1, a2) => run_loop($updatenotice_targetVersion(a0, a1, a2)), 3),
  "updatenotice:noticeFrom": run_lib((a0, a1, a2, a3, a4) => run_loop($updatenotice_noticeFrom(a0, a1, a2, a3, a4)), 5),
  "updatenotice:noticeOf": run_lib((a0, a1, a2, a3, a4) => run_loop($updatenotice_noticeOf(a0, a1, a2, a3, a4)), 5),
  "updatenotice:seenAfterOpen": run_lib((a0, a1, a2) => run_loop($updatenotice_seenAfterOpen(a0, a1, a2)), 3),
  "updatenotice:afterOpen": run_lib((a0, a1, a2) => run_loop($updatenotice_afterOpen(a0, a1, a2)), 3),
  "updatenotice:afterPostpone": run_lib((a0, a1) => run_loop($updatenotice_afterPostpone(a0, a1)), 2),
  "updatenotice:afterIgnore": run_lib((a0, a1) => run_loop($updatenotice_afterIgnore(a0, a1)), 2),
  "updatenotice:noticeText": run_lib((a0, a1) => str_out(run_loop($updatenotice_noticeText(str_in(a0), str_in(a1)))), 2),
  "updatenotice:aheadText": run_lib(() => str_out(run_loop($updatenotice_aheadText())), 0),
  "updatenotice:offlineText": run_lib(() => str_out(run_loop($updatenotice_offlineText())), 0),
  "updatenotice:remindLabel": run_lib(() => str_out(run_loop($updatenotice_remindLabel())), 0),
  "updatenotice:ignoreLabel": run_lib(() => str_out(run_loop($updatenotice_ignoreLabel())), 0),
  "updatenotice:updateLabel": run_lib(() => str_out(run_loop($updatenotice_updateLabel())), 0),
  "updatenotice:copyLabel": run_lib(() => str_out(run_loop($updatenotice_copyLabel())), 0),
  "updatenotice:cancelLabel": run_lib(() => str_out(run_loop($updatenotice_cancelLabel())), 0),
  "updatenotice:closeLabel": run_lib(() => str_out(run_loop($updatenotice_closeLabel())), 0),
  "updatenotice:waitHint": run_lib(() => str_out(run_loop($updatenotice_waitHint())), 0),
  "updatenotice:waitShort": run_lib(() => str_out(run_loop($updatenotice_waitShort())), 0),
  "updatenotice:settingsTitle": run_lib((a0) => str_out(run_loop($updatenotice_settingsTitle(a0))), 1),
  "updatenotice:aheadWarning": run_lib((a0, a1) => str_out(run_loop($updatenotice_aheadWarning(str_in(a0), str_in(a1)))), 2),
  "updatenotice:runningText": run_lib(() => str_out(run_loop($updatenotice_runningText())), 0),
  "updatenotice:willRunText": run_lib(() => str_out(run_loop($updatenotice_willRunText())), 0),
  "updatenotice:relinkedText": run_lib(() => str_out(run_loop($updatenotice_relinkedText())), 0),
  "updatenotice:doneSentence.same": run_lib((a0, a1) => str_out(run_loop($updatenotice_doneSentence_same(str_in(a0), str_in(a1)))), 2),
  "updatenotice:doneSentence.changed": run_lib((a0, a1, a2) => str_out(run_loop($updatenotice_doneSentence_changed(str_in(a0), str_in(a1), a2))), 3),
  "updatenotice:doneSentence.improved": run_lib((a0, a1, a2, a3, a4) => str_out(run_loop($updatenotice_doneSentence_improved(str_in(a0), str_in(a1), str_in(a2), a3, a4))), 5),
  "updatenotice:doneSentence.known": run_lib((a0, a1, a2, a3, a4, a5) => str_out(run_loop($updatenotice_doneSentence_known(str_in(a0), str_in(a1), str_in(a2), a3, a4, a5))), 6),
  "updatenotice:doneSentence.ok": run_lib((a0, a1, a2, a3, a4, a5) => str_out(run_loop($updatenotice_doneSentence_ok(str_in(a0), a1, a2, str_in(a3), str_in(a4), a5))), 6),
  "updatenotice:doneSentence": run_lib((a0, a1, a2, a3, a4, a5, a6) => str_out(run_loop($updatenotice_doneSentence(str_in(a0), a1, a2, a3, str_in(a4), str_in(a5), a6))), 7),
  "updatenotice:noticeIcon": run_lib(() => run_loop($updatenotice_noticeIcon()), 0),
  "updatenotice:noticeButton": run_lib((a0, a1, a2) => run_loop($updatenotice_noticeButton(str_in(a0), str_in(a1), str_in(a2))), 3),
  "updatenotice:noticeLineText": run_lib((a0, a1, a2) => run_loop($updatenotice_noticeLineText(str_in(a0), str_in(a1), a2)), 3),
  "updatenotice:noticeLineBody": run_lib((a0, a1, a2, a3, a4) => run_loop($updatenotice_noticeLineBody(str_in(a0), str_in(a1), str_in(a2), a3, a4)), 5),
  "updatenotice:noticeLineNode": run_lib((a0) => run_loop($updatenotice_noticeLineNode(a0)), 1),
  "updatenotice:noticeLines": run_lib((a0) => run_loop($updatenotice_noticeLines(a0)), 1),
  "updatenotice:showsNotice": run_lib((a0) => run_loop($updatenotice_showsNotice(a0)), 1),
  "updatenotice:seesLine": run_lib((a0, a1) => run_loop($updatenotice_seesLine(a0, a1)), 2),
  "updatenotice:seeAboutLabel": run_lib(() => str_out(run_loop($updatenotice_seeAboutLabel())), 0),
  "updatenotice:seeAboutButton": run_lib((a0) => run_loop($updatenotice_seeAboutButton(str_in(a0))), 1),
  "updatenotice:noticeLineFor": run_lib((a0, a1) => run_loop($updatenotice_noticeLineFor(a0, a1)), 2),
  "updatenotice:noticeLinesFor": run_lib((a0, a1) => run_loop($updatenotice_noticeLinesFor(a0, a1)), 2),
  "updatenotice:hasAction": run_lib((a0) => run_loop($updatenotice_hasAction(a0)), 1),
  "updatenotice:askButton": run_lib((a0) => run_loop($updatenotice_askButton(str_in(a0))), 1),
  "updatenotice:waitNodes": run_lib(() => run_loop($updatenotice_waitNodes()), 0),
  "updatenotice:copyButton": run_lib((a0) => run_loop($updatenotice_copyButton(str_in(a0))), 1),
  "updatenotice:actionNodes": run_lib((a0) => run_loop($updatenotice_actionNodes(a0)), 1),
  "updatenotice:commandNode": run_lib((a0) => run_loop($updatenotice_commandNode(str_in(a0))), 1),
  "updatenotice:runLine": run_lib((a0, a1) => run_loop($updatenotice_runLine(str_in(a0), str_in(a1))), 2),
  "updatenotice:outputNode": run_lib((a0) => run_loop($updatenotice_outputNode(str_in(a0))), 1),
  "updatenotice:runButton": run_lib((a0, a1, a2) => run_loop($updatenotice_runButton(str_in(a0), str_in(a1), str_in(a2))), 3),
  "updatenotice:donePhase": run_lib((a0) => str_out(run_loop($updatenotice_donePhase(a0))), 1),
  "updatenotice:runPanel": run_lib((a0, a1) => run_loop($updatenotice_runPanel(str_in(a0), a1)), 2),
  "updatenotice:confirmNodes": run_lib((a0, a1) => run_loop($updatenotice_confirmNodes(str_in(a0), str_in(a1))), 2),
  "updatenotice:busyNodes": run_lib((a0, a1) => run_loop($updatenotice_busyNodes(str_in(a0), str_in(a1))), 2),
  "updatenotice:doneNodes": run_lib((a0, a1, a2) => run_loop($updatenotice_doneNodes(a0, str_in(a1), str_in(a2))), 3),
  "updatenotice:runNodes": run_lib((a0) => run_loop($updatenotice_runNodes(a0)), 1),
  "dialogsview:textOr.if": run_lib((a0, a1, a2) => str_out(run_loop($dialogsview_textOr_if(str_in(a0), str_in(a1), a2))), 3),
  "dialogsview:textOr": run_lib((a0, a1) => str_out(run_loop($dialogsview_textOr(str_in(a0), str_in(a1)))), 2),
  "dialogsview:lastPartFrom": run_lib((a0) => str_out(run_loop($dialogsview_lastPartFrom(a0))), 1),
  "dialogsview:lastPart": run_lib((a0) => str_out(run_loop($dialogsview_lastPart(a0))), 1),
  "dialogsview:fileBase": run_lib((a0) => str_out(run_loop($dialogsview_fileBase(str_in(a0)))), 1),
  "dialogsview:hintAttrs": run_lib((a0) => run_loop($dialogsview_hintAttrs(str_in(a0))), 1),
  "dialogsview:valueAttr": run_lib((a0) => run_loop($dialogsview_valueAttr(str_in(a0))), 1),
  "dialogsview:labelAria": run_lib((a0) => run_loop($dialogsview_labelAria(str_in(a0))), 1),
  "dialogsview:textareaKids.if": run_lib((a0, a1) => run_loop($dialogsview_textareaKids_if(str_in(a0), a1)), 2),
  "dialogsview:textareaKids": run_lib((a0) => run_loop($dialogsview_textareaKids(str_in(a0))), 1),
  "dialogsview:optionNode": run_lib((a0, a1) => run_loop($dialogsview_optionNode(str_in(a0), a1)), 2),
  "dialogsview:optionNodes.go": run_lib((a0, a1) => run_loop($dialogsview_optionNodes_go(str_in(a0), a1)), 2),
  "dialogsview:optionNodes": run_lib((a0, a1) => run_loop($dialogsview_optionNodes(str_in(a0), a1)), 2),
  "dialogsview:fieldControl": run_lib((a0) => run_loop($dialogsview_fieldControl(a0)), 1),
  "dialogsview:piFields": run_lib((a0) => run_loop($dialogsview_piFields(a0)), 1),
  "dialogsview:piTitle": run_lib((a0) => str_out(run_loop($dialogsview_piTitle(str_in(a0)))), 1),
  "dialogsview:piMessage": run_lib((a0) => str_out(run_loop($dialogsview_piMessage(str_in(a0)))), 1),
  "dialogsview:dialogOkLabel": run_lib((a0) => str_out(run_loop($dialogsview_dialogOkLabel(str_in(a0)))), 1),
  "dialogsview:piOkNode": run_lib((a0) => run_loop($dialogsview_piOkNode(str_in(a0))), 1),
  "dialogsview:endDayTitle": run_lib(() => str_out(run_loop($dialogsview_endDayTitle())), 0),
  "dialogsview:endDayLead": run_lib(() => str_out(run_loop($dialogsview_endDayLead())), 0),
  "dialogsview:endDayWhereLabel": run_lib(() => str_out(run_loop($dialogsview_endDayWhereLabel())), 0),
  "dialogsview:endDayNextLabel": run_lib(() => str_out(run_loop($dialogsview_endDayNextLabel())), 0),
  "dialogsview:endDayCancelLabel": run_lib(() => str_out(run_loop($dialogsview_endDayCancelLabel())), 0),
  "dialogsview:endDaySaveLabel": run_lib(() => str_out(run_loop($dialogsview_endDaySaveLabel())), 0),
  "dialogsview:endDayField": run_lib((a0, a1, a2) => run_loop($dialogsview_endDayField(str_in(a0), str_in(a1), str_in(a2))), 3),
  "dialogsview:endDayActions": run_lib(() => run_loop($dialogsview_endDayActions()), 0),
  "dialogsview:endDayChildren": run_lib((a0, a1) => run_loop($dialogsview_endDayChildren(str_in(a0), str_in(a1))), 2),
  "dialogsview:bookmarkNameInput": run_lib((a0) => run_loop($dialogsview_bookmarkNameInput(str_in(a0))), 1),
  "dialogsview:bookmarkActions": run_lib(() => run_loop($dialogsview_bookmarkActions()), 0),
  "dialogsview:bookmarkChildren": run_lib((a0, a1) => run_loop($dialogsview_bookmarkChildren(str_in(a0), str_in(a1))), 2),
  "dialogsview:imageFallback": run_lib(() => str_out(run_loop($dialogsview_imageFallback())), 0),
  "dialogsview:imageTitle": run_lib((a0) => str_out(run_loop($dialogsview_imageTitle(str_in(a0)))), 1),
  "dialogsview:imageTitleNode": run_lib((a0) => run_loop($dialogsview_imageTitleNode(str_in(a0))), 1),
  "dialogsview:imageCopyLabel": run_lib(() => str_out(run_loop($dialogsview_imageCopyLabel())), 0),
  "dialogsview:imageOpenLabel": run_lib(() => str_out(run_loop($dialogsview_imageOpenLabel())), 0),
  "dialogsview:imageActions": run_lib((a0) => run_loop($dialogsview_imageActions(a0)), 1),
  "dialogsview:helpVersion.if": run_lib((a0, a1) => str_out(run_loop($dialogsview_helpVersion_if(str_in(a0), a1))), 2),
  "dialogsview:helpVersion": run_lib((a0) => str_out(run_loop($dialogsview_helpVersion(str_in(a0)))), 1),
  "dialogsview:helpVersionNode": run_lib((a0) => run_loop($dialogsview_helpVersionNode(str_in(a0))), 1),
  "dialogsview:helpFlags": run_lib((a0, a1, a2, a3) => run_loop($dialogsview_helpFlags(a0, a1, a2, a3)), 4),
  "dialogsview:helpChrome": run_lib((a0, a1) => run_loop($dialogsview_helpChrome(str_in(a0), a1)), 2),
  "dialogsview:aboutLead.if": run_lib((a0, a1) => str_out(run_loop($dialogsview_aboutLead_if(str_in(a0), a1))), 2),
  "dialogsview:aboutLead": run_lib((a0) => str_out(run_loop($dialogsview_aboutLead(str_in(a0)))), 1),
  "dialogsview:aboutLeadNode": run_lib((a0) => run_loop($dialogsview_aboutLeadNode(str_in(a0))), 1),
  "dialogsview:originShown": run_lib((a0) => run_loop($dialogsview_originShown(a0)), 1),
  "dialogsview:originLabel": run_lib((a0) => str_out(run_loop($dialogsview_originLabel(a0))), 1),
  "dialogsview:originPath": run_lib((a0) => str_out(run_loop($dialogsview_originPath(a0))), 1),
  "dialogsview:originPathNode": run_lib((a0) => run_loop($dialogsview_originPathNode(str_in(a0))), 1),
  "dialogsview:originChildrenShown": run_lib((a0) => run_loop($dialogsview_originChildrenShown(a0)), 1),
  "dialogsview:originChildren": run_lib((a0) => run_loop($dialogsview_originChildren(a0)), 1),
  "dialogsview:emptyCourse": run_lib(() => run_loop($dialogsview_emptyCourse()), 0),
  "dialogsview:courseRow": run_lib((a0) => run_loop($dialogsview_courseRow(a0)), 1),
  "dialogsview:courseHead": run_lib(() => run_loop($dialogsview_courseHead()), 0),
  "dialogsview:courseRows.go": run_lib((a0) => run_loop($dialogsview_courseRows_go(a0)), 1),
  "dialogsview:courseRows": run_lib((a0) => run_loop($dialogsview_courseRows(a0)), 1),
  "dialogsview:updateMayRestart": run_lib((a0, a1) => run_loop($dialogsview_updateMayRestart(a0, a1)), 2),
  "dialogsview:checkUpdateLabel": run_lib(() => str_out(run_loop($dialogsview_checkUpdateLabel())), 0),
  "dialogsview:updateIdleText": run_lib(() => str_out(run_loop($dialogsview_updateIdleText())), 0),
  "dialogsview:updateCheckingText": run_lib(() => str_out(run_loop($dialogsview_updateCheckingText())), 0),
  "dialogsview:updateNoneText": run_lib(() => str_out(run_loop($dialogsview_updateNoneText())), 0),
  "dialogsview:updateNoneRest.if": run_lib((a0, a1, a2) => str_out(run_loop($dialogsview_updateNoneRest_if(str_in(a0), a1, str_in(a2)))), 3),
  "dialogsview:updateNoneRest": run_lib((a0, a1) => str_out(run_loop($dialogsview_updateNoneRest(str_in(a0), str_in(a1)))), 2),
  "dialogsview:updateFailedText": run_lib(() => str_out(run_loop($dialogsview_updateFailedText())), 0),
  "dialogsview:updateFailedRest": run_lib(() => str_out(run_loop($dialogsview_updateFailedRest())), 0),
  "dialogsview:updateRateLimitedText": run_lib(() => str_out(run_loop($dialogsview_updateRateLimitedText())), 0),
  "dialogsview:updateRateLimitedRest": run_lib((a0) => str_out(run_loop($dialogsview_updateRateLimitedRest(str_in(a0)))), 1),
  "dialogsview:updateOfflineText": run_lib(() => str_out(run_loop($dialogsview_updateOfflineText())), 0),
  "dialogsview:updateUnverifiableText": run_lib(() => str_out(run_loop($dialogsview_updateUnverifiableText())), 0),
  "dialogsview:updateLegacyOriginText": run_lib(() => str_out(run_loop($dialogsview_updateLegacyOriginText())), 0),
  "dialogsview:updateDirtyCloneText": run_lib((a0) => str_out(run_loop($dialogsview_updateDirtyCloneText(str_in(a0)))), 1),
  "dialogsview:updateReadyText": run_lib((a0) => str_out(run_loop($dialogsview_updateReadyText(str_in(a0)))), 1),
  "dialogsview:updateNotesLabel": run_lib(() => str_out(run_loop($dialogsview_updateNotesLabel())), 0),
  "dialogsview:updateApplyLabel": run_lib(() => str_out(run_loop($dialogsview_updateApplyLabel())), 0),
  "dialogsview:updateApplyingText": run_lib(() => str_out(run_loop($dialogsview_updateApplyingText())), 0),
  "dialogsview:updateDoneText": run_lib((a0) => str_out(run_loop($dialogsview_updateDoneText(str_in(a0)))), 1),
  "dialogsview:updateRecoveredText.if": run_lib((a0, a1, a2) => str_out(run_loop($dialogsview_updateRecoveredText_if(str_in(a0), str_in(a1), a2))), 3),
  "dialogsview:updateRecoveredText": run_lib((a0, a1) => str_out(run_loop($dialogsview_updateRecoveredText(str_in(a0), str_in(a1)))), 2),
  "dialogsview:updateIncompleteText.if": run_lib((a0, a1, a2) => str_out(run_loop($dialogsview_updateIncompleteText_if(str_in(a0), str_in(a1), a2))), 3),
  "dialogsview:updateIncompleteText": run_lib((a0, a1) => str_out(run_loop($dialogsview_updateIncompleteText(str_in(a0), str_in(a1)))), 2),
  "dialogsview:updateLogLabel": run_lib(() => str_out(run_loop($dialogsview_updateLogLabel())), 0),
  "dialogsview:updateIcon.if": run_lib((a0, a1, a2) => run_loop($dialogsview_updateIcon_if(str_in(a0), str_in(a1), a2)), 3),
  "dialogsview:updateIcon": run_lib((a0, a1) => run_loop($dialogsview_updateIcon(str_in(a0), str_in(a1))), 2),
  "dialogsview:updateLineNode": run_lib((a0) => run_loop($dialogsview_updateLineNode(str_in(a0))), 1),
  "dialogsview:updateLine2": run_lib((a0, a1) => run_loop($dialogsview_updateLine2(str_in(a0), str_in(a1))), 2),
  "dialogsview:releaseNotesButton": run_lib((a0) => run_loop($dialogsview_releaseNotesButton(str_in(a0))), 1),
  "dialogsview:updateLogButton": run_lib(() => run_loop($dialogsview_updateLogButton()), 0),
  "dialogsview:applyUpdateButton": run_lib(() => run_loop($dialogsview_applyUpdateButton()), 0),
  "dialogsview:applyingUpdateButton": run_lib(() => run_loop($dialogsview_applyingUpdateButton()), 0),
  "dialogsview:checkUpdateButton": run_lib(() => run_loop($dialogsview_checkUpdateButton()), 0),
  "dialogsview:updateReadyChildren": run_lib((a0, a1) => run_loop($dialogsview_updateReadyChildren(str_in(a0), str_in(a1))), 2),
  "dialogsview:updateNotesNode": run_lib((a0) => run_loop($dialogsview_updateNotesNode(str_in(a0))), 1),
  "dialogsview:updateAction": run_lib((a0, a1, a2, a3) => run_loop($dialogsview_updateAction(str_in(a0), str_in(a1), str_in(a2), str_in(a3))), 4),
  "dialogsview:updateRestartButton": run_lib(() => run_loop($dialogsview_updateRestartButton()), 0),
  "dialogsview:aboutUpdateChildren": run_lib((a0) => run_loop($dialogsview_aboutUpdateChildren(a0)), 1),
  "dialogsview:componentIds": run_lib(() => run_loop($dialogsview_componentIds()), 0),
  "dialogsview:componentStateText": run_lib((a0) => str_out(run_loop($dialogsview_componentStateText(a0))), 1),
  "dialogsview:componentVersionText": run_lib((a0) => str_out(run_loop($dialogsview_componentVersionText(str_in(a0)))), 1),
  "dialogsview:componentLinkLabel": run_lib((a0) => str_out(run_loop($dialogsview_componentLinkLabel(str_in(a0)))), 1),
  "dialogsview:nodeTooOld": run_lib((a0, a1) => run_loop($dialogsview_nodeTooOld(a0, a1)), 2),
  "dialogsview:nodeWarnText": run_lib(() => str_out(run_loop($dialogsview_nodeWarnText())), 0),
  "dialogsview:nodeState.if": run_lib((a0) => run_loop($dialogsview_nodeState_if(a0)), 1),
  "dialogsview:nodeState": run_lib((a0, a1) => run_loop($dialogsview_nodeState(a0, a1)), 2),
  "dialogsview:componentLinkButton": run_lib((a0, a1) => run_loop($dialogsview_componentLinkButton(str_in(a0), str_in(a1))), 2),
  "dialogsview:componentDot": run_lib((a0) => str_out(run_loop($dialogsview_componentDot(a0))), 1),
  "dialogsview:componentShowsHint": run_lib((a0) => run_loop($dialogsview_componentShowsHint(a0)), 1),
  "dialogsview:componentDescription.xournal": run_lib((a0) => str_out(run_loop($dialogsview_componentDescription_xournal(a0))), 1),
  "dialogsview:componentDescription.node": run_lib((a0, a1) => str_out(run_loop($dialogsview_componentDescription_node(a0, a1))), 2),
  "dialogsview:componentDescription.pick": run_lib((a0, a1, a2) => str_out(run_loop($dialogsview_componentDescription_pick(a0, a1, a2))), 3),
  "dialogsview:componentDescription": run_lib((a0) => str_out(run_loop($dialogsview_componentDescription(str_in(a0)))), 1),
  "dialogsview:componentHintNode": run_lib((a0) => run_loop($dialogsview_componentHintNode(a0)), 1),
  "dialogsview:componentNote": run_lib((a0, a1, a2) => run_loop($dialogsview_componentNote(str_in(a0), str_in(a1), a2)), 3),
  "dialogsview:componentNoteNodes": run_lib((a0) => run_loop($dialogsview_componentNoteNodes(a0)), 1),
  "dialogsview:componentActions": run_lib((a0, a1, a2) => run_loop($dialogsview_componentActions(str_in(a0), str_in(a1), a2)), 3),
  "dialogsview:componentAheadNode": run_lib(() => run_loop($dialogsview_componentAheadNode()), 0),
  "dialogsview:componentHead": run_lib((a0, a1, a2, a3) => run_loop($dialogsview_componentHead(str_in(a0), str_in(a1), a2, a3)), 4),
  "dialogsview:componentRowNode": run_lib((a0) => run_loop($dialogsview_componentRowNode(a0)), 1),
  "dialogsview:componentRows.go": run_lib((a0) => run_loop($dialogsview_componentRows_go(a0)), 1),
  "dialogsview:componentRows": run_lib((a0) => run_loop($dialogsview_componentRows(a0)), 1),
  "dialogsview:courseList": run_lib((a0) => run_loop($dialogsview_courseList(a0)), 1),
  firstSection: run_lib(() => str_out(run_loop($firstSection())), 0),
  sectionIds: run_lib(() => run_loop($sectionIds()), 0),
  pickText: run_lib((a0, a1, a2) => str_out(run_loop($pickText(a0, str_in(a1), str_in(a2)))), 3),
  sectionLabel: run_lib((a0) => str_out(run_loop($sectionLabel(str_in(a0)))), 1),
  isSection: run_lib((a0) => run_loop($isSection(str_in(a0))), 1),
  activeSection: run_lib((a0) => str_out(run_loop($activeSection(str_in(a0)))), 1),
  nextSection: run_lib((a0) => str_out(run_loop($nextSection(str_in(a0)))), 1),
  prevSection: run_lib((a0) => str_out(run_loop($prevSection(str_in(a0)))), 1),
  tabId: run_lib((a0) => str_out(run_loop($tabId(str_in(a0)))), 1),
  paneId: run_lib((a0) => str_out(run_loop($paneId(str_in(a0)))), 1),
  navButton: run_lib((a0, a1) => run_loop($navButton(str_in(a0), str_in(a1))), 2),
  "navButtons.go": run_lib((a0, a1) => run_loop($navButtons_go(str_in(a0), a1)), 2),
  navChildren: run_lib((a0) => run_loop($navChildren(str_in(a0))), 1),
  footerHint: run_lib((a0) => str_out(run_loop($footerHint(str_in(a0)))), 1),
  footerHintNode: run_lib((a0) => run_loop($footerHintNode(str_in(a0))), 1),
  busyHint: run_lib(() => str_out(run_loop($busyHint())), 0),
  saveBlocked: run_lib((a0, a1) => run_loop($saveBlocked(a0, a1)), 2),
  liveSection: run_lib((a0) => run_loop($liveSection(str_in(a0))), 1),
  showsSaveActions: run_lib((a0, a1) => run_loop($showsSaveActions(str_in(a0), a1)), 2),
  footerHintFor: run_lib((a0, a1, a2) => str_out(run_loop($footerHintFor(str_in(a0), a1, a2))), 3),
  footerHintForNode: run_lib((a0, a1, a2) => run_loop($footerHintForNode(str_in(a0), a1, a2)), 3),
  missingFolderText: run_lib(() => str_out(run_loop($missingFolderText())), 0),
  duplicateText: run_lib(() => str_out(run_loop($duplicateText())), 0),
  rowTouched: run_lib((a0, a1) => run_loop($rowTouched(str_in(a0), str_in(a1))), 2),
  rowId: run_lib((a0, a1, a2) => str_out(run_loop($rowId(str_in(a0), str_in(a1), str_in(a2)))), 3),
  hasString: run_lib((a0, a1) => run_loop($hasString(str_in(a0), a1)), 2),
  issue: run_lib((a0, a1, a2) => run_loop($issue(nat_in(a0), str_in(a1), str_in(a2))), 3),
  "rowIssues.dup": run_lib((a0, a1) => run_loop($rowIssues_dup(nat_in(a0), a1)), 2),
  "rowIssues.folder": run_lib((a0, a1, a2, a3) => run_loop($rowIssues_folder(a0, nat_in(a1), str_in(a2), a3)), 4),
  "rowIssues.touched": run_lib((a0, a1, a2, a3, a4) => run_loop($rowIssues_touched(a0, nat_in(a1), str_in(a2), a3, a4)), 5),
  "seenAfter.keep": run_lib((a0, a1, a2) => run_loop($seenAfter_keep(a0, str_in(a1), a2)), 3),
  seenAfter: run_lib((a0, a1, a2, a3) => run_loop($seenAfter(a0, a1, str_in(a2), a3)), 4),
  "settingsIssues.go": run_lib((a0, a1, a2) => run_loop($settingsIssues_go(a0, nat_in(a1), a2)), 3),
  settingsIssues: run_lib((a0) => run_loop($settingsIssues(a0)), 1),
  issueSection: run_lib((a0) => str_out(run_loop($issueSection(a0))), 1),
  errorId: run_lib((a0) => str_out(run_loop($errorId(str_in(a0)))), 1),
  errorNode: run_lib((a0, a1) => run_loop($errorNode(str_in(a0), str_in(a1))), 2)
};
export {
  settingsview_default as default
};
