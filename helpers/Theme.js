// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-blue; icon-glyph: magic;

function color(light, dark) {
  return Color.dynamic(new Color(light), new Color(dark))
}
function palette() {
  return {
    text: color("#111111", "#FFFFFF"),
    background: color("#FFFFFF", "#222222"),
    accent: color("#0066CC", "#64B5FF")
  }
}
module.exports = { color, palette }
