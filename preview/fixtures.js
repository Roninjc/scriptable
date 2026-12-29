// Synthetic data only. Build fresh objects because widgets mutate their inputs.
function fixtures(index = 0) {
  const url = 'https://example.invalid/v1/homelab'
  const data = {
    version: 1, at: new Date(Date.now() - (index === 2 ? 900000 : 60000)).toISOString(),
    pve: { status: 'ok', cpu: 21 }, pve02: { status: 'ok', ram: 67 },
    services: { status: index === 1 ? 'down' : 'ok' }
  }
  const local = { items: ['Pan', 'Leche'], lastChanged: new Date(Date.now() - 3600000).toISOString() }
  return {
    files: {
      '/mock/Documents/local-shoppinglist.json': JSON.stringify(local),
      '/mock/Library/homelab-v1.json': JSON.stringify({ url, data })
    },
    keychain: new Map([['homelab.v1.url', url], ['haos', 'Bearer preview']]),
    request(req) {
      if (index === 2) throw Error('offline')
      if (req.url.endsWith('/states/sensor.shopping_list_items')) {
        const items = index === 1 ? [] : ['Arroz', 'Tomates', 'Café']
        return { body: { attributes: { items }, last_updated: new Date().toISOString() } }
      }
      if (req.url === url) return { body: data }
      throw Error('Unknown fixture')
    }
  }
}
module.exports = { fixtures }
