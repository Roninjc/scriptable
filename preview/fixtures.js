// Synthetic data only. Build fresh objects because widgets mutate their inputs.
function fixtures(index = 0) {
  const url = 'https://example.invalid/v1/homelab'
  const data = {
    version: 1, at: new Date(Date.now() - (index === 2 ? 900000 : 60000)).toISOString(),
    pve: { status: 'ok', cpu: 21 }, pve02: { status: 'ok', ram: 67 },
    services: { status: index === 1 ? 'down' : 'ok' }
  }
  return {
    files: {
      '/mock/Library/homelab-v1.json': JSON.stringify({ url, data })
    },
    keychain: new Map([['homelab.v1.url', url]]),
    request(req) {
      if (index === 2) throw Error('offline')
      if (req.url === url) return { body: data }
      throw Error('Unknown fixture')
    }
  }
}
module.exports = { fixtures }
