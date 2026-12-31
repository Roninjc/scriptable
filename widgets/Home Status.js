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

async function menu(title, message, options) {
  const a = new Alert()
  a.title = title
  a.message = message
  for (const item of options) a.addAction(item)
  a.addCancelAction(options.length ? "Cancelar" : "Cerrar")
  return options.length ? a.presentSheet() : a.presentAlert()
}

async function chooseEntities(base, saved) {
  const states = await importModule("HomeAssistant").client(base).states()
  const names = new Map(states.map(s=>[s.entity_id,s.attributes?.friendly_name || s.entity_id]))
  const label = id => names.get(id) || "Sin seleccionar"
  const candidates = (domain,pattern) => states.filter(s =>
    s.entity_id.startsWith(domain+".") && (!pattern ||
      pattern.test([s.entity_id,s.attributes?.device_class,label(s.entity_id)].join(" ")))
  ).map(s=>s.entity_id)
  const doors = candidates("binary_sensor",/contact|opening|\bdoor\b|window|apertura/i)
  const temps = candidates("sensor",/temperature|temperatura/i)
  const humidity = candidates("sensor",/humidity|humedad/i)
  const batteries = [...candidates("binary_sensor",/battery|batería/i),...candidates("sensor",/battery|batería/i)]
  const lights = candidates("light")
  const roles = [
    ["Cerradura",candidates("lock"),/entrada|entrance|front/i],
    ["Puerta de entrada",doors,/entrada|entrance|front/i],
    ["Balcón",doors,/balc[oó]n|balcony/i],
    ["Temperatura cocina",temps,/cocina|kitchen|higrometer_1/i],
    ["Humedad cocina",humidity,/cocina|kitchen|higrometer_1/i],
    ["Temperatura entrada",temps,/entrada|entrance|higrometer_2/i],
    ["Humedad entrada",humidity,/entrada|entrance|higrometer_2/i],
    ["Batería de cerradura",batteries,/lock|cerradura/i]
  ]
  const previous = saved ? [...saved.security,...saved.climate,saved.batteries[0]] : []
  const selected = roles.map(([,list,match],i) => list.includes(previous[i]) ? previous[i] :
    list.find(id=>match.test(id+" "+label(id))) || (list.length===1 ? list[0] : null))
  const groups = [
    new Set(lights.filter(id=>saved ? saved.lights.includes(id) : !["unavailable","unknown"].includes(states.find(s=>s.entity_id===id).state))),
    new Set(batteries.filter(id=>saved ? saved.batteries.includes(id) : /^binary_sensor\..*door|^sensor\.higrometer/i.test(id)))
  ]
  while (true) {
    const options = roles.map(([name],i)=>name+" · "+label(selected[i]))
    options.push("Luces · "+groups[0].size,"Otras baterías · "+[...groups[1]].filter(id=>id!==selected[7]).length)
    const choice = await menu("Revisar Home Status","Comprueba las sugerencias. Toca una fila para cambiarla.",["Guardar selección",...options])
    if (choice<0) return
    if (choice===0) {
      if (selected.some(id=>!id) || new Set(selected).size!==8 || !groups[0].size) {
        await menu("Selección incompleta","Elige una entidad distinta por fila y al menos una luz.",[])
        continue
      }
      return {base,security:selected.slice(0,3),climate:selected.slice(3,7),
        lights:[...groups[0]],batteries:[selected[7],...[...groups[1]].filter(id=>id!==selected[7])]}
    }
    const index = choice-1
    if (index<roles.length) {
      const [title,list] = roles[index]
      const broad = candidates(index===0?"lock":index<3?"binary_sensor":"sensor")
      if (index===7) broad.push(...candidates("binary_sensor"))
      const ids = [...new Set([...list,...broad])]
      const pick = await menu(title,"Primero aparecen las coincidencias.",ids.map(id=>label(id)+" · "+id))
      if (ids[pick]) selected[index]=ids[pick]
    } else {
      const ids = index===8 ? lights : batteries.filter(id=>id!==selected[7])
      const set = groups[index-8]
      const draft = new Set(set)
      while (true) {
        const pick = await menu(index===8?"Luces":"Otras baterías","Toca para activar o desactivar.",["Listo",...ids.map(id=>(draft.has(id)?"✓ ":"")+label(id)+" · "+id)])
        if (pick<0) break
        if (!pick) { groups[index-8]=draft; break }
        const id = ids[pick-1]
        if (draft.has(id)) draft.delete(id)
        else draft.add(id)
      }
    }
  }
}

async function setup() {
  const previous = secret.get(key)
  const saved = previous ? parse(previous) : null
  const alert = new Alert()
  alert.title = "Home Status"
  alert.message = "Indica tu servidor de confianza. Recibirá el token haos para leer las entidades. También puedes pegar la configuración anterior."
  alert.addTextField("https://tu-servidor",saved?.base || "")
  alert.addAction("Continuar")
  alert.addCancelAction("Cancelar")
  if (await alert.presentAlert() !== 0) return
  const input = alert.textFieldValue(0).trim()
  try {
    let raw = input
    if (!input.startsWith("{")) {
      if (!secret.get("haos")) return menu("Falta el token haos","Configura el acceso a Home Assistant en el llavero.",[])
      const base = ("https://" + input.replace(/^https:\/\//i,"")).replace(/\/+$/,"")
      if (!/^https:\/\/[a-z0-9.-]+(:[0-9]+)?$/i.test(base)) return menu("Dirección inválida","Usa solo el servidor HTTPS, sin la ruta del panel.",[])
      const ids = await chooseEntities(base,saved?.base===base?saved:null)
      if (!ids) return
      raw = JSON.stringify(ids)
    }
    parse(raw)
    cache.clear()
    secret.set(key,raw)
  } catch {
    await menu("No se pudo configurar Home Status","Revisa la dirección, la conexión, el token haos o el JSON importado.",[])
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
    const ids = parse(secret.get(key))
    widget.url = ids.base + "/dashboard-tablet"
    result = await cache.get(60000, () => snapshot(ids))
  } catch {}
  if (result) draw(result.value, result.offline)
  else label(widget, "Home Assistant · Sin datos", 14).lineLimit = 2
}
Script.setWidget(widget)
if (config.runsInApp) await widget.presentMedium()
Script.complete()
