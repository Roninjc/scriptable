const fs = require("node:fs")
const { createRuntime, runWidget } = require("./scriptable-mock")
const { fixtures } = require("./fixtures")

async function gallery() {
  const file = require.resolve("../widgets/Home Status.js")
  const { names } = createRuntime().importModule("SetWidgetBackground")
  let html = `<!doctype html><html lang="es"><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Degradados de Scriptable</title><style>
  body{margin:0;font:14px system-ui,sans-serif}
  section{display:flex;flex-wrap:wrap;gap:12px}
  h2{font-size:15px;margin:15px 0 6px}code{font-size:12px;opacity:.75;margin-left:10px;font-weight:400}
  .widget{border-radius:23px;overflow:hidden}
  figure{margin:0}figcaption{font-size:12px;opacity:.75;margin:0 0 4px}
  </style>`
  for (const name of names) {
    const widgetParameter = "gradient:" + name
    html += '<h2>' + name[0].toUpperCase() + name.slice(1) + '<code>' + widgetParameter + '</code></h2><section>'
    for (const theme of ["light","dark"]) {
      const result = await runWidget(file,{...fixtures(), family:"medium", theme, widgetParameter})
      html += '<figure><figcaption>' + (theme === "light" ? "Claro" : "Oscuro") + '</figcaption>' + result.html + '</figure>'
    }
    html += '</section>'
  }
  fs.mkdirSync(__dirname + "/out",{recursive:true})
  fs.writeFileSync(__dirname + "/out/gradients.html",html + '</html>')
}
gallery().catch(error => { console.error(error); process.exitCode = 1 })
