// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: green; icon-glyph: check;
const git = importModule("Git")
const log = []
const id = "SyncTest" + UUID.string().replace(/-/g, "")
const branch = "sync-test/" + id
const repo = "Roninjc/scriptable"
const source = "feat/scriptable-sync"
const cloud = FileManager.iCloud()
const disk = FileManager.local()
const root = cloud.joinPath(cloud.documentsDirectory(), id)
const backups = disk.joinPath(disk.documentsDirectory(), id)
const file = name => cloud.joinPath(root, name)
const state = file("config/scripts-meta.json")
const a = file(id + ".js")
const b = file(id + "Moved.js")
const remote = "scripts/" + id + ".js"
let created = false, owned = false, stage = "Preparación"
function check(ok, detail) {
  if (!ok) throw Error(detail)
}
async function request(route, method = "GET", body) {
  const req = new Request("https://api.github.com/repos/" + repo + "/" + route)
  req.method = method
  req.headers = {Authorization:"Bearer " + Keychain.get("github_scriptable_token"),
    "User-Agent":"ScriptableSyncTests", "Content-Type":"application/json"}
  if (body) req.body = JSON.stringify(body)
  const text = await req.loadString()
  const status = req.response.statusCode
  check(status === ({GET:200, POST:201, PUT:200, PATCH:200, DELETE:204})[method], method + " " + route + " HTTP " + status)
  return text && JSON.parse(text)
}
const head = async ref => (await request("git/ref/heads/" + ref)).object.sha
const encode = text => Data.fromString(text).toBase64String()
const getRemote = async () => request("contents/" + remote + "?ref=" + await head(branch))
async function edit(text) {
  const old = await getRemote()
  await request("contents/" + remote, "PUT", {branch, sha:old.sha, message:"Test remote edit", content:encode(text)})
}
async function exercise(expected, action, beforeApply) {
  stage = expected
  const seen = []
  const result = await git.runSync("Sync", {
    root, backups, names:[id, id+"Moved", "ServersList"],
    async choose(title, message, options) {
      if (options.includes("Select individually")) {
        check(!message.includes("ServersList"), "Aparece un archivo privado")
        return "Select individually"
      }
      if (options.includes("Apply")) {
        if (beforeApply) await beforeApply()
        return "Apply"
      }
      if (options.includes("script")) return "script"
      if (options.includes("patch")) return "patch"
      const status = message.split(" · ")[0]
      seen.push(status)
      const pick = typeof action === "string" ? action : action[status]
      check(options.includes(pick), "Acción inesperada " + status)
      return pick
    }
  })
  check(seen.sort().join(",") === expected, "Estado inesperado " + seen)
  return result
}
async function suite() {
  check(typeof git.runSync === "function", "Actualiza Git.js")
  check(!cloud.fileExists(root) && !disk.fileExists(backups), "Directorio ocupado")
  cloud.createDirectory(file("config"), true)
  owned = true
  cloud.writeString(file("config/config.json"), JSON.stringify({
    GITHUB_USER:repo.split("/")[0], GITHUB_REPO:repo.split("/")[1],
    BRANCH:branch, PUBLISH_FILES:[id,"ServersList"]
  }))
  cloud.writeString(file("ServersList.js"), "// synthetic")
  cloud.writeString(a, "// teléfono 1")
  await cloud.downloadFileFromiCloud(a)
  check(cloud.readString(a) === "// teléfono 1", "Lectura iCloud")
  log.push("✓ Escritura y lectura iCloud")
  stage = "Crear rama"
  await request("git/refs", "POST", {ref:"refs/heads/"+branch, sha:await head(source)})
  created = true
  await exercise("New local", "Upload")
  check((await getRemote()).content.trim() === encode("// teléfono 1"), "Contenido remoto")
  check(JSON.parse(cloud.readString(state))[id].hash === git.computeHash("// teléfono 1"), "Hash local")
  log.push("✓ Alta, metadatos y exclusión privada")
  cloud.writeString(a, "// teléfono 2")
  await exercise("Upload","Upload")
  check((await getRemote()).content.trim() === encode("// teléfono 2"), "Edición local")
  log.push("✓ Publicación desde iPhone")
  await edit("// remoto")
  await exercise("Download","Download")
  check(cloud.readString(a) === "// remoto", "Descarga")
  log.push("✓ Descarga remota")
  cloud.writeString(a, "// conservar")
  const before = cloud.readString(state)
  let rejected = false
  try { await exercise("Upload","Upload", () => edit("// nuevo")) }
  catch (e) { if (!e.message.includes("Branch changed")) throw e; rejected = true }
  check(rejected && cloud.readString(state) === before && cloud.readString(a) === "// conservar", "Cambio concurrente")
  log.push("✓ Rechazo de rama modificada sin avanzar metadatos")
  const result = await exercise("Conflict","Download")
  const backup = disk.joinPath(result.split("\n").pop(), id + ".js.bak")
  check(disk.readString(backup) === "// conservar" && cloud.readString(a) === "// nuevo", "Copia local")
  log.push("✓ Conflicto y copia local verificada")
  stage = "Renombrar"
  const parent = await head(branch)
  const tree = await request("git/trees","POST",{
    base_tree:(await request("git/commits/"+parent)).tree.sha,
    tree:[{path:remote,mode:"100644",type:"blob",sha:null},
      {path:"scripts/"+id+"Moved.js",mode:"100644",type:"blob",content:"// nuevo"}]
  })
  const commit = await request("git/commits","POST",{message:"Test rename",tree:tree.sha,parents:[parent]})
  await request("git/refs/heads/"+branch,"PATCH",{sha:commit.sha,force:false})
  await exercise("Install,Removed upstream", {Install:"Download","Removed upstream":"Archive"})
  check(!cloud.fileExists(a) && cloud.readString(b) === "// nuevo" && !JSON.parse(cloud.readString(state))[id], "Archivo anterior")
  log.push("✓ Renombrado y retirada local")
}
try {
  await suite()
} catch (e) {
  log.push("✗ " + stage + " · " + e.message)
} finally {
  if (created) {
    try {
      await request("git/refs/heads/"+branch,"DELETE")
      log.push("✓ Rama eliminada")
    } catch (e) { log.push("✗ Revisar " + branch + " · " + e.message) }
  }
  if (owned) for (const [fm,path] of [[cloud,root],[disk,backups]]) {
    try { if (fm.fileExists(path)) fm.remove(path) }
    catch (_) { log.push("✗ Limpiar " + path) }
  }
}
const report = [branch,...log].join("\n")
console.log(report)
const dialog = new Alert()
dialog.title = log.some(line => line.startsWith("✗")) ? "Revisar SyncTests" : "SyncTests OK"
dialog.message = report
dialog.addAction("Copiar informe")
dialog.addCancelAction("Cerrar")
if (await dialog.presentAlert() === 0) Pasteboard.copyString(report)
