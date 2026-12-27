const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor
const run = new AsyncFunction(fs.readFileSync(__dirname+"/SyncTestsStandalone.js","utf8"))

for (const fail of [false,true]) test("device suite cleanup, failure="+fail, async()=>{
  const files = new Map()
  const manager = root => ({
    documentsDirectory:()=>root, joinPath:(a,b)=>a+"/"+b,
    createDirectory:p=>files.set(p,true),
    fileExists:p=>[...files.keys()].some(k=>k===p||k.startsWith(p+"/")),
    readString:p=>files.get(p), writeString:(p,v)=>files.set(p,v),
    remove:p=>{for(const k of files.keys()) if(k===p||k.startsWith(p+"/")) files.delete(k)},
    isFileStoredIniCloud:()=>false, downloadFileFromiCloud(){}
  })
  global.FileManager={iCloud:()=>manager("cloud"),local:()=>manager("local")}
  global.UUID={string:()=>"fixture"}
  global.Keychain={get:()=>"test"}
  const encode=s=>Buffer.from(s).toString("base64")
  const decode=s=>Buffer.from(s,"base64").toString()
  global.Data={fromString:s=>({toBase64String:()=>encode(s)}),fromBase64String:s=>({toRawString:()=>decode(s)})}
  let report, deleted=false, revision=1, changes
  global.Alert=class {
    addAction(){} addCancelAction(){} presentAlert(){report=this.message;return -1}
  }
  const tree={"config/scripts-meta.json":"{}", "scripts/Real.js":"untouched"}
  global.Request=class {
    constructor(url){this.route=url.split("scriptable/").pop().split("?")[0]}
    loadString(){return JSON.stringify(this.loadJSON())}
    loadJSON(){
      const route=this.route, body=this.body && JSON.parse(this.body)
      this.response={statusCode:({POST:201,DELETE:204})[this.method]||200}
      if(route==="git/refs") return {}
      if(route.startsWith("git/refs/")){
        if(this.method==="DELETE") deleted=true
        else for(const item of changes) {
          if(item.sha===null) delete tree[item.path]
          else tree[item.path]=item.content
        }
        return {}
      }
      if(route.startsWith("git/ref/")) return {object:{sha:String(revision)}}
      if(route.startsWith("git/commits/")) return {tree:{sha:"tree"}}
      if(route==="git/trees"){changes=body.tree;return {sha:"new"}}
      if(route==="git/commits") return {sha:"commit"}
      if(route.startsWith("git/trees/")) return {tree:Object.keys(tree).map(path=>({path,sha:path,mode:"100644"}))}
      if(route.startsWith("git/blobs/")) return {encoding:"base64",content:encode(tree[route.slice(10)])}
      if(route.startsWith("contents/")){
        const path=route.slice(9)
        if(body){tree[path]=decode(body.content);revision++;return {}}
        return {content:encode(tree[path]),sha:"blob"}
      }
      assert.ok(route.endsWith("graphql"))
      this.response.statusCode=200
      if(fail) return {errors:[{message:"denied"}]}
      const input=body.variables.input
      assert.equal(input.branch.branchName,"sync-test/SyncTestfixture")
      assert.equal(input.expectedHeadOid,String(revision))
      for(const item of input.fileChanges.additions) tree[item.path]=decode(item.contents)
      return {data:{createCommitOnBranch:{commit:{oid:String(++revision)}}}}
    }
  }
  await run()
  assert.equal(files.size,0)
  assert.ok(deleted)
  assert.equal(tree["scripts/Real.js"],"untouched")
  if(fail) assert.match(report,/denied/)
  else {assert.doesNotMatch(report,/✗/);assert.match(report,/Renombrado/)}
})
