const test = require("node:test")
const assert = require("node:assert/strict")
const { createRuntime } = require("../preview/scriptable-mock")
const file = __dirname + "/../scripts/Scriptable Manager.js"
const root = "/mock/Documents/"
const shopping = root + "local-shoppinglist.json"
const location = root + "locationsCache 2026.json"

async function run(answers, extra = {}) {
  const output = [], urls = []
  class Alert {
    addAction(label) { output.push(label) }
    addCancelAction() {}
    addDestructiveAction() { output.push("confirmación") }
    presentSheet() {
      output.push(this.title, this.message)
      return answers.shift() ?? -1
    }
    presentAlert() { return this.presentSheet() }
  }
  const entry = { type: "script", version: "1.2.3" }
  const runtime = createRuntime({ Alert, Safari: { open: url => urls.push(url) },
    console: { log: s => output.push(s), warn: s => output.push(s) },
    keychain: new Map([["haos", "SECRETO"]]),
    files: {
      [root + "config/config.json"]: JSON.stringify({PRIVATE_FILES:["Oculto.js"]}),
      [root + "config/scripts-meta.json"]: JSON.stringify({Sync:entry, Oculto:entry, ServersList:entry, token:entry, Personal:{}}),
      [root + "Sync.js"]: "", [shopping]: "SECRETO", [location]: "SECRETO", ...extra
    }
  }, file)
  await runtime.load("manager", file).run()
  return { text: output.join("\n"), urls, store:runtime.store }
}

test("inventario y diagnóstico omiten archivos privados y valores", async () => {
  const {text} = await run([0,-1,3,-1,5,-1])
  assert.match(text, /Sync · v1.2.3/)
  assert.match(text, /Home Assistant · presente/)
  assert.match(text, /1 de 1 instalados/)
  assert.doesNotMatch(text, /SECRETO|Oculto|ServersList|token|Personal/)
  const broken = await run([0,-1,5,-1], {[root+"config/config.json"]:"SECRETO"})
  assert.match(broken.text, /Inventario no disponible/)
  assert.doesNotMatch(broken.text, /SECRETO|v1.2.3/)
})

test("solo borra la copia confirmada", async () => {
  for (const answer of [-1,0]) {
    const {store,text} = await run([4,0,answer,-1])
    assert.match(text,/confirmación/)
    assert.equal(shopping in store, answer !== 0)
    assert.equal(store[location],"SECRETO")
    assert.doesNotMatch(text,/SECRETO/)
  }
})

test("delega en los scripts existentes", async () => {
  assert.deepEqual((await run([1])).urls, ["scriptable:///run?scriptName=Sync"])
  const targets = ["Servers healthz", "SetActiveBackground", "ManageBackgrounds", "GenerateWidgetBackgrounds"]
  for (const [i, name] of targets.entries()) {
    const result = await run([2,i], {[root + name + ".js"]:""})
    assert.match(result.text, /Configurar URL de Homelab/)
    assert.doesNotMatch(result.text, /Worldwide/)
    assert.deepEqual(result.urls, ["scriptable:///run?scriptName=" + encodeURIComponent(name) + (i ? "" : "&setup=1")])
  }
})

test("cancelar o elegir un script ausente no abre enlaces", async () => {
  assert.deepEqual((await run([2,-1])).urls, [])
  const missing = await run([2,0,-1])
  assert.deepEqual(missing.urls, [])
  assert.match(missing.text, /Script sin instalar/)
})

test("no borra directorios ni la otra caché", async () => {
  const servers = "/mock/Library/homelab-v1.json"
  const files = {[servers]:"copia", [shopping+"/dato"]:"privado"}
  const failed = await run([4,0,0,-1], files)
  assert.match(failed.text,/Operación fallida/)
  assert.equal(failed.store[shopping],"SECRETO")
  const result = await run([4,1,0,-1], files)
  assert.equal(result.store[shopping],"SECRETO")
  assert.equal(servers in result.store,false)
})

test("abre las acciones de compra instaladas", async () => {
  const { urls } = await run([2, 4], { [root + "Shopping actions.js"]: "" })
  assert.deepEqual(urls, ["scriptable:///run?scriptName=Shopping%20actions"])
})
