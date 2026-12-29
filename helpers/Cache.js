// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-blue; icon-glyph: magic;

// Local JSON only. A failed refresh never changes the timestamp.
function entry(key) {
  if (!key) throw Error("Missing cache key")
  const fm = FileManager.local()
  const path = fm.joinPath(fm.documentsDirectory(), "cache-" + encodeURIComponent(key) + ".json")
  return jsonFile(path)
}

// Adapt existing local files without changing their on-disk schema.
function jsonFile(path, decode = data => data, encode = record => record) {
  const fm = FileManager.local()
  return {
    read() {
      try {
        if (!fm.fileExists(path)) return null
        const data = decode(JSON.parse(fm.readString(path)))
        return data && Number.isFinite(data.time) && "value" in data ? data : null
      } catch (_) { return null }
    },
    write(value) {
      if (value === undefined) throw Error("Missing cache value")
      fm.writeString(path, JSON.stringify(encode({ time: Date.now(), value })))
    },
    clear() { if (fm.fileExists(path)) fm.remove(path) },
    async get(ttlMs, load, allowStale = true) {
      const saved = this.read()
      const age = saved && Date.now() - saved.time
      if (saved && age >= 0 && age < ttlMs) return { value: saved.value, offline: false }
      let value
      try { value = await load(saved && saved.value) }
      catch (error) {
        if (saved && allowStale) return { value: saved.value, offline: true }
        throw error
      }
      try { this.write(value) }
      catch (_) { console.warn("Cache write failed") }
      return { value, offline: false }
    }
  }
}
module.exports = { entry, jsonFile }
