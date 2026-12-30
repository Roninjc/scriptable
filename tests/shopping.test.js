const test = require("node:test")
const assert = require("node:assert/strict")
const { createRuntime, runWidget } = require("../preview/scriptable-mock")
const { fixtures } = require("../preview/fixtures")
const widget = require.resolve("../widgets/Shopping list.js")
const script = require.resolve("../scripts/Shopping actions.js")

test("contador y desbordamiento por tamaño", async () => {
  const items = Array.from({length: 25}, (_, i) => "Producto " + i)
  for (const [family, hidden] of [["small",22], ["medium",18], ["large",4]]) {
    const { html } = await runWidget(widget, {...fixtures(), family, request: () => ({
      body: { attributes: {items}, last_updated: new Date().toISOString() }
    })})
    assert.match(html, />25</)
    assert.ok(html.includes("+" + hidden + " más"))
    assert.equal(html.match(/Producto /g).length, 25 - hidden)
    assert.equal(html.includes("Añadir / marcar"), family !== "small")
  }
  const { html } = await runWidget(widget, {...fixtures(2), family:"medium"})
  assert.match(html, /Sin conexión/)
  assert.doesNotMatch(html, /Añadir/)
})

async function simulate(answers, input = "", offline = false) {
  const posts = []
  class Alert {
    addAction() {}
    addCancelAction() {}
    addTextField() {}
    textFieldValue() { return input }
    presentAlert() { return answers.shift() ?? -1 }
  }
  const mock = fixtures(offline ? 2 : 0)
  const runtime = createRuntime({...mock, Alert, runsInApp:true, request(req) {
    if (req.method !== "POST") return mock.request(req)
    posts.push([req.url.split("/api/")[1], JSON.parse(req.body)])
    return { body: [] }
  }}, script)
  await runtime.load("actions", script).run()
  return posts
}

test("solo envía productos confirmados", async () => {
  assert.deepEqual(await simulate([0,0], " Café "), [["services/shopping_list/add_item",{name:"Café"}]])
  assert.deepEqual(await simulate([1,1,0]), [["services/shopping_list/complete_item",{name:"Tomates"}]])
  for (const answers of [[-1],[0,-1],[0,0],[1,-1],[1,0,-1]])
    assert.deepEqual(await simulate(answers, " "), [])
  assert.deepEqual(await simulate([1,0,0], "", true), [])
})
