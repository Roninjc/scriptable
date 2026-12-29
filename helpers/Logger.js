// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-blue; icon-glyph: magic;

function logger(scope, debug = false) {
  function log(level, message) {
    const text = String(message).replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
    console[level]("[" + scope + "] " + text)
  }
  return {
    debug(message) { if (debug) log("log", message) },
    info: message => log("log", message),
    warn: message => log("warn", message),
    error: message => log("error", message)
  }
}
module.exports = { logger }
