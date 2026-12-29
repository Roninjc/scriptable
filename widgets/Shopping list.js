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

const ha = importModule("HomeAssistant").client("https://haos.milkyhome.eu")
const { color } = importModule("Theme")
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
  
    /* Color variables */
    const theme = color("#FFFFFF", "#555555")

    /* Get data from API */
    const { list, offline } = await getShoppinglist()

    /* Create the widget */
    const widget = new ListWidget();
    widget.textColor = theme;
    const mainStack = widget.addStack()
    const wSize = new Size(158, 158)
    mainStack.size = wSize
    mainStack.layoutVertically()
    mainStack.setPadding(0, 10, 0, 10)
    mainStack.cornerRadius = 22
    if (offline) {
      mainStack.borderColor = Color.orange()
      mainStack.borderWidth = 4
    }

    /* Design the widget header */
    const headerStack = mainStack.addStack();
    headerStack.addSpacer()
    const symbol = SFSymbol.named('cart.circle.fill')
    const wimgLogo = headerStack.addImage(symbol.image)
    wimgLogo.imageSize = new Size(30, 30)
    headerStack.addSpacer()

    offline ? mainStack.addSpacer(8) : mainStack.addSpacer(5)

    /* Add the HA sensor entries */
    const bodyStack = mainStack.addStack();
    bodyStack.layoutVertically()
    bodyStack.setPadding(0, 10, 0, 0)

    if (offline && !list.lastChanged) bodyStack.addText("Sin datos disponibles")
    list.items.forEach((item, index) => {
      if ((offline && index < 3) || (!offline && index < 8)) {
        const lisItem = bodyStack.addText(`- ${item}`);
        lisItem.font = Font.semiboldSystemFont(10);
      } else if ((offline && index === 4) || (!offline && index === 9)) {
        const lisItem = bodyStack.addText(`- ${item} ...`)
        lisItem.font = Font.semiboldSystemFont(10)
      }
    })
    
    if (offline && list.lastChanged) {
      mainStack.addSpacer(5)
      const now = new Date()
      const lastDate = new Date(list.lastChanged)
      const rdtf = new RelativeDateTimeFormatter()
      rdtf.useNamedDateTimeStyle()
      rdtf.date = lastDate
      rdtf.referenceDate = now
      const dateStr = rdtf.string(lastDate, now)
      const lastChangedStack = mainStack.addStack()
      lastChangedStack.addSpacer()
      const lastChangedText = lastChangedStack.addText(`Actualizado ${dateStr}`)
      lastChangedText.centerAlignText()
      lastChangedText.lineLimit = 2
      lastChangedText.font = Font.footnote()
      lastChangedText.textColor = color("#4d3317", "#FF9500")
      lastChangedText.shadowRadius = 2
      lastChangedText.shadowColor = Color.dynamic(Color.lightGray(), Color.darkGray())
      lastChangedStack.addSpacer()
    }

    await setWidgetBackground(widget)

    /* Done: Widget is now ready to be displayed */
    return widget;
}

async function getShoppinglist() {
  function validate(list) {
    if (!Array.isArray(list.items) || !Number.isFinite(Date.parse(list.lastChanged))) {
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
