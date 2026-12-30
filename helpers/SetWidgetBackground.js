// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: blue; icon-glyph: cog;

let bgConf = null
try {
  bgConf = importModule('BackgroundConfig')
} catch (e) {
  console.warn(`[WIDGETBACKGROUND] BackgroundConfig unavailable, image backgrounds disabled: ${e}`)
}

// Active key from defbg.txt, then registry defaultKey; '' when unresolvable.
const resolveActiveKey = async () => {
  if (!bgConf) return ''
  try {
    const key = await bgConf.getActiveKey()
    if (key) return key
    return (await bgConf.load()).defaultKey || ''
  } catch (e) {
    console.warn(`[WIDGETBACKGROUND] Error resolving active key: ${e}`)
    return ''
  }
}

// Each stop contains its light and dark appearance.
const gradients = {
  sky: [["244B60","0C1E2C"],["506F85","1E4252"],["996D64","694F69"]],
  ocean: [["113F67","061B36"],["086A77","083F51"],["228476","0B5E56"]],
  sunset: [["582E61","281635"],["97405C","602343"],["BC602D","883C28"]],
  midnight: [["162958","070D21"],["423C83","21194C"],["695396","45316C"]]
}
const names = Object.keys(gradients)
const preference = "widgets.defaultGradient"
function defaultGradient() {
  try {
    const value = Keychain.contains(preference) && Keychain.get(preference)
    if (names.includes(value)) return value
  } catch (_) {}
  return "sky"
}
function saveGradient(name) {
  if (!names.includes(name)) throw Error("Unknown gradient")
  Keychain.set(preference, name)
}
function applyGradient(widget, name) {
  const gradient = new LinearGradient()
  gradient.startPoint = new Point(0, 0)
  gradient.endPoint = new Point(1, 1)
  gradient.locations = [0, 0.62, 1]
  gradient.colors = gradients[name].map(([light,dark]) =>
    Color.dynamic(new Color("#" + light), new Color("#" + dark)))
  widget.backgroundGradient = gradient
  return "gradient"
}

async function setWidgetBackground(widget, parameter = args.widgetParameter) {
  if (!widget) return
  const input = String(parameter || "").trim().toLowerCase()
  if (/^(top|middle|bottom)(\/(left|right))?$/.test(input) && config.widgetFamily) {
    const key = await resolveActiveKey()
    if (key) {
      try {
        const mode = Device.isUsingDarkAppearance() ? "dark" : "light"
        const {fm, backgroundsRoot} = bgConf
        const path = fm.joinPath(backgroundsRoot, config.widgetFamily + "/" + input + "/" + key + "-" + mode + ".jpg")
        if (fm.fileExists(path)) {
          if (fm.isFileStoredIniCloud(path)) await fm.downloadFileFromiCloud(path)
          const image = fm.readImage(path)
          if (image) {
            widget.backgroundImage = image
            return "image"
          }
        }
      } catch (_) { /* Missing or evicted crop. Use the user's gradient. */ }
    }
  }
  if (/^#?([a-f0-9]{3}|[a-f0-9]{6})$/.test(input)) {
    widget.backgroundColor = new Color(input)
    return "color"
  }
  if (["black","white","gray","red","green","blue","orange","yellow","purple","pink","brown","cyan","magenta","clear"].includes(input)
      && typeof Color[input] === "function") {
    widget.backgroundColor = Color[input]()
    return "color"
  }
  const selected = names.find(name => input === "gradient:" + name)
  return applyGradient(widget, selected || defaultGradient())
}
module.exports = { setWidgetBackground, names, defaultGradient, saveGradient }
