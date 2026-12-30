// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-blue; icon-glyph: sliders-h;

const log = importModule("Logger").logger("Manager")
const events = []
const local = FileManager.local()
const caches = [
  ["Lista de compras", local.joinPath(local.documentsDirectory(), "local-shoppinglist.json")],
  ["Servidores", local.joinPath(local.libraryDirectory(), "homelab-v1.json")]
]

async function dialog(title, message, choices = []) {
  const alert = new Alert()
  alert.title = title
  alert.message = message
  for (const label of choices) alert.addAction(label)
  alert.addCancelAction(choices.length ? "Cancelar" : "Cerrar")
  return choices.length ? alert.presentSheet() : alert.presentAlert()
}

async function inventory() {
  let fm
  try {
    fm = FileManager.iCloud()
    fm.documentsDirectory()
  } catch (_) { fm = local }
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
    ["Servidores", "homelab.v1.url"], ["Worldwide · URL", "ww_relay_url"],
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

function launch(name, query = "") {
  Safari.open("scriptable:///run?scriptName=" + encodeURIComponent(name) + query)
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
      if (i === 1) return launch("Sync")
      if (i === 2) {
        const j = await dialog(menu[i], "Abre la herramienta correspondiente.",
          ["Configurar servidores", "Cómo configurar Worldwide", "Gestionar fondos", "Generar fondos"])
        if (j === 1) {
          await dialog("Worldwide", "Abre la aplicación web Worldwide e inicia allí la configuración de sincronización. Worldwide abrirá Scriptable con los parámetros necesarios.")
          continue
        }
        const name = ["Servers healthz", null, "ManageBackgrounds", "GenerateWidgetBackgrounds"][j]
        if (name) return launch(name, j === 0 ? "&setup=1" : "")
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
