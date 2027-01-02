const test = require("node:test")
const assert = require("node:assert/strict")
const source = require("node:fs").readFileSync("scripts/OnCall.js","utf8")
const {shifts, decide, updateSession} = new Function(source.split("async function notify")[0] + "return {shifts, decide, updateSession}")()
const date = (day,hour,minute=0) => new Date(2027,2,day,hour,minute)
const event = day => ({title:"Jesus On-Call", isAllDay:true, startDate:date(day,0)})
const ranges = shifts([event(26)])
const run = (day,hour,trigger="charger",mode) => decide(date(day,hour),ranges,trigger,mode)

test("night charging and manual bedtime across DST", () => {
  assert.equal(run(26,8).status,"off")
  assert.equal(run(26,9).status,"active")
  assert.equal(run(26,15).mode,null)
  assert.equal(run(26,21).mode,"Trabajo")
  assert.equal(run(29,2).mode,"Trabajo")
  assert.equal(run(29,2,"charger","Trabajo").action,"no_action")
  assert.equal(run(29,20,"bedtime").mode,"Trabajo")
  assert.equal(run(29,23,"check").mode,null)
  assert.ok(run(25,18,"reminder").message)
})
test("Friday handover only, including consecutive weeks", () => {
  assert.equal(decide(date(33,8,59),ranges,"charger").mode,"Trabajo")
  assert.equal(run(33,9,"handover").mode,"No molestar")
  assert.equal(run(33,9,"handover","No molestar").mode,null)
  assert.equal(run(33,10,"handover").mode,null)
  assert.equal(run(33,22).mode,null)
  assert.equal(decide(date(33,9),shifts([event(26),event(33)]),"handover").mode,null)
})

test("disconnect consumes only a recent Work request and respects Friday rest", () => {
  const files = new Map()
  const fm = {writeString:(k,v)=>files.set(k,v), fileExists:k=>files.has(k),
    readString:k=>files.get(k), remove:k=>files.delete(k)}
  function fire(day,hour,trigger,current) {
    const result = run(day,hour,trigger,current)
    updateSession(fm,"session",date(day,hour),trigger,current,result)
    return result.action
  }
  const unplug = (day,mode="Trabajo") => fire(day,10,"unplug",mode)
  fire(26,22,"charger","Trabajo")
  assert.equal(unplug(27),"no_action")
  fire(27,22,"charger")
  assert.equal(unplug(28),"deactivate_mode")
  assert.equal(unplug(28),"no_action")
  fire(28,22,"bedtime")
  assert.equal(unplug(29,"Personal"),"no_action")
  fire(29,22,"charger")
  assert.equal(unplug(31),"no_action")
  fire(32,22,"charger")
  fire(33,9,"handover","Trabajo")
  assert.equal(unplug(33,"No molestar"),"no_action")
  assert.equal(files.size,0)
})
