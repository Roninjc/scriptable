// Compact gallery using the same widget runtime as preview.js.
const fs = require('node:fs')
const { runWidget } = require('./scriptable-mock')
const { fixtures } = require('./fixtures')

async function gallery() {
  const ride = process.argv.includes('--ride')
  const file = require.resolve(ride ? '../widgets/Ride Today.js' : '../widgets/Home Status.js')
  const scenario = ride ? require('./ride-fixtures').rideFixtures : fixtures
  let html = `<!doctype html><meta charset="utf-8"><style>
  body{margin:0;font-family:system-ui}section{display:flex;gap:12px;flex-wrap:wrap;margin:10px 0 18px}
  .widget{border-radius:22px;overflow:hidden;box-shadow:0 0 0 1px #8797a444,0 3px 8px #14263712}
  button{font:inherit;border:0;padding:7px 13px;border-radius:20px;background:var(--secondary,#8882);color:inherit}
  button.active{background:#126d60;color:white}nav{display:flex;gap:6px;font-size:13px}
  </style><nav></nav>`
  for (const [i,title] of ['Normal','Avisos','Sin conexión'].entries()) {
    html += `<article data-title="${title}" ${i===(ride?0:1)?'':'hidden'}>`
    for (const family of ['small','medium','large']) {
      html += '<section>'
      for (const theme of ['light','dark'])
        html += (await runWidget(file,{...scenario(i),theme,family})).html
      html += '</section>'
    }
    html += '</article>'
  }
  html += `<script>
  const pages = [...document.querySelectorAll('article')]
  for (const page of pages) {
    const b = document.createElement('button')
    b.textContent = page.dataset.title
    b.classList.toggle('active',!page.hidden)
    b.onclick = () => {
      pages.forEach(p => p.hidden = p !== page)
      document.querySelectorAll('button').forEach(x => x.classList.toggle('active',x === b))
    }
    document.querySelector('nav').append(b)
  }
  </script>`
  fs.mkdirSync(__dirname+'/out',{recursive:true})
  fs.writeFileSync(__dirname+(ride?'/out/ride-today.html':'/out/home-status.html'),html)
}
gallery().catch(err => {console.error(err); process.exitCode = 1})
