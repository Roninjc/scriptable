// Synthetic data only. Build fresh objects because widgets mutate their inputs.
function fixtures(index = 0) {
  const servers = ['Web', 'API'].map(title => ({ title, url: 'https://example.invalid/' + title, status: null }))
  const local = { items: ['Pan', 'Leche'], lastChanged: new Date(Date.now() - 3600000).toISOString() }
  return {
    files: { '/mock/Documents/local-shoppinglist.json': JSON.stringify(local) },
    modules: { ServersList: servers },
    keychain: new Map([['haos', 'Bearer preview']]),
    request(req) {
      if (index === 2) throw Error('offline')
      if (req.url.endsWith('/states/sensor.shopping_list_items')) {
        const items = index === 1 ? [] : ['Arroz', 'Tomates', 'Café']
        return { body: { attributes: { items }, last_updated: new Date().toISOString() } }
      }
      if (servers.some(s => s.url === req.url)) {
        return { statusCode: index === 1 && req.url.endsWith('/API') ? 503 : 200 }
      }
      throw Error('Unknown fixture')
    }
  }
}
module.exports = { fixtures }
