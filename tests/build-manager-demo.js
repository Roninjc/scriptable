// node tests/build-manager-demo.js > /tmp/ManagerDemo.js
const fs = require("node:fs")
const read = path => fs.readFileSync(__dirname + "/../" + path, "utf8")
const source = read("scripts/Scriptable Manager.js").split("\n")
console.log(source.splice(0, 3).join("\n"))
console.log(`// Demo aislada. Todos los datos se reinician en cada ejecución.
await (async function(FileManager, Keychain, Safari, importModule) {
  const files = {
    "docs/config/config.json": "{}",
    "docs/config/scripts-meta.json": JSON.stringify({
      Sync: {type:"script", version:"1.0.0"},
      Ejemplo: {type:"widget", version:"1.0.1"}
    }),
    "docs/Sync.js": "",
    "docs/Servers healthz.js": "",
    "docs/SetActiveBackground.js": "",
    "docs/ManageBackgrounds.js": "",
    "docs/GenerateWidgetBackgrounds.js": "",
    "docs/local-shoppinglist.json": "",
    "lib/homelab-v1.json": ""
  }
  const fm = {
    documentsDirectory: () => "docs", libraryDirectory: () => "lib",
    joinPath: (a,b) => a + "/" + b, fileExists: p => p in files,
    isDirectory: () => false, isFileStoredIniCloud: () => false,
    readString: p => files[p], remove: p => { delete files[p] }
  }
  FileManager = { local: () => fm, iCloud: () => fm }
  Keychain = { contains: key => key === "haos" }
  Safari = { open: async url => {
    const a = new Alert()
    a.title = "Demo · enlace simulado"
    a.message = url
    a.addAction("Cerrar")
    await a.presentAlert()
  }}
  const helpers = {}
  importModule = name => helpers[name]`)
for (const name of ["Logger","Git","Cache"]) {
  console.log(`  helpers.${name} = (() => {
    const module = { exports: {} }
    ${read("helpers/" + name + ".js")}
    return module.exports
  })()`)
}
console.log(source.join("\n"))
console.log("})()")
