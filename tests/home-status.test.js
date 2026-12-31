const test = require("node:test")
const assert = require("node:assert/strict")
const { runWidget } = require("../preview/scriptable-mock")
const { fixtures } = require("../preview/fixtures")
const file = require.resolve("../widgets/Home Status.js")

test("Home Status en tres tamaños y dos temas", async () => {
  for (const family of ["small","medium","large"]) for (const theme of ["light","dark"]) {
    const show = i => runWidget(file,{...fixtures(i),family,theme})
    const normal = await show(0)
    assert.match(normal.html,/Todo bien/)
    assert.match(normal.html,/22,4°/)
    assert.match(normal.html,/linear-gradient/)
    assert.match(normal.html,/CASA/)
    assert.match(normal.html,/Cocina · 42%/)
    assert.equal(normal.html.includes("Entrada · 39%"),family !== "small")
    assert.match(normal.html,/stroke="currentColor"/)
    assert.match(normal.html,/2 luces/)
    const alert = await show(1)
    assert.match(alert.html,/2 avisos/)
    assert.match(alert.html,/Balcón sin datos/)
    const offline = await show(2)
    assert.match(offline.html,/Copia · 15 min/)
    assert.match(offline.html,/Sin conexión/)
    assert.doesNotMatch(offline.html,/Todo bien/)
  }
})

test("una lectura, sin persistir el inventario, puerta y cerrojo independientes", async () => {
  const mock = fixtures()
  const requests = []
  const result = await runWidget(file,{...mock,family:"large",request(req) {
    requests.push([req.method,req.url.split("/api/")[1]])
    const {body} = mock.request(req)
    body[1].state = "on"
    body[1].last_changed = new Date(Date.now()-400000).toISOString()
    body.push({entity_id:"person.private",state:"private"})
    return {body}
  }})
  assert.deepEqual(requests,[["GET","states"]])
  assert.match(result.html,/Entrada abierta/)
  assert.match(result.html,/Bloqueada/)
  assert.doesNotMatch(JSON.stringify(result.store),/private|lock.demo/)
})

test("sin credenciales, sin configuración y sin conexión inicial", async () => {
  assert.match((await runWidget(file)).html,/Scriptable Manager/)
  const opts = fixtures()
  opts.keychain.delete("haos")
  assert.match((await runWidget(file,opts)).html,/Sin datos/)
  assert.match((await runWidget(file,{...fixtures(2),files:{}})).html,/Sin datos/)
})

test("el gestor guarda la configuración válida y descarta cambios inválidos", async () => {
  const opts = fixtures()
  const key = "home.status.entities"
  let input = opts.keychain.get(key)
  opts.keychain.delete(key)
  class Alert {
    addTextField() {}
    addAction() {}
    addCancelAction() {}
    presentAlert() { return 0 }
    textFieldValue() { return input }
  }
  const setup = () => runWidget(file,{...opts,Alert,runsInApp:true,queryParameters:{setup:"1"}})
  assert.match((await setup()).html,/Todo bien/)
  const saved = input
  input = input.replace("https:", "http:")
  await setup()
  assert.equal(opts.keychain.get(key),saved)
})

test("sugiere entidades desde el servidor y permite cancelar", async()=>{
  const security=["lock.front","binary_sensor.front_contact","binary_sensor.balcony_contact"]
  const climate=["sensor.kitchen_temperature","sensor.kitchen_humidity","sensor.entrance_temperature","sensor.entrance_humidity"]
  const ids=[...security,...climate,"light.kitchen","binary_sensor.lock_battery"]
  for(const choice of [-1,0]){
    const keychain=new Map([["haos","demo"]])
    class Alert {
      addAction(){} addCancelAction(){} addTextField(){}
      presentAlert(){return 0}
      presentSheet(){return choice}
      textFieldValue(){return "example.invalid/"}
    }
    const calls=[]
    await runWidget(file,{Alert,keychain,runsInApp:true,request(req){
      calls.push(req.url)
      return {body:ids.map(entity_id=>({entity_id,state:"off"}))}
    }})
    assert.ok(calls.length && calls.every(url=>url==="https://example.invalid/api/states"))
    const raw=keychain.get("home.status.entities")
    if(choice<0) assert.equal(raw,undefined)
    else assert.deepEqual(JSON.parse(raw),{base:"https://example.invalid",security,climate,lights:["light.kitchen"],batteries:["binary_sensor.lock_battery"]})
  }
})
