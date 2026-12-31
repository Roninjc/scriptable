const test=require("node:test")
const assert=require("node:assert/strict")
const {runWidget}=require("../preview/scriptable-mock")
const {rideFixtures,start}=require("../preview/ride-fixtures")
const file=require.resolve("../widgets/Ride Today.js")
const show=(opts,family="medium")=>runWidget(file,{family,...opts})
test("ida, vuelta y unidades independientes",async()=>{
  const {html,store}=await show(rideFixtures())
  for(const value of ["08:30 · Ida","16:00 · Vuelta","0,4 mm/h","1,2 mm/1 h","Linderud 6,4°"]) assert.ok(html.includes(value),value)
  assert.match((await show({...rideFixtures(2,start+3600000),files:store})).html,/Copia · 60 min/)
  assert.match((await show(rideFixtures(2))).html,/Sin datos/)
})
test("Oslo en invierno, verano y fin de semana",async()=>{
  for(const [iso,expected] of [["2026-12-30T07:20Z","08:30 · Ida"],["2026-06-10T12:00Z","16:00 · Vuelta"],["2026-06-12T17:00Z","08:30 · Lun"],["2026-06-13T12:00Z","En 1 h"]])
    assert.ok((await show(rideFixtures(0,Date.parse(iso)))).html.includes(expected),iso)
})
test("aviso visible en todos los tamaños y temas",async()=>{
  for(const family of ["small","medium","large"])for(const theme of ["light","dark"]){
    const {html}=await show({...rideFixtures(1),theme},family)
    assert.match(html,/Posible hielo/)
    assert.match(html,/linear-gradient/)
  }
})

test("configuración de Maps con decimales locales, marcador, grados y reintento", async()=>{
  for (const pair of [
    ["59,9000, 10,8000","59.92° N, 10.8° E"],
    ["https://maps.apple.com/?ll=59.9%2C10.8","https://maps.apple.com/place?coordinate=59.92,10.8&name=Test"],
    ["59°54′0″N 10°48′0″E","59,92; 10,8"]
  ]) {
    const opts=rideFixtures()
    opts.keychain.clear()
    let attempt=0
    class Alert {
      addAction(){} addCancelAction(){} addTextField(){}
      presentAlert(){return ++attempt<=2?0:-1}
      textFieldValue(i){return attempt===1?"https://maps.apple/p/example":pair[i]}
    }
    await show({...opts,Alert,runsInApp:true})
    assert.deepEqual(JSON.parse(opts.keychain.get("ride.oslo.points")),[[59.9,10.8],[59.92,10.8]])
  }
})
