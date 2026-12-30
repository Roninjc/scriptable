// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: teal; icon-glyph: home;

const secret = importModule("Settings").secret
const key = "home.status.entities"
const cache = importModule("Cache").entry("home-status")
const { color } = importModule("Theme")
const small = config.widgetFamily === "small"
const large = config.widgetFamily === "large"
const widget = new ListWidget()
await importModule("SetWidgetBackground").setWidgetBackground(widget)
widget.setPadding(14, 14, 14, 14)
widget.refreshAfterDate = new Date(Date.now() + 900000)

function parse(raw) {
  const ids = JSON.parse(raw)
  if (!/^https:\/\/[a-z0-9.-]+(:[0-9]+)?$/i.test(ids.base)) throw Error()
  for (const [field, length] of Object.entries({security:3, climate:4, lights:0, batteries:0})) {
    const group = ids[field]
    if (!Array.isArray(group) || !group.length || (length && group.length !== length) ||
        new Set(group).size !== group.length || !group.every(id => typeof id === "string" && /^[a-z_]+\.[a-z0-9_]+$/.test(id))) throw Error()
  }
  return ids
}

async function setup() {
  const alert = new Alert()
  alert.title = "Home Status"
  alert.message = "Pega la configuración JSON de entidades. Se guarda en el llavero."
  alert.addTextField("JSON", secret.get(key) || "")
  alert.addAction("Guardar")
  alert.addCancelAction("Cancelar")
  if (await alert.presentAlert() !== 0) return
  const raw = alert.textFieldValue(0)
  try {
    parse(raw)
    cache.clear()
    secret.set(key, raw)
  } catch {
    const error = new Alert()
    error.title = "No se pudo guardar. Revisa la configuración."
    error.addAction("Cerrar")
    await error.presentAlert()
  }
}

async function snapshot(ids) {
  const states = await importModule("HomeAssistant").client(ids.base).states()
  const map = new Map(states.map(s => [s.entity_id, s]))
  const read = id => map.get(id)?.state
  const binary = id => ["on","off"].includes(read(id)) ? read(id) : null
  const numeric = id => {
    const value = read(id)
    return typeof value === "string" && value.trim() && Number.isFinite(Number(value)) ? Number(value) : null
  }
  const [lock, door, balcony] = ids.security
  const bolt = read(lock)
  return {
    at: Date.now(), lock: ["locked","unlocked","jammed"].includes(bolt) ? bolt : null,
    door: binary(door), since: Date.parse(map.get(door)?.last_changed) || null,
    balcony: binary(balcony), climate: ids.climate.map(numeric),
    lights: ids.lights.map(binary),
    batteries: ids.batteries.map(id => id.startsWith("binary_sensor.") ? binary(id) :
      numeric(id) === null ? null : numeric(id) < 20 ? "on" : "off")
  }
}

const ink = color("#152638","#F1F6FF")
const muted = color("#516477","#C0CEDB")
const green = color("#00775E","#65E4BC")
const amber = color("#9C5200","#FFBE67")
const red = color("#B62741","#FF8695")
function label(parent, value, size, tint = ink, bold = false) {
  const t = parent.addText(value)
  t.font = bold ? Font.boldSystemFont(size) : Font.mediumSystemFont(size)
  t.textColor = tint
  t.lineLimit = 1
  t.minimumScaleFactor = 0.75
}
function pair(left, right, size, tint = muted) {
  const row = widget.addStack()
  row.centerAlignContent()
  label(row, left, size, ink, true)
  row.addSpacer()
  label(row, right, size - 1, tint, true)
}
function draw(s, offline) {
  const warnings = []
  const urgent = s.lock === "jammed" || (s.door === "on" && s.since && s.at - s.since >= 300000)
  if (s.lock === "jammed") warnings.push("Cerradura atascada")
  if (s.door === "on") warnings.push("Entrada abierta")
  if (s.lock === "unlocked") warnings.push("Sin bloquear")
  if (!s.lock) warnings.push("Cerrojo sin datos")
  if (!s.door) warnings.push("Entrada sin datos")
  if (s.batteries[0] === "on") warnings.push("Pila de cerradura")
  if (!s.balcony) warnings.push("Balcón sin datos")
  if (s.balcony === "on") warnings.push("Balcón abierto")
  const low = s.batteries.filter(x => x === "on").length
  if (s.batteries.slice(1).includes("on")) warnings.push("Pilas bajas")
  if ([1,3].some(i => s.climate[i] != null && s.climate[i] < 30)) warnings.push("Humedad baja")
  if ([...s.climate,...s.lights,...s.batteries].includes(null)) warnings.push("Datos parciales")
  const n = warnings.length
  const tint = offline ? muted : urgent ? red : n ? amber : green
  const count = s.lights.filter(x => x === "on").length
  const lights = (s.lights.includes(null) ? "≥" : "") + count + (count === 1 ? " luz" : " luces")
  const lock = {locked:"Bloqueada",unlocked:"Sin bloquear",jammed:"Atascada"}[s.lock] || "Sin datos"
  const fmt = v => v == null ? "—" : String(Math.round(v * 10) / 10).replace(".",",")
  const room = i => fmt(s.climate[i]) + "°  ·  " + fmt(s.climate[i+1]) + "%"
  const age = Math.max(0, Math.floor((Date.now() - s.at) / 60000))
  const time = age >= 60 ? Math.floor(age / 60) + " h" : age + " min"
  const status = offline ? "Copia · " + time : n ? n + (n === 1 ? " aviso" : " avisos") : "Todo bien"
  pair(small ? "Casa" : "Home Status", status, small ? 14 : 17, tint)
  widget.addSpacer()
  if (small) {
    label(widget, lock, 19, ink, true)
    label(widget, lights, 13, muted)
    widget.addSpacer()
    label(widget, "Cocina  " + room(0), 12)
  } else {
    pair("Cerradura · " + lock, lights, 15)
    widget.addSpacer()
    const row = widget.addStack()
    for (const [i, name] of [[0,"COCINA"],[2,"ENTRADA"]]) {
      if (i) row.addSpacer()
      const col = row.addStack()
      col.layoutVertically()
      label(col, name, 10, muted, true)
      label(col, room(i), large ? 22 : 18, ink, true)
    }
  }
  if (large) {
    const contact = v => v === "on" ? "Abierta" : v === "off" ? "Cerrada" : "Sin datos"
    for (const [name,value] of [["Puerta de entrada",contact(s.door)],["Balcón",contact(s.balcony)],
      ["Baterías bajas",String(low)],["Luces con datos",s.lights.filter(Boolean).length + " de " + s.lights.length]]) {
      widget.addSpacer()
      pair(name, value, 14)
    }
  }
  widget.addSpacer()
  const footer = offline ? "Sin conexión" : n ? warnings.slice(0,large ? 3 : 1).join(" · ") :
    "Actualizado " + new Date(s.at).toTimeString().slice(0,5)
  label(widget, "●  " + footer, small ? 11 : 13, tint, true)
}

if (config.runsInApp && (args.queryParameters?.setup || !secret.get(key))) await setup()
if (!secret.get(key)) {
  label(widget, "Home Status", 17, ink, true)
  widget.addText("Configura el widget en Scriptable Manager")
} else {
  let result
  try {
    const ids = parse(secret.get(key))
    widget.url = ids.base + "/dashboard-tablet"
    result = await cache.get(60000, () => snapshot(ids))
  } catch {}
  if (result) draw(result.value, result.offline)
  else widget.addText("Home Assistant · Sin datos")
}
Script.setWidget(widget)
if (config.runsInApp) await widget.presentMedium()
Script.complete()
