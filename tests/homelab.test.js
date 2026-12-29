const test = require("node:test")
const assert = require("node:assert/strict")
const source = require("node:fs").readFileSync(require.resolve("../widgets/Servers healthz.js"), "utf8")
const run = new (async function() {}).constructor("FileManager", "Keychain", "Request",
  "config", "ListWidget", "Color", "Font", "Script", source)
const fixture = {
  version: 1, at: new Date(Date.now() - 60000).toISOString(),
  pve: {status:"ok", ram:79}, pve02:{status:"warn"}, services:{status:"down"},
  apps:{status:"ok",cpu:12,disk:45}, extra:"private"
}
function device() {
  let saved
  return async (body, widgetFamily = "medium", statusCode = 200) => {
    const lines = []
    await run({local:()=>({libraryDirectory:()=>"", joinPath:()=>"", readString:()=>saved,
      writeString:(_, value)=>{ saved = value; assert.doesNotMatch(value,/private/) }})},
      {contains:()=>true,get:()=>"https://test.invalid/v1/homelab"},
      class { response = {statusCode}; async loadJSON(){if (!body) throw Error(); return body} },
      {widgetFamily}, class { setPadding(){} addSpacer(){} addText(t){lines.push(t);return {}} },
      class {}, {semiboldSystemFont(){}}, {name:()=>"Servers healthz",setWidget(){},complete(){}})
    return lines.join("\n")
  }
}
test("render and offline recovery", async () => {
  const show = device()
  assert.match(await show(), /Comprueba Tailscale/)
  const large = await show(fixture,"large")
  for (const pattern of [/RAM 79%/,/Raspberry Pi  +\?/,/Servicios  +Caído/,/CPU 12%/,/pve02  +Aviso/])
    assert.match(large,pattern)
  assert.match(await show(), /Caché/)
  assert.match(await show(fixture,"medium",403), /Caché/)
  for (const change of [{version:2},{services:null},{at:"bad"},{pve:{status:"ok",ram:101}},
    {at:new Date(Date.now()+60000).toISOString()},{at:new Date(0).toISOString()}])
    assert.match(await show({...fixture,...change}), /Caché/)
  assert.doesNotMatch(await show(fixture,"small"),/RAM|Caché/)
})
test("old snapshot and Pi", async () => {
  const result = await device()({...fixture,at:new Date(Date.now()-780000).toISOString(),pi:{status:"ok"}})
  assert.match(result,/Antiguo · 13 min/)
  assert.match(result,/Raspberry Pi  +OK/)
})

test("first launch saves the private endpoint and subsequent launches reuse it", async () => {
  const endpoint = "https://example.ts.net:9443/v1/homelab"
  const setupRun = new (async function() {}).constructor("FileManager", "Keychain", "Request",
    "config", "ListWidget", "Color", "Font", "Script", "args", "Alert", source)
  const localRun = (...params) => setupRun(...params, {queryParameters:{setup:"1",endpoint}},
    class {
      addTextField(_, value){this.value=value}
      addAction(){} addCancelAction(){} presentAlert(){return 0}
      textFieldValue(){return this.value}
    })
  const keys = new Map()
  const requests = []
  let previews = 0
  for (const launch of [localRun, run]) {
    await launch({local:()=>({libraryDirectory:()=>"", joinPath:()=>"", writeString(){}})},
      {contains:k=>keys.has(k),get:k=>keys.get(k),set:(k,v)=>keys.set(k,v)},
      class { constructor(url){requests.push(url)} response={statusCode:200}; async loadJSON(){return fixture} },
      {runsInApp:true}, class { setPadding(){} addSpacer(){} addText(){return {}} presentMedium(){previews++} },
      class {}, {semiboldSystemFont(){}}, {name:()=>"Servers healthz",setWidget(){},complete(){}})
  }
  assert.deepEqual(requests,[endpoint,endpoint])
  assert.equal(previews,2)
})
