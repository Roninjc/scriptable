// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: purple; icon-glyph: sliders-h;

const log = importModule("Logger").logger("Manager")
const events = []
const local = FileManager.local()
const caches = [
  ["Homelab", local.joinPath(local.libraryDirectory(), "homelab-v1.json")]
]

async function dialog(title, message, choices = []) {
  const alert = new Alert()
  alert.title = title
  alert.message = message
  for (const label of choices) alert.addAction(label)
  alert.addCancelAction(choices.length ? "Cancelar" : "Cerrar")
  return choices.length ? alert.presentSheet() : alert.presentAlert()
}

async function chooseGradient() {
  const backgrounds = importModule("SetWidgetBackground")
  const current = backgrounds.defaultGradient()
  const titles = backgrounds.names.map(name => name[0].toUpperCase() + name.slice(1))
  const index = await dialog("Degradado predeterminado",
    "Se usa sin parámetro y cuando falta la foto. Elige uno para previsualizarlo.",
    titles.map((title,i) => title + (backgrounds.names[i] === current ? " ✓" : "")))
  const name = backgrounds.names[index]
  if (!name) return
  const sample = new ListWidget()
  await backgrounds.setWidgetBackground(sample, "gradient:" + name)
  const title = sample.addText(titles[index])
  title.font = Font.lightSystemFont(32)
  title.textColor = Color.white()
  sample.addText("gradient:" + name).textColor = Color.white()
  await sample.presentMedium()
  if (await dialog(titles[index], "¿Usar este degradado en todos los widgets sin parámetro?", ["Guardar"]) === 0)
    backgrounds.saveGradient(name)
}

function scriptStorage() {
  let fm
  try {
    fm = FileManager.iCloud()
    fm.documentsDirectory()
  } catch (_) { fm = local }
  return fm
}

async function inventory() {
  const fm = scriptStorage()
  const path = file => fm.joinPath(fm.documentsDirectory(), file)
  async function read(file) {
    const p = path("config/" + file + ".json")
    if (!fm.fileExists(p)) throw Error()
    if (fm.isFileStoredIniCloud(p)) await fm.downloadFileFromiCloud(p)
    const data = JSON.parse(fm.readString(p))
    if (!data || typeof data !== "object" || Array.isArray(data)) throw Error()
    return data
  }
  const cfg = await read("config")
  const meta = await read("scripts-meta")
  const allowed = importModule("Git").publicNames(cfg, meta)
  return Object.keys(meta).filter(allowed).sort().map(name => ({
    name, installed: fm.fileExists(path(name + ".js")),
    version: /^\d+\.\d+\.\d+$/.test(meta[name].version) ? "v" + meta[name].version : "sin versión"
  }))
}

function credentials() {
  return [["GitHub", "github_scriptable_token"], ["Home Assistant", "haos"],
    ["URL de Homelab", "homelab.v1.url"], ["Worldwide · URL", "ww_relay_url"],
    ["Worldwide · ID", "ww_relay_id"], ["Worldwide · contraseña", "ww_relay_pass"]]
    .map(([label, key]) => label + (Keychain.contains(key) ? " · presente" : " · ausente")).join("\n")
}

async function storage() {
  const available = caches.filter(([, path]) => local.fileExists(path))
  const choice = await dialog("Caché local", caches.map(([label, path]) =>
    label + (local.fileExists(path) ? " · guardada" : " · vacía")).join("\n"),
    available.map(([label]) => "Borrar · " + label))
  if (!available[choice]) return
  const [label, path] = available[choice]
  const confirm = new Alert()
  confirm.title = "¿Borrar la caché de " + label + "?"
  confirm.message = "Perderás la copia sin conexión hasta la próxima actualización."
  confirm.addDestructiveAction("Borrar copia local")
  confirm.addCancelAction("Cancelar")
  if (await confirm.presentAlert() !== 0) return
  if (local.isDirectory(path)) throw Error()
  importModule("Cache").jsonFile(path).clear()
  events.push("Caché eliminada · " + label)
  await dialog("Caché eliminada", label)
}

async function launch(name, query = "") {
  const fm = scriptStorage()
  if (!fm.fileExists(fm.joinPath(fm.documentsDirectory(), name + ".js"))) {
    await dialog("Script sin instalar", "Instala " + name + " para abrir esta opción.")
    return false
  }
  await Safari.open("scriptable:///run?scriptName=" + encodeURIComponent(name) + query)
  return true
}

async function main() {
  const menu = ["Scripts y versiones", "Abrir Sync", "Widgets y fondos", "Credenciales", "Caché y almacenamiento", "Registros y diagnóstico"]
  while (true) {
    const i = await dialog("Scriptable Manager", "Gestión local", menu)
    if (!menu[i]) return
    try {
      if (i === 0) {
        const rows = await inventory()
        await dialog("Versiones registradas por Sync", rows.map(r =>
          r.name + (r.installed ? " · " + r.version : " · sin instalar")).join("\n") || "Sin entradas")
      }
      if (i === 1 && await launch("Sync")) return
      if (i === 2) {
        const actions = [
          ["Configurar URL de Homelab", "Servers healthz", "&setup=1"],
          ["Elegir fondo activo", "SetActiveBackground"],
          ["Gestionar fondos", "ManageBackgrounds"],
          ["Generar fondos", "GenerateWidgetBackgrounds"],
          ["Configurar Home Status", "Home Status", "&setup=1"]
        ]
        const j = await dialog(menu[i], "Homelab usa una URL privada HTTPS terminada en /v1/homelab.",
          [...actions.map(([label]) => label), "Degradado predeterminado", "Configurar Ride Today"])
        if (j === actions.length) await chooseGradient()
        if (j === actions.length + 1 && await launch("Ride Today", "&setup=1")) return
        if (actions[j]) {
          const [, name, query] = actions[j]
          if (await launch(name, query)) return
        }
      }
      if (i === 3) await dialog(menu[i], credentials())
      if (i === 4) await storage()
      if (i === 5) {
        let status
        try {
          const rows = await inventory()
          status = rows.filter(r => r.installed).length + " de " + rows.length + " instalados"
        } catch (_) { status = "Inventario no disponible. Revisa Git y la configuración de Sync." }
        await dialog(menu[i], status + "\n\nSesión actual\n" + (events.slice(-10).join("\n") || "Sin actividad"))
      }
      events.push(menu[i])
      log.info(menu[i])
    } catch (_) {
      events.push("Error · " + menu[i])
      log.warn("Error · " + menu[i])
      await dialog("Operación fallida", "Revisa los permisos, los helpers y los archivos de configuración de Sync.")
    }
  }
}

await main()
Script.complete()
