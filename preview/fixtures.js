// Synthetic data only. Build fresh objects because widgets mutate their inputs.
function fixtures(index = 0) {
  const url = 'https://example.invalid/v1/homelab'
  const data = {
    version: 1, at: new Date(Date.now() - (index === 2 ? 900000 : 60000)).toISOString(),
    pve: { status: 'ok', cpu: 21 }, pve02: { status: 'ok', ram: 67 },
    services: { status: index === 1 ? 'down' : 'ok' }
  }
  const sample = {
    at: Date.now() - 900000, lock:'locked', door:'off', balcony:index === 1 ? null : 'off',
    climate:[22.4,42,21.8,39], lights:['on','off','off','on'], batteries:['off','off']
  }
  const summary = { lock:sample.lock, door:sample.door, since:null, balcony:sample.balcony,
    climate:sample.climate, lights:[1,0,0,1], batteries:[0,index===1 ? 1 : 0] }
  const entity_id = 'sensor.scriptable_home_status'
  return {
    files: {
      ...(index === 2 ? {'/mock/Documents/cache-home-status.json':JSON.stringify({time:sample.at,value:sample})} : {}),
      '/mock/Library/homelab-v1.json': JSON.stringify({ url, data })
    },
    keychain: new Map([['homelab.v1.url', url], ['haos','preview'], ['home.status.entities','https://example.invalid']]),
    request(req) {
      if (index === 2) throw Error('offline')
      if (req.url.endsWith('/api/states/' + entity_id)) return { body: {entity_id,state:'v1:'+JSON.stringify(summary)} }
      if (req.url === url) return { body: data }
      throw Error('Unknown fixture')
    }
  }
}
module.exports = { fixtures }
