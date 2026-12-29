const test = require("node:test")
const assert = require("node:assert/strict")
const { createRuntime, runWidget } = require("../preview/scriptable-mock")
const file = require.resolve("../widgets/Servers healthz.js")
const fixture = {
  version: 1, at: new Date(Date.now() - 60000).toISOString(),
  pve: {status:"ok", ram:79}, pve02:{status:"warn"}, services:{status:"down"},
  apps:{status:"ok",cpu:12,disk:45}, extra:"private"
}
function device() {
  let files = {}
  return async (body, family = "medium", statusCode = 200) => {
    const result = await runWidget(file, {
      files, family,
      keychain: new Map([["homelab.v1.url", "https://test.invalid/v1/homelab"]]),
      request(req) {
        if (!body) throw Error("offline")
        return { body, statusCode }
      }
    })
    files = result.store
    assert.doesNotMatch(JSON.stringify(files), /private/)
    return result.html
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
  const keychain = new Map()
  const requests = []
  for (const setup of [true, false]) {
    const runtime = createRuntime({
      runsInApp: true, keychain,
      queryParameters: setup ? { setup: "1", endpoint } : {},
      Alert: class {
        addTextField(_, value) { this.value = value }
        addAction() {}
        addCancelAction() {}
        presentAlert() { return 0 }
        textFieldValue() { return this.value }
      },
      request(req) {
        requests.push(req.url)
        assert.equal(req.onRedirect(), null)
        return { body: fixture }
      }
    }, file)
    await runtime.load("widget", file).run()
    assert.equal(runtime.widget().family, "medium")
    assert.equal(keychain.get("homelab.v1.url"), endpoint)
  }
  assert.deepEqual(requests, [endpoint, endpoint])
})

test("cached snapshot belongs only to its configured endpoint", async () => {
  const { fixtures } = require("../preview/fixtures")
  const opts = fixtures(2)
  opts.keychain.set("homelab.v1.url", "https://other.invalid/v1/homelab")
  assert.match((await runWidget(file, opts)).html, /Comprueba Tailscale/)
})
