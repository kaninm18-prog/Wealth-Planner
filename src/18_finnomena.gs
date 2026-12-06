// ── Fund NAV from Finnomena (before the Thai SEC) ────────────
// The SEC's open data runs about 9–10 days behind (Arm's live run on 5 Dec 2026 got NAVs of 25–26 Nov);
// Finnomena's public fund data had every fund's NAV of the last business day (live test, 6 Dec 2026).
// It is unofficial (the JSON behind finnomena.com, as used by github.com/jwitmann/finnomena-go v1.2.5), so it may
// change or block scripts: refreshPrices then falls back to the SEC (src/16_sec_nav.gs). No key is needed.
//   GET /fn3/api/fund/v2/public/funds              → { status, data: [{ fund_id, short_code, … }] }  (about 2.5 MB)
//   GET /fn3/api/fund/v2/public/funds/<id>/latest  → { status, data: { fund_id, short_code, date, value (NAV) } }
// Each fund's Finnomena id is looked up once and kept in the Script Property FN_FUND_IDS ({ "<symbol>": "<fund_id>" }),
// so the big list is only downloaded when a fund is new. Delete that property to look them up again.
var FN_API = "https://www.finnomena.com/fn3/api/fund/v2/public/";
var FN_IDS = "FN_FUND_IDS";

function fnCode(s) { return String(s === null || s === undefined ? "" : s).toUpperCase().replace(/\s+/g, ""); }

// GET every url at once → [{ code, body, error }]. `raw` (optional, for testPriceSources) collects what came back.
function fnGetAll(urls, raw, label) {
  var res;
  try {
    res = UrlFetchApp.fetchAll(urls.map(function(u) {
      return { url: u, method: "get", headers: { "Accept": "application/json" }, muteHttpExceptions: true };
    }));
  } catch (e) {
    return urls.map(function(){ return { error: "Finnomena not reachable" }; });
  }
  return res.map(function(r, i) {
    var code = r.getResponseCode(), text = String(r.getContentText() || "");
    if (raw) raw.push((label ? label[i] + ": " : "") + "GET " + urls[i].replace(FN_API, "") + " → " + code +
      (text.length > 2000 ? " (" + text.length + " bytes)" : (text ? " " + text.slice(0, 300) : "")));
    if (code !== 200) return { code: code, error: "Finnomena answered " + code };
    try { return { code: code, body: JSON.parse(text) }; }
    catch (e) { return { code: code, error: "unexpected answer from Finnomena" }; }
  });
}

// { <symbol>: { price, date } or { error } }. Symbols are the fund codes from secSymbol(); prices are THB per unit.
function finnomenaQuotes(syms, raw) {
  var out = {};
  if (!syms.length) return out;
  var props = PropertiesService.getScriptProperties(), ids = {};
  try { ids = JSON.parse(props.getProperty(FN_IDS) || "{}") || {}; } catch (e) { ids = {}; }
  var changed = false;
  // 1) funds without a known id: one download of the fund list
  var need = syms.filter(function(s){ return !ids[s]; });
  if (need.length) {
    var list = fnGetAll([FN_API + "funds"], raw, ["fund list"])[0];
    var items = list.body && Array.isArray(list.body.data) ? list.body.data : null;
    need.forEach(function(s) {
      if (!items) { out[s] = { error: list.error || "unexpected answer from Finnomena" }; return; }
      var hit = items.filter(function(f){ return fnCode(f.short_code) === fnCode(s); })[0];
      if (hit && hit.fund_id) { ids[s] = String(hit.fund_id); changed = true; }
      else out[s] = { error: "not on Finnomena" };
    });
  }
  // 2) the latest NAV of each fund (all at once)
  var ask = syms.filter(function(s){ return !out[s] && ids[s]; });
  var ans = fnGetAll(ask.map(function(s){ return FN_API + "funds/" + encodeURIComponent(ids[s]) + "/latest"; }), raw, ask);
  ask.forEach(function(s, i) {
    var a = ans[i], d = a.body && a.body.data;
    if (a.code === 404) { delete ids[s]; changed = true; }          // the id has gone: look it up again next time
    if (a.error) { out[s] = { error: a.error }; return; }
    var val = d ? toFloat(d.value) : 0, date = d && d.date ? String(d.date).slice(0, 10) : "";
    out[s] = val > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date) ? { price: val, date: date } : { error: "no NAV from Finnomena" };
  });
  if (changed) props.setProperty(FN_IDS, JSON.stringify(ids));
  return out;
}
