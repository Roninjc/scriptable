// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: teal; icon-glyph: home;

const secret = importModule("Settings").secret
const key = "home.status.entities"
const cache = importModule("Cache").entry("home-status")
const small = config.widgetFamily === "small"
const large = config.widgetFamily === "large"
const widget = new ListWidget()
await importModule("SetWidgetBackground").setWidgetBackground(widget)
const side = small ? 12 : 18
widget.setPadding(small ? 12 : 14, side, small ? 12 : 14, side)
widget.refreshAfterDate = new Date(Date.now() + 900000)

const entity = "sensor.scriptable_home_status"

function server(raw) {
  // Older installs kept the server alongside the complete entity inventory.
  const input = raw.trim()
  const base = input.startsWith("{") ? JSON.parse(input).base : input
  const url = (/^https:\/\//i.test(base) ? base : "https://" + base).replace(/\/+$/, "")
  if (!/^https:\/\/[a-z0-9.-]+(:[0-9]+)?$/i.test(url)) throw Error("Dirección HTTPS inválida")
  return url
}

async function snapshot(base) {
  const response = await importModule("HomeAssistant").client(base).state(entity)
  if (response.entity_id !== entity || !response.state?.startsWith("v1:")) throw Error("Sensor no disponible")
  const s = JSON.parse(response.state.slice(3))
  const binary = v => [null,"on","off"].includes(v)
  function flags(values) {
    if (!Array.isArray(values) || !values.length || !values.every(v=>[null,0,1].includes(v))) throw Error("Datos inválidos")
    return values.map(v=>v===null ? null : v ? "on" : "off")
  }
  if (![null,"locked","unlocked","jammed"].includes(s.lock) || !binary(s.door) || !binary(s.balcony) ||
      !(s.since===null || Number.isFinite(s.since)) || !Array.isArray(s.climate) || s.climate.length!==4 ||
      !s.climate.every(v=>v===null || Number.isFinite(v))) throw Error("Resumen inválido")
  return {
    at: Date.now(), lock:s.lock, door:s.door, balcony:s.balcony,
    since:s.since===null ? null : s.since*1000, climate:s.climate,
    lights:flags(s.lights), batteries:flags(s.batteries)
  }
}

async function setup() {
  const alert = new Alert()
  alert.title = "Home Status"
  alert.message = "Introduce solo el servidor HTTPS de confianza. Se usará el token haos para comprobar el sensor."
  let current = ""
  try { current = server(secret.get(key)) } catch {}
  alert.addTextField("https://tu-servidor",current)
  alert.addAction("Comprobar y guardar")
  alert.addCancelAction("Cancelar")
  if (await alert.presentAlert() !== 0) return
  try {
    const base = server(alert.textFieldValue(0))
    const sample = await snapshot(base)
    cache.clear()
    secret.set(key,base)
    cache.write(sample)
  } catch {
    const error = new Alert()
    error.title = "No se pudo configurar Home Status"
    error.message = "Comprueba la dirección, el token haos y la disponibilidad de " + entity + "."
    error.addAction("Cerrar")
    await error.presentAlert()
  }
}

const ink = Color.white()
const muted = new Color("#EBF4FF")
const green = new Color("#ACFFDA")
const amber = new Color("#FFDF98")
const red = new Color("#FFD2D5")

function symbol(row, name, tint) {
  const image = row.addImage(SFSymbol.named(name).image)
  image.imageSize = new Size(small ? 13 : 16, small ? 13 : 16)
  image.tintColor = tint
  row.addSpacer(small ? 3 : 6)
}

function divider(parent, width, height) {
  const rule = parent.addStack()
  rule.size = new Size(width, height)
  rule.backgroundColor = new Color("#FFFFFF", 0.32)
  rule.addSpacer()
}

function label(parent, value, size, tint = ink, bold = false) {
  const t = parent.addText(value)
  t.font = bold ? Font.boldSystemFont(size) : Font.mediumSystemFont(size)
  t.textColor = tint
  t.lineLimit = 1
  t.minimumScaleFactor = 0.75
  t.shadowColor = new Color("#071927", 0.55)
  t.shadowRadius = 2
  return t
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
  const age = Math.max(0, Math.floor((Date.now() - s.at) / 60000))
  const time = age >= 60 ? Math.floor(age / 60) + " h" : age + " min"
  const status = offline ? "Copia · " + time : n ? n + (n === 1 ? " aviso" : " avisos") : "Todo bien"
  const header = widget.addStack()
  header.centerAlignContent()
  label(header, "CASA", small ? 11 : 12, ink, true)
  header.addSpacer()
  const badge = header.addStack()
  badge.backgroundColor = new Color(urgent && !offline ? "#76142A" : "#0B1D32", 0.65)
  badge.cornerRadius = 12
  badge.setPadding(4, 7, 4, 7)
  label(badge, "● " + status, small ? 10 : 11, tint, true)
  widget.addSpacer()

  const rooms = widget.addStack()
  rooms.centerAlignContent()
  for (const i of small ? [0] : [0,2]) {
    if (i) {
      rooms.addSpacer()
      divider(rooms, 1, 48)
      rooms.addSpacer()
    }
    const column = rooms.addStack()
    column.layoutVertically()
    const size = small ? 33 : large ? 44 : 38
    const temp = label(column, fmt(s.climate[i]) + "°", size)
    temp.font = Font.lightSystemFont(size)
    label(column, (i ? "Entrada" : "Cocina") + " · " + fmt(s.climate[i+1]) + "%", 12, muted)
  }
  widget.addSpacer()
  divider(widget, 0, 1)
  widget.addSpacer(6)
  const footer = widget.addStack()
  footer.centerAlignContent()
  symbol(footer, s.lock === "locked" ? "lock.fill" : s.lock === "unlocked" ? "lock.open.fill" : "exclamationmark.triangle.fill",
    s.lock === "locked" ? green : amber)
  label(footer, lock, small ? 10 : 12, ink, true)
  footer.addSpacer()
  symbol(footer, "lightbulb.fill", count ? amber : muted)
  label(footer, lights, small ? 10 : 12, ink, true)

  if (large) {
    const contact = v => v === "on" ? "Abierta" : v === "off" ? "Cerrada" : "Sin datos"
    widget.addSpacer()
    divider(widget, 0, 1)
    for (const [name,value] of [["Puerta de entrada",contact(s.door)],["Balcón",contact(s.balcony)],
      ["Baterías bajas",String(low)],["Luces encendidas",lights + " de " + s.lights.length]]) {
      widget.addSpacer()
      pair(name, value, 14)
    }
  }
  if (offline || n || large) {
    widget.addSpacer(large ? 14 : 4)
    const note = offline ? "Sin conexión" : n ? warnings.slice(0,large ? 3 : 1).join(" · ") :
      "Actualizado " + new Date(s.at).toTimeString().slice(0,5)
    label(widget, note, small ? 10 : 12, tint, true).lineLimit = large ? 2 : 1
  }
}

if (config.runsInApp && (args.queryParameters?.setup || !secret.get(key))) await setup()
if (!secret.get(key)) {
  label(widget, "Home Status", 17, ink, true)
  label(widget, "Configura el widget en Scriptable Manager", 13).lineLimit = 3
} else {
  let result
  try {
    const base = server(secret.get(key))
    widget.url = base + "/dashboard-tablet"
    result = await cache.get(60000, () => snapshot(base))
  } catch {}
  if (result) draw(result.value, result.offline)
  else label(widget, "Home Assistant · Sin datos", 14).lineLimit = 2
}
Script.setWidget(widget)
if (config.runsInApp) await widget.presentMedium()
Script.complete()
