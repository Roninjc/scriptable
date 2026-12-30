const test = require("node:test")
const assert = require("node:assert/strict")
const {createRuntime} = require("../preview/scriptable-mock")

test("apariencias distintas, preferencia global y parámetros explícitos", async () => {
  const colors = new Set()
  for (const theme of ["light","dark"]) {
    const keychain = new Map()
    const bg = createRuntime({theme,keychain}).importModule("SetWidgetBackground")
    const show = async input => {
      const widget = {}
      await bg.setWidgetBackground(widget,input)
      return String(widget.backgroundGradient)
    }
    const sky = await show("")
    for (const name of bg.names) colors.add(await show("gradient:" + name))
    bg.saveGradient("ocean")
    assert.equal(createRuntime({keychain}).importModule("SetWidgetBackground").defaultGradient(),"ocean")
    const ocean = await show("gradient:ocean")
    assert.notEqual(sky,ocean)
    for (const input of ["","gradient","top/left","gradient:invalid"]) assert.equal(await show(input),ocean)
    assert.equal(await show("gradient:sky"),sky)
    const solid = {}
    assert.equal(await bg.setWidgetBackground(solid,"#234567"),"color")
    assert.equal(solid.backgroundColor.hex,"234567")
  }
  assert.equal(colors.size,8)
})

test("la foto activa tiene prioridad y un fallo de iCloud usa el degradado", async () => {
  const fm = {joinPath:(a,b)=>a+"/"+b,fileExists:()=>true,isFileStoredIniCloud:()=>true,
    downloadFileFromiCloud:async()=>{},readImage:path=>path}
  const modules = {BackgroundConfig:{fm,backgroundsRoot:"bg",getActiveKey:async()=>"work"}}
  const bg = createRuntime({modules,theme:"dark",family:"small",widgetParameter:"top/left"}).importModule("SetWidgetBackground")
  const widget = {}
  assert.equal(await bg.setWidgetBackground(widget),"image")
  assert.equal(widget.backgroundImage,"bg/small/top/left/work-dark.jpg")
  fm.downloadFileFromiCloud = async()=>{throw Error("offline")}
  assert.equal(await bg.setWidgetBackground({}),"gradient")
})
