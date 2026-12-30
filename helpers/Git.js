// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-blue; icon-glyph: cog;

module.exports.computeHash = (str) => {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const chr = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + chr;
    hash |= 0;
  }
  return hash.toString(16);
}


module.exports.loadFmJSON = (fm, path) => {
  if (!fm.fileExists(path)) return {};
  try {
    return JSON.parse(fm.readString(path));
  } catch (e) {
    console.error(`Error parsing JSON at ${path}:`, e);
    return {};
  }
}

module.exports.errorAlert = async (title, message) => {
  const alert = new Alert();
  alert.title = title;
  alert.message = message;
  alert.addAction("OK");
  await alert.present();
}

async function fetchAndDecodeGitHubFile(githubToken, githubRepo, path, BRANCH) {
  if (!githubToken || !githubRepo || !path || !BRANCH) {
    const missing = [];
    if (!githubToken) missing.push("githubToken");
    if (!githubRepo) missing.push("githubRepo");
    if (!path) missing.push("path");
    if (!BRANCH) missing.push("BRANCH");
    throw new Error(`Missing parameters for fetchAndDecodeGitHubFile: ${missing.join(", ")}`);
  }
  const apiUrl = `https://api.github.com/repos/${githubRepo}/contents/${path}?ref=${BRANCH}`;
  const req = new Request(apiUrl);
  req.headers = { Authorization: `token ${githubToken}`, "User-Agent": "ScriptablePull" };
  const res = await req.loadJSON();
  if (!res.content) throw new Error(`No content found at ${apiUrl}`);
  const base64Content = res.content.replace(/\n/g, '');
  return Data.fromBase64String(base64Content).toRawString();
}

module.exports.fetchGitHubFile = async (githubToken, githubRepo, path, BRANCH) => {
  const decoded = await fetchAndDecodeGitHubFile(githubToken, githubRepo, path, BRANCH);
  return decoded;
}

module.exports.fetchGitHubJSON = async (githubToken, githubRepo, path, BRANCH) => {
  const decoded = await fetchAndDecodeGitHubFile(githubToken, githubRepo, path, BRANCH);
  return JSON.parse(decoded);
}

const types = ["script", "helper", "widget"]
const fold = name => name.normalize("NFC").toLowerCase()
const hash = module.exports.computeHash

function classify(local, remote, base) {
  if (local === remote) return "Equal"
  if (remote == null) return base ? "Removed upstream" : "New local"
  if (local == null) return base ? "Missing locally" : "Install"
  if (hash(local) === base) return "Download"
  if (hash(remote) === base) return "Upload"
  return "Conflict"
}
module.exports.classify = classify

const labels = {
  Conflict: "⚠️ Conflict",
  "Removed upstream": "🗑️ Removed upstream",
  Archive: "📦 Archive",
  "Missing locally": "📱 Missing locally",
  Download: "⬇️ Download",
  Install: "➕ Install",
  Upload: "⬆️ Upload",
  "New local": "🆕 New local",
  Equal: "🏷️ Metadata only"
}

function versions(row) {
  const local = row.localVersion
  const remote = row.remoteVersion
  if (row.action === "Upload")
    return (remote ? "v" + remote + " → " : "") + "v" + row.entry.version
  if (row.status === "Equal" && row.remote === null) return "Clear stale record"
  if (local && local === remote) {
    if (row.status === "Equal") return ""
    if (row.status === "Download") return "v" + local + " · Modified"
    if (row.status === "Upload") return "v" + local + " · Local edits"
    if (row.status === "Conflict") return "v" + local + " · Different content"
  }
  if (local && remote && ["Download", "Equal"].includes(row.status))
    return local + " → " + remote
  return [local && "📱 " + local, remote && "☁️ " + remote].filter(Boolean).join("  ")
}

function formatSummary(rows) {
  const groups = new Map()
  for (const row of rows) {
    const key = row.action === "Archive" || row.action === "Upload" ? row.action
      : row.action === "Download" && row.status !== "Install" ? "Download" : row.status
    if (!groups.has(key)) groups.set(key, [])
    const detail = versions(row)
    const warning = row.status === "Conflict" && row.action ? "⚠️ " : ""
    groups.get(key).push(warning + row.name + (detail ? " · " + detail : ""))
  }
  return Object.keys(labels).filter(key => groups.has(key)).map(key => {
    const names = groups.get(key)
    return labels[key] + " (" + names.length + ")\n" + names.join("\n")
  }).join("\n\n")
}
module.exports.formatSummary = formatSummary

async function choose(title, message, actions) {
  const alert = new Alert()
  alert.title = title
  alert.message = message
  for (const action of actions) alert.addAction(action)
  alert.addCancelAction("Cancel")
  return actions[await alert.presentSheet()]
}

