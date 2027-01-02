// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: yellow; icon-glyph: code;

// See README for the Shortcuts triggers. All times are local.
const nightStart = 21
const calendarName = "On-Call"
const title = "Jesus On-Call"

function atNine(date, days = 0) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 9)
}

function shifts(events) {
  return events.filter(e => e.isAllDay && e.title.includes(title)).map(e => {
    const start = atNine(e.startDate)
    // Friday through Thursday inclusive comprises seven local calendar days.
    return { start: +start, end: +atNine(start, 7) }
  }).sort((a,b) => a.start - b.start)
}

function decide(now, ranges, trigger, currentFocusMode) {
  const active = ranges.find(r => r.start <= now && now < r.end)
  const next = ranges.find(r => r.start > now)
  const night = now.getHours() >= nightStart || now.getHours() < 9
  const ended = ranges.some(r => r.end === +atNine(now) && now >= r.end)
  const result = {
    action: "no_action", mode: null, message: "",
    status: active ? "active" : ended ? "recovery" : "off",
    until: active ? new Date(active.end).toISOString() : null,
    next: next ? new Date(next.start).toISOString() : null
  }
  let mode
  if (active && (trigger === "bedtime" || (trigger === "charger" && night))) {
    mode = "Trabajo"
  } else if (!active && ended && trigger === "handover" && now.getHours() === 9) {
    mode = "No molestar"
  }
  if (mode && mode !== currentFocusMode) {
    result.action = "activate_mode"
    result.mode = mode
    result.message = "Activar " + mode
  }
  if (trigger === "reminder" && next?.start === +atNine(now, 1)) {
    result.message = "Mañana a las 9:00 empieza tu guardia."
  }
  return result
}

// Shortcuts applies the requested change after this script returns.
function updateSession(fm, path, now, trigger, current, result) {
  if (result.action === "activate_mode" && result.mode === "Trabajo") {
    fm.writeString(path, String(+now))
  } else if (trigger === "unplug" || result.mode === "No molestar") {
    if (!fm.fileExists(path)) return
    const age = now - Number(fm.readString(path))
    fm.remove(path)
    if (trigger === "unplug" && current === "Trabajo" && age >= 0 && age < 86400000) {
      result.action = "deactivate_mode"
      result.mode = "Trabajo"
      result.message = "Desactivar Trabajo"
    }
  }
}

async function notify(body) {
  const n = new Notification()
  n.title = "Guardia"
  n.body = body
  await n.schedule()
}

function dateLabel(iso) {
  return new Date(iso).toLocaleDateString("es-ES", { weekday:"short", day:"numeric", month:"short" })
}

async function widget(result) {
  const w = new ListWidget()
  w.backgroundColor = new Color("#102237")
  function line(value, size, color = "#ffffff") {
    const t = w.addText(value)
    t.font = Font.boldSystemFont(size)
    t.textColor = new Color(color)
    t.minimumScaleFactor = 0.7
  }
  const active = result.status === "active"
  line("ON CALL", 12, active ? "#64ecc0" : "#99caff")
  w.addSpacer()
  line(({active:"De guardia", recovery:"Día libre", off:"Sin guardia", unknown:"Sin datos"})[result.status], 21)
  w.addSpacer(6)
  if (active) line("Hasta " + dateLabel(result.until) + " · 9:00", 13)
  else if (result.next) line("Próxima " + dateLabel(result.next), 13)
  if (result.warning) line("Revisar calendario", 11, "#ffc878")
  w.refreshAfterDate = new Date(Date.now() + 15 * 60000)
  if (config.runsInWidget) Script.setWidget(w)
  else await w.presentSmall()
}

async function main() {
  const now = new Date()
  const fm = FileManager.local()
  const path = fm.joinPath(fm.documentsDirectory(), "oncall-last.json")
  const preview = config.runsInWidget || (config.runsInApp && !args.shortcutParameter)
  const { trigger, currentFocusMode } = preview ? {} : args.shortcutParameter || {}
  let ranges, warning
  try {
    const calendar = (await Calendar.forEvents()).find(c => c.title === calendarName)
    if (!calendar) throw Error("Calendario no encontrado")
    ranges = shifts(await CalendarEvent.between(atNine(now,-9), atNine(now,90), [calendar]))
    try { fm.writeString(path, JSON.stringify({at:+now, ranges})) }
    catch (error) { console.log(String(error)) }
  } catch (error) {
    console.log(String(error))
    warning = "No se pudo consultar el calendario. Comprueba la guardia y la concentración."
    ranges = []
    try {
      const saved = JSON.parse(fm.readString(path))
      if (saved.at <= now && now - saved.at < 86400000) {
        ranges = saved.ranges.filter(r => r.start <= now && now < r.end)
      }
    } catch (_) {}
  }
  const result = decide(now, ranges, trigger, currentFocusMode)
  if (warning) {
    result.warning = warning
    if (!ranges.length) result.status = "unknown"
  }
  if (preview) return widget(result)
  try {
    updateSession(fm, fm.joinPath(fm.documentsDirectory(), "oncall-work.txt"),
      now, trigger, currentFocusMode, result)
  } catch (error) {
    console.log(String(error))
    warning = "No se pudo guardar o leer la sesión. Comprueba Trabajo al desconectar."
    result.warning = warning
  }
  Script.setShortcutOutput(result)
  if (warning) await notify(warning)
  if (trigger === "reminder" && result.message) await notify(result.message)
  if (trigger === "check" && result.status === "active") {
    const level = Device.batteryLevel()
    if (level >= 0 && level < 0.25 && !Device.isCharging()) {
      await notify("Guardia activa. Batería al " + Math.round(level*100) + " % sin cargar.")
    }
  }
}

await main()
Script.complete()
