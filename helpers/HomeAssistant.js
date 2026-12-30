// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: blue; icon-glyph: cog;

function client(baseUrl, key = "haos", timeout = 5) {
  if (!/^https?:\/\/[^/]+/i.test(baseUrl)) throw Error("Invalid HA URL")
  async function request(path, body) {
    const token = importModule("Settings").secret.get(key)
    if (!token) throw Error("Missing Home Assistant token")
    const req = new Request(baseUrl.replace(/\/+$/, "") + "/api/" + path)
    req.timeoutInterval = timeout
    req.headers = {
      Authorization: /^Bearer /i.test(token) ? token : "Bearer " + token,
      "Content-Type": "application/json"
    }
    if (body !== undefined) {
      req.method = "POST"
      req.body = JSON.stringify(body)
    }
    const result = await req.loadJSON()
    const status = req.response.statusCode
    if (!(status >= 200 && status < 300)) throw Error("HA HTTP " + status)
    return result
  }
  return {
    states: () => request("states"),
    state: id => request("states/" + encodeURIComponent(id)),
    call: (domain, service, data = {}) =>
      request("services/" + encodeURIComponent(domain) + "/" + encodeURIComponent(service), data)
  }
}
module.exports = { client }