function publicNames(cfg, ...maps) {
  const blocked = new Set(["ServersList", ...(cfg.PRIVATE_FILES || [])].flatMap(name => [fold(name), fold(name).replace(/\.js$/, "")]))
  for (const map of maps) {
    for (const name of Object.keys(map)) {
      if (!types.includes(map[name]?.type)) blocked.add(fold(name))
    }
  }
  return name => {
    const key = fold(name)
    if (blocked.has(key) || /[\\/:\x00-\x1f]|^\.|secret|password|token|private|credential|\.local$/i.test(name) ||
        !name || name in Object.prototype) return false
    return true
  }
}
module.exports.publicNames = publicNames

module.exports.runSync = run
async function run(mode, sandbox) {
  const prompt = sandbox ? sandbox.choose : choose
  let fm
  if (sandbox) fm = FileManager.iCloud()
  else try {
    fm = FileManager.iCloud()
    fm.documentsDirectory()
  } catch (_) { fm = FileManager.local() }
  const path = file => fm.joinPath(sandbox ? sandbox.root : fm.documentsDirectory(), file)
  async function read(file) {
    if (!fm.fileExists(path(file))) return null
    if (fm.isFileStoredIniCloud(path(file))) await fm.downloadFileFromiCloud(path(file))
    const value = fm.readString(path(file))
    if (typeof value !== "string") throw Error("Cannot read " + file)
    return value
  }
  const cfg = JSON.parse(await read("config/config.json"))
  const repo = cfg.GITHUB_USER + "/" + (cfg.GITHUB_REPO || "scriptable")
  const branch = cfg.BRANCH || "main"
  const manifest = cfg.META_FILE || "config/scripts-meta.json"
  const state = "config/scripts-meta.json"
  const before = await read(state)
  const parsed = JSON.parse(before ?? "{}")
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw Error("Invalid local metadata")
  const base = Object.assign(Object.create(null), parsed)
  const token = Keychain.get("github_scriptable_token")
  if (!token) throw Error("Missing GitHub token")
  async function api(route, body) {
    const req = new Request("https://api.github.com/" + (body ? "graphql" : "repos/" + repo + "/" + route))
    req.headers = { Authorization: "Bearer " + token, "User-Agent": "ScriptableSync", "Content-Type": "application/json" }
    if (body) {
      req.method = "POST"
      req.body = JSON.stringify(body)
    }
    const result = await req.loadJSON()
    if (req.response.statusCode !== 200 || result.errors)
      throw Error(result.errors?.[0]?.message || result.message || "GitHub request failed")
    return result
  }
  const head = async () => (await api("git/ref/heads/" + branch.split("/").map(encodeURIComponent).join("/"))).object.sha
  const oid = await head()
  const commit = await api("git/commits/" + oid)
  const tree = await api("git/trees/" + commit.tree.sha + "?recursive=1")
  if (tree.truncated || !tree.tree.length) throw Error("Incomplete Git tree")
  async function blob(item) {
    if (!item || item.mode !== "100644" && item.mode !== "100755") throw Error("Missing or unsafe Git file")
    const data = await api("git/blobs/" + item.sha)
    if (data.encoding !== "base64" || typeof data.content !== "string") throw Error("Invalid Git blob")
    const text = Data.fromBase64String(data.content.replace(/\s/g, "")).toRawString()
    if (typeof text !== "string") throw Error("Invalid text")
    return text
  }
  const meta = JSON.parse(await blob(tree.tree.find(i => i.path === manifest)))
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) throw Error("Invalid manifest")
  const allowed = publicNames(cfg, meta, base)
  const files = new Map()
  const names = new Map()
  function include(name) {
    if (sandbox && !sandbox.names.includes(name)) return false
    const key = fold(name)
    if (!allowed(name)) return false
    if (names.has(key) && names.get(key) !== name) throw Error("Ambiguous name " + name)
    names.set(key, name)
    return true
  }
  for (const item of tree.tree) {
    const match = /^(script|widget|helper)s\/([^/]+)\.js$/.exec(item.path)
    if (!match || !include(match[2])) continue
    if (files.has(match[2])) throw Error("Duplicate " + match[2])
    files.set(match[2], { ...item, kind: match[1] })
  }
  for (const name of [...Object.keys(base), ...(cfg.PUBLISH_FILES || [])]) include(name)
  const rows = []
  for (const name of names.values()) {
    const item = files.get(name)
    const local = await read(name + ".js")
    const remote = item ? await blob(item) : null
    const status = classify(local, remote, base[name]?.hash)
    const entry = item && { ...meta[name], type: item.kind, hash: hash(remote) }
    if (status === "Equal" && JSON.stringify(entry) === JSON.stringify(base[name])) continue
    const actions = []
    if (status === "Equal") actions.push("Metadata only")
    else {
      if (mode !== "Push" && item && status !== "Upload") actions.push("Download")
      if (mode !== "Push" && status === "Removed upstream") actions.push("Archive")
      if (mode !== "Pull" && (status === "Upload" || status === "New local")) actions.push("Upload")
    }
    rows.push({ name, local, remote, status, entry, actions,
      localVersion: base[name]?.version, remoteVersion: entry?.version })

  }
  const summary = formatSummary(rows)
  if (!rows.length) return "Up to date"
  const review = await prompt(mode + " (" + rows.length + ") · " + repo + " @ " + branch, summary, ["Select individually", "Safe downloads and metadata only"])
  if (!review) return
  const selected = []
  for (const row of rows) {
    if (!row.actions.length) continue
    if (review === "Select individually") {
      const detail = [labels[row.status], versions(row)]
      if (row.local != null && row.actions.includes("Download"))
        detail.push("Download replaces the local copy after backup.")
      if (row.actions.includes("Archive"))
        detail.push("Archive removes the local copy after backup.")
      row.action = await prompt(row.name, detail.filter(Boolean).join("\n"), [...row.actions, "Skip"], row.status)
      if (!row.action) return
      if (row.action === "Skip") continue
    } else if (["Install", "Download", "Equal"].includes(row.status)) {
      row.action = row.actions[0]
    } else continue
    if (row.action === "Upload") {
      const type = row.entry?.type || await prompt(row.name, "Publish new file", types)
      if (!type) return
      const version = (row.entry?.version || "1.0.0").split(".").map(Number)
      if (row.entry) {
        const bump = await prompt(row.name, "Version bump", ["patch", "minor", "major"])
        if (!bump) return
        const index = ["major", "minor", "patch"].indexOf(bump)
        version[index]++
        version.fill(0, index + 1)
      }
      row.entry = { ...row.entry, type, version: version.join("."), hash: hash(row.local), lastUpdated: new Date().toISOString() }
    }
    selected.push(row)
  }
  if (!selected.length) return "Nothing selected"
  const report = formatSummary(selected)
  if (!await prompt("Confirm " + branch + " (" + selected.length + ")", report, ["Apply"])) return
  if (await head() !== oid) throw Error("Branch changed. Run Sync again.")
  const disk = FileManager.local()
  const folder = disk.joinPath(sandbox ? sandbox.backups : disk.documentsDirectory(), "SyncBackups/" + Date.now())
  disk.createDirectory(folder, true)
  function backup(file, value) {
    const target = disk.joinPath(folder, file + ".bak")
    disk.writeString(target, value)
    if (disk.readString(target) !== value) throw Error("Backup failed")
  }
  if (before !== null) backup("scripts-meta.json", before)
  async function check(row) {
    if (await read(row.name + ".js") !== row.local) throw Error(row.name + " changed locally")
  }
  const additions = []
  function add(path, text) {
    additions.push({ path, contents: Data.fromString(text).toBase64String() })
  }
  for (const row of selected) {
    await check(row)
    if (row.action === "Upload") {
      meta[row.name] = row.entry
      add(row.entry.type + "s/" + row.name + ".js", row.local)
    }
    if (row.local !== null && ["Archive", "Download"].includes(row.action)) backup(row.name + ".js", row.local)
  }
  // Another run may have completed while the review sheet was open.
  if (await read(state) !== before) throw Error("Local metadata changed")
  if (additions.length) {
    add(manifest, JSON.stringify(meta, null, 2) + "\n")
    const result = await api("", {
      query: "mutation($input:CreateCommitOnBranchInput!){createCommitOnBranch(input:$input){commit{oid}}}",
      variables: { input: {
        branch: { repositoryNameWithOwner: repo, branchName: branch },
        expectedHeadOid: oid, message: { headline: "Sync Scriptable from iOS" },
        fileChanges: { additions }
      } }
    })
    if (!result.data?.createCommitOnBranch?.commit?.oid) throw Error("Unconfirmed commit")
  }
  for (const row of selected) {
    await check(row)
    const file = row.name + ".js"
    if (row.action === "Archive") fm.remove(path(file))
    if (row.action === "Download") fm.writeString(path(file), row.remote)
    if (await read(file) !== (row.action === "Upload" ? row.local : row.remote)) throw Error("Verification failed for " + file)
    if (row.entry) base[row.name] = row.entry
    else delete base[row.name]
  }
  if (await read(state) !== before) throw Error("Local metadata changed")
  const next = JSON.stringify(base, null, 2) + "\n"
  fm.writeString(path(state), next)
  if (await read(state) !== next) throw Error("Metadata verification failed")
  return report + "\n" + folder
}

module.exports.sync = async mode => {
  try {
    const report = await run(mode)
    if (report) await module.exports.errorAlert(mode, report)
  } catch (error) {
    await module.exports.errorAlert("Sync stopped", error.message + "\nCheck GitHub and local SyncBackups before retrying.")
  }
}
