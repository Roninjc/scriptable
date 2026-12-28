const test = require("node:test")
const assert = require("node:assert/strict")
const { classify, sync, computeHash: hash } = require("../helpers/Git")

test("three-way comparison", () => {
  for (const [local, remote, expected] of [
    ["a","a","Equal"], ["a","b","Download"], ["b","a","Upload"],
    ["b","c","Conflict"], [null,"a","Missing locally"], ["a",null,"Removed upstream"]
  ]) assert.equal(classify(local, remote, hash("a")), expected)
  assert.equal(classify("a","b"), "Conflict")
})

const state = "config/scripts-meta.json"
async function simulate({ reject, fail, rename, cancel, conflict, concurrent } = {}) {
  const entry = {type:"script", hash:hash("old"), version:"1.0.0"}
  const original = JSON.stringify({A:entry})
  const files = { [state]:original, "config/config.json":'{"GITHUB_USER":"u"}', "A.js":"edited", "ServersList.js":"private" }
  const backups = {}
  const manager = store => ({
    joinPath:(dir,file)=>dir+file, documentsDirectory:()=>"", createDirectory(){},
    fileExists:p=>p in store, isFileStoredIniCloud:()=>false,
    readString:p=>store[p], remove:p=>delete store[p],
    writeString(p,v){ if (fail && p==="A.js") throw Error("write failed")
      store[p]=v }
  })
  global.FileManager = {iCloud:()=>manager(files),local:()=>manager(backups)}
  global.Keychain = {get:()=>"test"}
  global.Data = {fromString:v=>({toBase64String:()=>v}),fromBase64String:v=>({toRawString:()=>v})}
  let input, message
  global.Alert = class {
    addAction(){} addCancelAction(){}
    presentSheet(){
      if (concurrent && this.title.startsWith("Confirm")) files[state] = "{}"
      return cancel && this.title.startsWith("Confirm") ? -1 : 0}
    present(){message=this.message}
  }
  global.Request = class {
    constructor(url){this.url=url;this.response={statusCode:200}}
    loadJSON(){
      if(this.body){
        input=JSON.parse(this.body).variables.input
        return reject ? {errors:[{message:"stale"}]} : {data:{createCommitOnBranch:{commit:{oid:"ok"}}}}
      }
      if(this.url.includes("/ref/")) return {object:{sha:"head"}}
      if(this.url.includes("/commits/")) return {tree:{sha:"tree"}}
      if(this.url.includes("/trees/")) return {tree:[state,rename?"scripts/B.js":"scripts/A.js","scripts/ServersList.js"].map((path,i)=>({path,mode:"100644",sha:String(i)}))}
      assert.ok(!this.url.endsWith("/2"))
      return {encoding:"base64",content:this.url.endsWith("/0")?original:conflict?"new":"old"}
    }
  }
  await sync("Sync")
  return {files, backups, input, message, original}
}

test("one guarded commit, including manifest", async()=>{
  const {files,input}=await simulate()
  assert.equal(input.expectedHeadOid,"head")
  assert.deepEqual(input.fileChanges.additions.map(a=>a.path),["scripts/A.js",state])
  assert.deepEqual(JSON.parse(files[state]), JSON.parse(input.fileChanges.additions[1].contents))
})
test("cancel, rejected commit and failed download preserve baseline",async()=>{
  for(const options of [{cancel:true},{reject:true},{conflict:true,fail:true}]){
    const result=await simulate(options)
    assert.equal(result.files[state],result.original)
    if(options.reject) assert.match(result.message,/stale/)
    else assert.equal(result.input,undefined)
    if(options.fail) assert.match(result.message,/write failed/)
  }
})
test("rename archives old edits and installs new path without pushing",async()=>{
  const {files,backups,input}=await simulate({rename:true})
  assert.equal(input,undefined)
  assert.ok(Object.values(backups).includes("edited"))
  assert.equal(files["A.js"],undefined)
  assert.equal(files["B.js"],"old")
  assert.deepEqual(Object.keys(JSON.parse(files[state])),["B"])
})

test("review groups metadata and distinguishes stored versions from proposed uploads", () => {
  const { formatSummary } = require("../helpers/Git")
  const rows = [
    {name:"CountryFlags",status:"Equal"},
    {name:"OnCall",status:"Download",localVersion:"1.0.0",remoteVersion:"1.1.0"},
    {name:"CountryColors",status:"Equal"}
  ]
  assert.equal(formatSummary(rows),
    "⬇️ Download (1)\nOnCall · 1.0.0 → 1.1.0\n\n🏷️ Metadata only (2)\nCountryFlags\nCountryColors")
  assert.equal(formatSummary([{name:"Git",status:"Upload",action:"Upload",remoteVersion:"1.0.0",entry:{version:"1.0.1"}}]),
    "⬆️ Upload (1)\nGit · v1.0.0 → v1.0.1")
})

test("same-version edits and obsolete metadata are explicit in both screens", () => {
  const { formatSummary } = require("../helpers/Git")
  const versions = {localVersion:"1.0.0", remoteVersion:"1.0.0"}
  for (const action of [undefined, "Download"]) {
    const summary = formatSummary([
      {name:"OnCall", status:"Download", action, ...versions},
      {name:"Setup Worldwide Sync", status:"Equal", remote:null, localVersion:"1.0.0"}
    ])
    assert.match(summary, /OnCall · v1\.0\.0 · Modified/)
    assert.match(summary, /Setup Worldwide Sync · Clear stale record/)
  }
  assert.match(formatSummary([{name:"Git",status:"Upload",...versions}]), /Git · v1\.0\.0 · Local edits/)
})

test("another sync during review stops publication and preserves local changes", async () => {
  const { files, input, message } = await simulate({ concurrent:true })
  assert.match(message, /Local metadata changed/)
  assert.equal(input, undefined)
  assert.equal(files[state], "{}")
  assert.equal(files["A.js"], "edited")
})
