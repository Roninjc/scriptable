// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-green; icon-glyph: shopping-cart;
/**
 * Shopping list widget for Scriptable
 * 
 * Fetches shopping list items from Home Assistant and displays them in a widget.
 * If offline, it shows the last stored list with an "offline" indicator.
 */
const { setWidgetBackground } = importModule('SetWidgetBackground')

const base = "https://haos.milkyhome.eu"
const ha = importModule("HomeAssistant").client(base)
const { palette, color } = importModule("Theme")
const localFm = FileManager.local()
const localDocsDir = localFm.documentsDirectory()
const localShoppinglistFilePath = localFm.joinPath(localDocsDir, "local-shoppinglist.json")

let widget = await createWidget();

if (!config.runsInWidget) {
    await widget.presentSmall();
}

Script.setWidget(widget);
Script.complete();

async function createWidget() {
  
  const { list, offline } = await getShoppinglist()
  const widget = new ListWidget()
  await setWidgetBackground(widget)
  const small = !config.widgetFamily || config.widgetFamily === "small"
  const large = config.widgetFamily === "large"
  const theme = palette()
  const actions = "scriptable:///run?scriptName=Shopping%20actions"
  widget.url = base + "/todo"
  widget.setPadding(12, 12, 12, 12)

  function label(stack, value, size, tint = theme.text, bold = false) {
    const text = stack.addText(value)
    text.font = bold ? Font.boldSystemFont(size) : Font.mediumSystemFont(size)
    text.textColor = tint
    text.lineLimit = 1
    text.minimumScaleFactor = 0.8
  }

  const header = widget.addStack()
  header.centerAlignContent()
  label(header, "Compra", large ? 22 : 17, theme.text, true)
  header.addSpacer(7)
  if (list.lastChanged) label(header, String(list.items.length), 17, theme.accent, true)
  header.addSpacer()
  if (!small && !offline) {
    const button = header.addStack()
    button.url = actions
    label(button, "＋ Añadir / marcar", 14, theme.accent, true)
  }
  widget.addSpacer(6)
  const rows = (large ? 11 : 4) - Number(offline)
  const columns = small ? 1 : 2
  const limit = rows * columns
  const overflow = list.items.length > limit
  const visible = list.items.slice(0, overflow ? limit - 1 : limit)
  if (overflow) visible.push("+" + (list.items.length - visible.length) + " más")
  if (!visible.length) {
    const empty = widget.addText(list.lastChanged ? "Lista vacía" : "Sin datos disponibles")
    empty.font = Font.mediumSystemFont(15)
    empty.textColor = theme.text
  } else {
    for (let i = 0; i < Math.min(rows, visible.length); i++) {
      const row = widget.addStack()
      for (let j = i; j < visible.length; j += rows) {
        const cell = row.addStack()
        if (!small && visible.length > rows) cell.size = new Size(140, 0)
        const more = overflow && j === visible.length - 1
        label(cell, (more ? "" : "○ ") + visible[j], large ? 17 : 15,
          more ? theme.accent : theme.text, more)
      }
      widget.addSpacer(large ? 4 : 2)
    }
  }
  widget.addSpacer()
  if (offline) {
    const warning = color("#964000", "#FFB563")
    label(widget, "Sin conexión", 12, warning, true)
    if (list.lastChanged) {
      const age = new RelativeDateTimeFormatter().string(new Date(list.lastChanged), new Date())
      label(widget, "Actualizado " + age, 11, warning)
    }
  }
  return widget
}

async function getShoppinglist() {
  function validate(list) {
    if (!Array.isArray(list.items) || !list.items.every(item => typeof item === "string" && item.trim()) || !Number.isFinite(Date.parse(list.lastChanged))) {
      throw Error("Invalid shopping list")
    }
    return list
  }
  const cache = importModule("Cache").jsonFile(localShoppinglistFilePath,
    list => ({ time: Date.parse(list.lastChanged), value: validate(list) }),
    record => record.value)
  try {
    const result = await cache.get(0, async () => {
      const state = await ha.state("sensor.shopping_list_items")
      return validate({ items: state.attributes.items, lastChanged: state.last_updated })
    })
    return { list: result.value, offline: result.offline }
  } catch {
    return { list: { items: [] }, offline: true }
  }
}
