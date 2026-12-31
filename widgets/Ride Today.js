// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: teal; icon-glyph: motorcycle;

const secret = importModule("Settings").secret
const key = "ride.oslo.points"
const cache = importModule("Cache")
const now = Date.now()
const minute = 60000
const small = config.widgetFamily === "small"
const large = config.widgetFamily === "large"
const widget = new ListWidget()
await importModule("SetWidgetBackground").setWidgetBackground(widget)
widget.setPadding(13, small ? 11 : 16, 13, small ? 11 : 16)
widget.url = "scriptable:///run?scriptName=Ride%20Today"
widget.refreshAfterDate = new Date(now + 5 * minute)

function parse(raw) {
  const points = JSON.parse(raw)
  if (!Array.isArray(points) || points.length !== 2 || !points.every(p =>
    Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) &&
    p[0] >= 59.82 && p[0] <= 60.02 && p[1] >= 10.65 && p[1] <= 10.95)) throw Error()
  return points.map(([lat,lon]) => "lat=" + lat.toFixed(4) + "&lon=" + lon.toFixed(4))
}
// Apple Maps may use a decimal comma, hemisphere letters, or a URL-encoded pin.
function point(input) {
  let text = input.trim().replace(/[−–]/g,"-")
  if (/^https?:/i.test(text)) {
    const params = text.split("?")[1]?.split("#")[0].split("&") || []
    const fields = {}
    for (const part of params) {
      const [k,v] = part.split("=")
      if (v) fields[k.toLowerCase()] = decodeURIComponent(v.replace(/\+/g," "))
    }
    text = fields.coordinate || fields.destination || fields.daddr || fields.ll || fields.q || ""
  }
  const dms = [...text.matchAll(/(\d+)\s*°\s*(\d+)\s*['′’]\s*(\d+(?:[.,]\d+)?)\s*["″”]?\s*([NSEWØ])/gi)]
  if (dms.length === 2) {
    return dms.map(([,d,m,s,h]) => {
      const seconds = Number(s.replace(",","."))
      if (+m>=60 || seconds>=60) throw Error()
      return (+d + m/60 + seconds/3600) * (/[SW]/i.test(h) ? -1 : 1)
    })
  }
  const match = text.match(/^\s*\(?\s*([+-]?\d{1,3}(?:[.,]\d+)?)\s*°?\s*[Nn]?\s*[,;\s]\s*([+-]?\d{1,3}(?:[.,]\d+)?)\s*°?\s*[EeØø]?\s*\)?\s*$/)
  if (!match) throw Error()
  return match.slice(1).map(n => Number(n.replace(",",".")))
}

async function setup() {
  const saved = JSON.parse(secret.get(key) || "[[],[]]")
  let values = saved.map(p=>p.join(", "))
  let message = "Casa arriba y trabajo abajo. Pega coordenadas o enlaces con un marcador. MET Norway recibirá ambos puntos."
  while (true) {
    const a = new Alert()
    a.title = "Ride Today · Oslo"
    a.message = message
    a.addTextField("Casa · latitud, longitud",values[0])
    a.addTextField("Trabajo · latitud, longitud",values[1])
    a.addAction("Guardar")
    a.addCancelAction("Cancelar")
    if (await a.presentAlert() !== 0) return
    values = [a.textFieldValue(0),a.textFieldValue(1)]
    let raw
    let field = "Casa"
    try {
      if (values[0].trim().startsWith("[[")) {
        raw = values[0]
        parse(raw)
      } else {
        const points = values.map((v,i)=>{
          field = i ? "Trabajo" : "Casa"
          const p = point(v)
          parse(JSON.stringify([p,p]))
          return p
        })
        raw = JSON.stringify(points)
      }
    } catch {
      message = field + " · Copia las coordenadas del marcador de Oslo (p. ej. 59,90; 10,80). Los enlaces acortados sin coordenadas no sirven."
      continue
    }
    for (const id of ["forecast","alerts","radar"]) {
      for (const i of [0,1]) cache.entry("ride-" + id + i).clear()
    }
    secret.set(key,raw)
    return
  }
}
// Match local calendar slots across daylight saving changes.
const clock = new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Oslo",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"})
function local(t) {
  const [day,time] = clock.format(t).replace(",","").split(" ")
  return {day,time}
}
function schedule() {
  const {day,time} = local(now)
  const current = {at:now,title:"Ahora",origin:0}
  if (["Sat","Sun"].includes(day)) return [current,{at:now+60*minute,title:"En 1 h",origin:0}]
  const next = []
  for (let t = Math.floor(now/minute)*minute; next.length < 2 && t < now+96*60*minute; t += 30*minute) {
    const slot = t - t % (30*minute)
    if (slot + minute <= now) continue
    const l = local(slot)
    if (["Sat","Sun"].includes(l.day)) continue
    if (l.time === "08:30" || l.time === "16:00") {
      const origin = Number(l.time === "16:00")
      next.push({at:slot,title:l.time + " · " + (l.day !== day ? (l.day === "Mon" ? "Lun" : "Mañana") : origin ? "Vuelta" : "Ida"),origin})
    }
  }
  if (time <= "08:30" || time === "16:00") return next
  current.origin = Number(time < "16:00")
  return [current,next[0]]
}

async function read(id,url,ttl,convert) {
  const store = cache.entry("ride-" + id)
  const old = store.read()
  if (old?.value?.until > now) return old.value
  try {
    const req = new Request(url)
    req.headers = {"User-Agent":"RideToday/1.0 https://github.com/RoninJc/scriptable"}
    req.timeoutInterval = 5
    const body = await req.loadJSON()
    if (req.response.statusCode !== 200) throw Error()
    const headers = req.response.headers || {}
    const until = Math.max(now+ttl*minute,Date.parse(headers.Expires || headers.expires) || 0)
    const result = {until,at:now,data:convert(body)}
    try { store.write(result) } catch {}
    return result
  } catch {
    return old && now-old.time < 90*minute ? {...old.value,stale:true} : null
  }
}
const root = "https://api.met.no/weatherapi/"
function series(body,radar) {
  const {meta,timeseries} = body.properties
  const age = now-Date.parse(meta.updated_at)
  if (!Number.isFinite(age) || age > (radar ? 20 : 180)*minute || !timeseries.length ||
      (radar && meta.radar_coverage !== "ok")) throw Error()
  return timeseries.slice(0,90).map(({time,data}) => {
    const d = data.instant.details
    return {t:Date.parse(time),temp:d.air_temperature,wind:d.wind_speed,gust:d.wind_speed_of_gust,
      rate:d.precipitation_rate,mm:data.next_1_hours?.details.precipitation_amount,code:data.next_1_hours?.summary?.symbol_code}
  })
}
async function weather(points) {
  const slots = schedule()
  const feeds = await Promise.all(points.map(async (point,i) => {
    const [forecast,alerts,radar] = await Promise.all([
      read("forecast"+i,root+"locationforecast/2.0/complete?"+point,30,b=>series(b,false)),
      read("alerts"+i,root+"metalerts/2.0/current.json?"+point,5,b=>b.features.map(f=>({
        start:Date.parse(f.when.interval[0]),end:Date.parse(f.when.interval[1]),event:f.properties.event
      }))),
      slots.some(s=>s.origin===i && s.at-now<120*minute) || (large && i===slots[0].origin)
        ? read("radar"+i,root+"nowcast/2.0/complete?"+point,5,b=>series(b,true)) : null
    ])
    return {forecast,alerts,radar}
  }))
  const road = await read("road","https://ogckart-sn1.atlas.vegvesen.no/ogc/features/v1/collections/datex_3_1%3AWeatherSimple/items?f=application%2Fgeo%2Bjson&bbox=10.65,59.82,10.95,60.02&limit=100",10,b=>{
    const p = b.features.find(f=>f.properties.locationDescription==="Rv 4 Linderud").properties
    if (!String(p.roadSurfaceTemperature ?? "").trim() || !Number.isFinite(+p.roadSurfaceTemperature)) throw Error()
    return {temp:+p.roadSurfaceTemperature,t:Date.parse(p.measurementTime)}
  })
  const age = Math.floor((now-road?.data.t)/minute)
  const surface = age>=0 && age<=30 && !road.stale ? road.data.temp : null
  const rides = slots.map(slot=>{
    const {forecast,radar} = feeds[slot.origin]
    const hour = forecast?.data.find(x=>x.t<=slot.at && slot.at-x.t<60*minute)
    const near = radar && !radar.stale && radar.data.find(x=>Math.abs(x.t-slot.at)<=3*minute)
    const rate = Number.isFinite(near?.rate)
    return {...slot,...hour,rain:rate ? near.rate : hour?.mm,unit:rate ? " mm/h" : " mm/1 h"}
  })
  const events = feeds.flatMap(f=>f.alerts?.data || []).filter(a=>slots.some(s=>a.start<s.at+6*minute && a.end>s.at))
  const stale = feeds.flatMap(f=>[f.forecast,f.alerts]).filter(f=>f?.stale)
  const snow = events.some(e=>/snow/i.test(e.event))
  const ice = events.some(e=>/ice|freez|icing/i.test(e.event)) ||
    rides.some(r=>/snow|sleet/i.test(r.code) || r.temp<=3 && Number.isFinite(r.temp)) || (surface!=null && surface<=1)
  const incomplete = feeds.some(f=>!f.alerts || !f.forecast) || rides.some(r=>![r.temp,r.wind,r.rain].every(Number.isFinite))
  const wet = rides.some(r=>r.rain>0)
  const status = snow ? "Aviso de nieve" : ice ? "Posible hielo" : events.length ? "Aviso MET" : stale.length ? "Copia" :
    incomplete ? "Sin datos" : rides.some(r=>r.gust>=12) ? "Rachas" : wet ? "Precipitación" : "Sin lluvia"
  const note = stale.length ? "Copia · " + Math.ceil((now-Math.min(...stale.map(f=>f.at)))/minute) + " min" :
    incomplete ? "Datos incompletos" : surface==null ? "Asfalto sin datos" : "Linderud " + fmt(surface) + "° · " + age + " min"
  draw(rides,status,note,feeds[slots[0].origin].radar)
}
function fmt(v) { return Number.isFinite(v) ? String(v).replace(".",",") : "—" }
function label(parent,text,size,bold=false) {
  const t = parent.addText(text)
  t.font = bold ? Font.boldSystemFont(size) : Font.mediumSystemFont(size)
  t.textColor = Color.white()
  t.lineLimit = 1
  t.minimumScaleFactor = 0.72
  return t
}
function draw(rides,status,note,radar) {
  const header = widget.addStack()
  header.centerAlignContent()
  label(header,small?"RIDE":"RIDE TODAY",11,true)
  header.addSpacer()
  const badge = header.addStack()
  badge.setPadding(4,7,4,7)
  badge.cornerRadius = 12
  badge.backgroundColor = new Color((status==="Posible hielo" || status==="Aviso de nieve")?"#8B2545":"#10233B",0.85)
  label(badge,status,11,true)
  widget.addSpacer()
  const row = widget.addStack()
  for (const [i,r] of rides.entries()) {
    if (small && i) break
    if (i) row.addSpacer()
    const col = row.addStack()
    col.layoutVertically()
    label(col,r.title,12,true)
    const metrics = col.addStack()
    metrics.centerAlignContent()
    label(metrics,fmt(r.temp)+"°",32).font = Font.lightSystemFont(32)
    metrics.addSpacer(6)
    const info = metrics.addStack()
    info.layoutVertically()
    label(info,fmt(r.rain)+r.unit,11)
    label(info,fmt(r.wind)+" m/s",11)
  }
  if (large) {
    widget.addSpacer()
    label(widget,"Lluvia desde ahora · mm/h",13,true)
    const bars = widget.addStack()
    for (let i=0;i<12;i++) {
      const entry = radar && !radar.stale && radar.data[i]
      const cell = bars.addStack()
      cell.layoutVertically()
      cell.size = new Size(18,52)
      cell.addSpacer()
      if (Number.isFinite(entry?.rate)) {
        const bar = cell.addStack()
        bar.size = new Size(16,Math.min(50,2+entry.rate*18))
        bar.backgroundColor = new Color("#99E8FF")
        bar.addSpacer()
      } else label(cell,"—",10)
      if (i<11) bars.addSpacer()
    }
    label(widget,"12 intervalos de 5 min · " + (radar && !radar.stale ? local(radar.data[0].t).time : "Sin radar"),11)
    widget.addSpacer()
    label(widget,"Rachas · "+rides.map(r=>fmt(r.gust)+" m/s").join("   /   "),13)
  }
  widget.addSpacer()
  label(widget,note,11,true)
  const credits = widget.addStack()
  label(credits,"MET Norway · Vegvesen",10)
  if (!small) {
    credits.addSpacer()
    label(credits,"Oslo · " + local(now).time,10)
  }
}
if (config.runsInApp && (!secret.get(key) || args.queryParameters?.setup)) await setup()
if (secret.get(key)) await weather(parse(secret.get(key)))
else label(widget,"Configura Ride Today en Scriptable Manager",14).lineLimit = 3
Script.setWidget(widget)
if (config.runsInApp) await widget.presentMedium()
Script.complete()
