// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-blue; icon-glyph: magic;

function settings(namespace) {
  if (!namespace) throw Error("Missing settings namespace")
  const file = importModule("Cache").entry("settings:" + namespace)
  return {
    read(defaults = {}) {
      const saved = file.read()
      return Object.assign({}, defaults, saved && saved.value)
    },
    save(values) { file.write(values) }
  }
}

// Exact names preserve existing Keychain entries such as haos.
const secret = {
  get: key => Keychain.contains(key) ? Keychain.get(key) : null,
  set: (key, value) => Keychain.set(key, value),
  remove(key) { if (Keychain.contains(key)) Keychain.remove(key) }
}
module.exports = { settings, secret }
