// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-green; icon-glyph: shopping-cart;

const ha = importModule("HomeAssistant").client("https://haos.milkyhome.eu")

async function promptUser(title, choices, input = false) {
  const alert = new Alert()
  alert.title = title
  if (input) alert.addTextField("Producto")
  for (const choice of choices) alert.addAction(choice)
  alert.addCancelAction(choices.length ? "Cancelar" : "Cerrar")
  const index = await alert.presentAlert()
  return input && index === 0 ? alert.textFieldValue(0).trim() : index
}

async function edit() {
  const action = await promptUser("Compra", ["Añadir", "Marcar comprado"])
  if (action < 0) return
  let name
  if (action === 0) {
    name = await promptUser("Nuevo producto", ["Añadir"], true)
    if (typeof name !== "string" || !name) return
  } else {
    const { items } = (await ha.state("sensor.shopping_list_items")).attributes
    if (!Array.isArray(items) || !items.every(x => typeof x === "string" && x.trim())) throw Error()
    if (!items.length) return promptUser("Lista vacía", [])
    name = items[await promptUser("¿Qué has comprado?", items)]
    if (!name || await promptUser("Marcar todos los productos con el nombre «" + name + "»", ["Marcar"]) !== 0) return
  }
  await ha.call("shopping_list", action === 0 ? "add_item" : "complete_item", { name })
  await promptUser("Solicitud enviada. El widget se actualizará en la próxima lectura.", [])
}

if (config.runsInApp) {
  try { await edit() }
  catch { await promptUser("Comprueba la lista en Home Assistant antes de reintentar.", []) }
}
Script.complete()
