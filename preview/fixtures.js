// Synthetic data only. Build fresh objects because widgets mutate their inputs.
function fixtures(index = 0) {
  const url = 'https://example.invalid/v1/homelab'
  const data = {
    version: 1, at: new Date(Date.now() - (index === 2 ? 900000 : 60000)).toISOString(),
    pve: { status: 'ok', cpu: 21 }, pve02: { status: 'ok', ram: 67 },
    services: { status: index === 1 ? 'down' : 'ok' }
  }
  const ids = {
    security: ['lock.demo','binary_sensor.front','binary_sensor.balcony'],
    climate: ['sensor.t1','sensor.h1','sensor.t2','sensor.h2'],
    lights: ['light.a','light.b','light.c','light.d'],
    batteries: ['binary_sensor.low','sensor.battery']
  }
  const sample = {
    at: Date.now() - 900000, lock:'locked', door:'off', balcony:index === 1 ? null : 'off',
    climate:[22.4,42,21.8,39], lights:['on','off','off','on'], batteries:['off','off']
  }
  const values = [sample.lock,sample.door,sample.balcony,...sample.climate,...sample.lights,'off',index === 1 ? 15 : 80]
  const states = Object.values(ids).flat().map((entity_id,i) => ({entity_id,state:String(values[i])}))
  return {
    files: {
      ...(index === 2 ? {'/mock/Documents/cache-home-status.json':JSON.stringify({time:sample.at,value:sample})} : {}),
      '/mock/Library/homelab-v1.json': JSON.stringify({ url, data })
    },
    keychain: new Map([['homelab.v1.url', url], ['haos','preview'], ['home.status.entities',JSON.stringify({base:'https://example.invalid',...ids})]]),
    request(req) {
      if (index === 2) throw Error('offline')
      if (req.url.endsWith('/api/states')) return { body: states }
      if (req.url === url) return { body: data }
      throw Error('Unknown fixture')
    }
  }
}
module.exports = { fixtures }
