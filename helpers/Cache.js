// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-blue; icon-glyph: magic;

// Local JSON only. A failed refresh never changes the timestamp.
function entry(key) {
  if (!key) throw Error("Missing cache key")
  const fm = FileManager.local()
  const path = fm.joinPath(fm.documentsDirectory(), "cache-" + encodeURIComponent(key) + ".json")
  return {
    read() {
      try {
        if (!fm.fileExists(path)) return null
        const data = JSON.parse(fm.readString(path))
        return Number.isFinite(data.time) && "value" in data ? data : null
      } catch (_) { return null }
    },
    write(value) {
      if (value === undefined) throw Error("Missing cache value")
      fm.writeString(path, JSON.stringify({ time: Date.now(), value }))
    },
    clear() { if (fm.fileExists(path)) fm.remove(path) },
    async get(ttlMs, load, allowStale = true) {
      const saved = this.read()
      const age = saved && Date.now() - saved.time
      if (saved && age >= 0 && age < ttlMs) return { value: saved.value, offline: false }
      let value
      try { value = await load() }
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
module.exports = { entry }
