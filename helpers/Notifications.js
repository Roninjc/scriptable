// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-blue; icon-glyph: magic;

const scheduling = new Set()
async function once(thread, fields) {
  if (scheduling.has(thread)) return false
  scheduling.add(thread)
  try { return await schedule(thread, fields) }
  finally { scheduling.delete(thread) }
}

async function schedule(thread, { title, body, sound }) {
  if (!thread) throw Error("Missing notification thread")
  const existing = (await Notification.allPending()).concat(await Notification.allDelivered())
  if (existing.some(item => item.threadIdentifier === thread)) return false
  const note = new Notification()
  note.threadIdentifier = thread
  note.title = title
  note.body = body
  if (sound) note.sound = sound
  await note.schedule()
  return true
}
module.exports = { once }
