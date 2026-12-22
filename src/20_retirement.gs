// ── RETIREMENT PLANNER: saved scenarios ──────────────────────
// The planner's maths runs in the app (js/retire.js); the sheet only keeps named sets of inputs so they are on
// every device. Inputs are stored as JSON text, limited to the planner's own fields (numbers, plus how
// "invested assets" and the provident fund are set: from the app or typed).
var RETIRE_FIELDS = ["age", "retireAge", "lifeAge", "spend", "income", "inflation", "assets", "pf", "saving", "saveUp", "retPre", "retPost"];

function retireInputs(raw) {
  var o = {}, src = raw && typeof raw === "object" ? raw : {};
  RETIRE_FIELDS.forEach(function(k) {
    var v = parseFloat(src[k]);
    if (isFinite(v)) o[k] = v;
  });
  o.assetsFromApp = src.assetsFromApp === true || src.assetsFromApp === "true";
  o.pfFromApp = src.pfFromApp === true || src.pfFromApp === "true";        // older scenarios: typed
  return o;
}

function getRetirementScenarios() {
  var list = sheetToRows(getSheet(SHEET.RETIREMENT), function(d, ri) {
    var inputs = {};
    try { inputs = retireInputs(JSON.parse(String(d[2] || "{}"))); } catch (e) { inputs = retireInputs({}); }
    return { rowIndex: ri, id: String(d[0] || ""), name: String(d[1] || ""), inputs: inputs, savedAt: String(d[3] || "") };
  }).filter(function(s){ return s.id; });
  list.sort(function(a, b){ return b.savedAt.localeCompare(a.savedAt); });
  return { ok: true, scenarios: list };
}

// Add, or replace the scenario with the same Id (saving again under a loaded scenario's Id updates it)
function saveRetirementScenario(p) {
  var name = String(p.name || "").trim().slice(0, 60);
  if (!name) return jsonResponse({ ok: false, error: "Give the scenario a name" });
  var inputs = retireInputs(p.inputs);
  if (!(inputs.retireAge > inputs.age) || !(inputs.lifeAge > inputs.retireAge)) return jsonResponse({ ok: false, error: "Check the ages: now < retire < plan until" });
  var sh = getSheet(SHEET.RETIREMENT), id = String(p.id || "") || newId("R"), savedAt = new Date().toISOString();
  var vals = [[id, name, JSON.stringify(inputs), savedAt]];
  var row = p.id ? resolveRow(SHEET.RETIREMENT, { id: id, rowIndex: p.rowIndex }) : 0;
  if (!row) row = sh.getLastRow() + 1;
  sh.getRange(row, 1, 1, 4).setNumberFormat("@");
  sh.getRange(row, 1, 1, 4).setValues(vals);
  return jsonResponse({ ok: true, id: id, savedAt: savedAt });
}

function deleteRetirementScenario(p) {
  var row = resolveRow(SHEET.RETIREMENT, p);
  if (!row) return staleResponse();
  getSheet(SHEET.RETIREMENT).deleteRow(row);
  return jsonResponse({ ok: true });
}
