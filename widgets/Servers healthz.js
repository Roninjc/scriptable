// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-green; icon-glyph: server;

const key = "homelab.v1.url"
const { secret } = importModule("Settings")
const fm = FileManager.local()
const cache = fm.joinPath(fm.libraryDirectory(), "homelab-v1.json")
const states = { ok: "OK", warn: "Aviso", down: "Caído", unknown: "?" }

function validate(data) {
  const time = Date.parse(data.at)
  if (data.version !== 1 || !Number.isFinite(time) || time > Date.now() ||
      new Date(time).toISOString() !== data.at) throw Error("Fecha o versión")
  if (!data.pve || !data.pve02 || !data.services) throw Error("Resumen incompleto")
  const clean = { version: 1, at: data.at }
  for (const id of ["pve", "pve02", "pi", "services", "apps", "agent", "nginx"]) {
    const row = data[id] ?? { status: "unknown" }
    if (!Object.keys(states).includes(row.status)) throw Error("Estado")
    clean[id] = { status: row.status }
    for (const metric of ["cpu", "ram", "disk"]) {
      const n = row[metric]
      if (n == null) continue
      if (!Number.isFinite(n) || n < 0 || n > 100) throw Error("Métrica")
      clean[id][metric] = Math.round(n)
    }
  }
  return clean
}

function validURL(url) {
  return new RegExp("^https://[a-z0-9.-]+(?::[0-9]+)?/v1/homelab$", "i").test(url)
}

async function load(url) {
  const snapshots = importModule("Cache").jsonFile(cache, saved => {
    if (saved.url !== url) return null
    return { time: Date.parse(saved.data.at), value: validate(saved.data) }
  }, record => ({ url, data: record.value }))
  try {
    const result = await snapshots.get(0, async previous => {
      const request = new Request(url)
      request.timeoutInterval = 5
      request.onRedirect = () => null
      const body = await request.loadJSON()
      if (request.response.statusCode !== 200) throw Error("HTTP")
      const data = validate(body)
      if (previous && previous.at > data.at) throw Error("Muestra anterior")
      return data
    })
    return { data: result.value, offline: result.offline }
  } catch {
    return { offline: true }
  }
}

async function main() {
  const saved = secret.get(key) || ""
  const query = typeof args !== "undefined" ? args.queryParameters || {} : {}
  const setup = query.setup === "1"
  let url = validURL(saved) ? saved : ""
  if (config.runsInApp && (!validURL(url) || setup)) {
    const prompt = new Alert()
    prompt.title = "Homelab"
    prompt.message = "URL privada HTTPS terminada en /v1/homelab"
    prompt.addTextField("URL", setup && validURL(query.endpoint) ? query.endpoint : url)
    prompt.addAction("Guardar")
    prompt.addCancelAction("Cancelar")
    if (await prompt.presentAlert() < 0) return
    url = prompt.textFieldValue(0).trim()
  }
  if (validURL(url) && url !== saved) secret.set(key, url)
  const widget = new ListWidget()
  await importModule("SetWidgetBackground").setWidgetBackground(widget)
  widget.setPadding(10, 12, 10, 12)
  widget.refreshAfterDate = new Date(Date.now() + 300000)
  function line(label, color = "#E8EFF7", size = 12) {
    const text = widget.addText(label)
    text.font = Font.semiboldSystemFont(size)
    text.textColor = new Color(color)
    text.lineLimit = 1
    text.minimumScaleFactor = 0.65
  }
  const small = config.widgetFamily === "small"
  const { data, offline } = validURL(url) ? await load(url) : {}
  line("Homelab", "#8ACBFF", 15)
  if (!data) {
    widget.url = "scriptable:///run?scriptName=" + encodeURIComponent(Script.name()) + "&setup=1"
    line(offline ? "Sin datos disponibles" : "Configura la URL en Scriptable")
    if (offline) line("Comprueba Tailscale", "#FFBE61")
  } else {
    const age = Math.floor((Date.now() - Date.parse(data.at)) / 60000)
    const old = age >= 12 || offline
    line((offline ? "Caché · " : age >= 12 ? "Antiguo · " : "") +
      (age < 60 ? age + " min" : Math.floor(age / 60) + " h"), old ? "#FFBE61" : "#ABC2DB")
    widget.addSpacer(4)
    const labels = { pve: "pve", pve02: "pve02", pi: "Raspberry Pi", services: "Servicios" }
    if (config.widgetFamily === "large") Object.assign(labels, { apps: "apps", agent: "milky-agent", nginx: "nginx-lxc" })
    for (const [id, label] of Object.entries(labels)) {
      const row = data[id]
      const details = small ? [] : ["cpu", "ram", "disk"].filter(k => row[k] != null)
        .map(k => k.toUpperCase() + " " + row[k] + "%")
      const color = { ok: "#79E5BB", warn: "#FFBE61", down: "#FF8989", unknown: "#ABC2DB" }
      line([label, states[row.status], ...details].join("  "), old ? "#ABC2DB" : color[row.status])
      widget.addSpacer(2)
    }
  }
  Script.setWidget(widget)
  if (config.runsInApp) await widget.presentMedium()
}

await main()
Script.complete()
