# scriptable

Personal collection of scripts, widgets and helpers for [Scriptable](https://scriptable.app) on iOS, kept in sync with this GitHub repository through Scriptable Sync.

Scriptable runs every script from a single flat iCloud folder. This repo organises the same files into folders (`widgets/`, `scripts/`, `helpers/`, `config/`) for readability and diffing; the sync tooling maps each file's base name to its type folder automatically.

## Repository layout

```
.
├── config/
│   ├── config.json          # GitHub user / repo / branch settings
│   ├── scripts-meta.json     # per-script version, type, hash, lastUpdated
│   └── update-meta.js        # pre-commit helper (keeps scripts-meta.json in sync)
├── helpers/
│   ├── Git.js               # GitHub sync helpers + content hash
│   ├── SetWidgetBackground.js
│   ├── CountryEmojis.js
│   ├── CountryColors.js     # dominant flag colors per ISO code
│   └── CountryFlags.js      # round flag icons: download + cache in Documents/Flags
├── assets/
│   └── flags/               # round flag PNGs (128px, one per ISO code), MIT, see LICENSE
├── preview/                 # render a widget on the Mac without the iPhone (see preview/README.md)
├── scripts/
│   ├── Sync.js              # review uploads and downloads
│   ├── DownloadFlags.js     # caches the round flags of the countries you visited
│   ├── McParking.js         # nearest MC parking finder (Oslo), run from Shortcuts
│   └── OnCall.js            # on-call shift / Focus mode helper, run from Shortcuts
├── widgets/
│   ├── Servers healthz.js   # server health status widget
│   ├── Home Status.js       # home security and climate summary
│   ├── Ride Today.js        # Oslo motorcycle commute
│   └── Countries a year.js  # countries visited this year widget
└── .githooks/
    └── pre-commit           # runs config/update-meta.js before every commit
```

`type` maps to a folder by pluralising it: `widget → widgets/`, `helper → helpers/`, `script → scripts/`.

## Contents

### Widgets

| Widget | What it does |
| --- | --- |
| **Servers healthz** | Displays Homelab status and metrics from a private HTTPS endpoint. Keeps the last sample offline. No notifications. |
| **Countries a year** | Tracks the countries you've visited during the current year (stored in iCloud so it's shared across devices) and draws them as a calendar ring: each arc sits where those days really were, tinted with the country's flag color, with round flag badges, month ticks and a marker for today. |
| **Home Status** | Read-only Home Assistant dashboard for doors, lock, lights, batteries and indoor climate. |
| **Ride Today** | Oslo motorcycle commute forecast and road weather reference. |

### Scripts

| Script | What it does |
| --- | --- |
| **DownloadFlags** | Caches the round flag icons (from `assets/flags/` in this repo) for every country in your location stores, so *Countries a year* can draw them offline. Run with the text `all` from Shortcuts to cache every flag. Needs the GitHub token in the Keychain. |
| **Sync** | Review local and remote changes together. |
| **McParking** | MC parking finder for Oslo, triggered from iOS Shortcuts with `{ lat, lng }` to find the nearest spots, or `{ action: "update" }` to refresh its cache from the Oslo geodata API. |
| **OnCall** | [Guardias, concentración y widget](#oncall) |

### Helpers

| Helper | What it does |
| --- | --- |
| **Git** | Sync engine and shared helpers including `computeHash`, `loadFmJSON`, `errorAlert`, `fetchGitHubFile`, `fetchGitHubJSON`. |
| **SetWidgetBackground** | Sets a widget's background from its widget parameter (a `Backgrounds/…` image path or a colour), falling back to the gradient selected in Scriptable Manager. |
| **CountryColors** | Dominant flag colors per ISO code (extracted from the flag emojis), used to tint each country in *Countries a year*. |
| **CountryFlags** | Loads the round flag icons cached in `Documents/Flags/`, downloading missing ones from `assets/flags/` with the Keychain GitHub token. |
| **CountryEmojis** | Country name → ISO code → flag emoji lookup table, used by *Countries a year*. |

## Sync workflow

Run **Sync** to review changes, select individual actions or accept only installs, clean downloads and metadata reconciliation. Confirm the final list to apply it. Cancel aborts the review. Skip leaves the file and its baseline alone.

GitHub's branch tree determines names and folders. Sync reads the actual blobs at one commit and compares both copies with the last local manifest hash. Equal files can refresh metadata. A changed phone copy can be published when GitHub matches the baseline. Divergent copies without a trustworthy common version require individual review. Download keeps GitHub's version and backs up the phone copy. To combine edits, recover the backup, edit the downloaded script and run Sync again.

- Add new local basenames without `.js` to `PUBLISH_FILES` in device config to offer them for upload. Choose the folder on publication. Use `PRIVATE_FILES` for additional exclusions with or without the .js extension. ServersList, untyped entries and common secret filenames are excluded. Review contents yourself, as name filters cannot detect embedded credentials.
- Delete or rename on GitHub. A missing local file offers reinstall only. A remote rename appears as an install plus an optional archive of the old name. Review both separately. Archive removes the iCloud copy after verifying a local backup. Restore by copying the relevant `.bak` from local Scriptable Documents under `SyncBackups/<timestamp>/` and removing the suffix. Backups are retained until manually removed.
- Uploads and the manifest share one GitHub GraphQL commit guarded by `expectedHeadOid`. Use a token with repository contents read/write access. Re-run after concurrent edits or ambiguous network failures. Local writes are verified before saving the baseline. An interrupted batch may leave a committed upload or some downloaded files in place. Check backups before retrying.
- Use one repository and branch per device folder. Legacy 32-bit hashes can collide. Each scan reads one blob per managed script and consumes API quota. Case collisions and duplicate basenames stop review.

### Verification

Run `node --test tests/*.test.js` for simulated Scriptable storage, dialogs and GitHub responses. On iOS use a disposable branch and separate test folder. Install, edit on the phone, publish and check the commit. Edit both copies, cancel review and verify neither changed. Then download and inspect the backup. Rename upstream and verify the old file remains until archive is confirmed. Change the branch during review to check stale publication rejection. Mocks cannot verify iCloud behavior, iOS dialogs or live token permissions.

### Setup (on device)

1. Install [Scriptable](https://scriptable.app) and let it sync with iCloud.
2. Save a GitHub token once, from any script or the console:
   ```js
   Keychain.set("github_scriptable_token", "ghp_xxx")
   ```
3. Create `config/config.json` in your Scriptable folder:
   ```json
   {
     "GITHUB_USER": "YourUser",
     "GITHUB_REPO": "scriptable",
     "BRANCH": "main",
     "META_FILE": "config/scripts-meta.json"
   }
   ```
4. Install the matching `Git.js` and `Sync.js`, then run `Sync` to fetch everything else.

> **Device-only files.** Some entries in `scripts-meta.json` (e.g. `ServersList`, `Translate`, `Widget template`) live only on the device and aren't tracked as files in this repo. The tooling leaves them untouched.

## Local development (this repo)

When you edit files here on your machine, a **pre-commit hook** keeps `config/scripts-meta.json` consistent so a commit never leaves the sync state stale.

On every commit, for each staged `.js` under `widgets/`, `scripts/` or `helpers/`, `config/update-meta.js`:

- recomputes the content hash (same algorithm as `helpers/Git.js`),
- if the hash changed, bumps the version and updates `hash` + `lastUpdated`,
- creates a fresh entry (`v1.0.0`, `type` inferred from the folder) for new files,
- removes deleted typed entries and updates folder moves,
- re-stages `config/scripts-meta.json` so it lands in the same commit.

### Enabling the hook

The hook is versioned in `.githooks/`, so enable it once per clone:

```sh
git config core.hooksPath .githooks
```

If `node` isn't on your `PATH`, the hook prints a warning and skips the update rather than blocking the commit.

### Version bump level

The bump defaults to **patch**. Override it per commit for a feature or breaking change:

```sh
META_BUMP=minor git commit -m "feat: ..."
META_BUMP=major git commit -m "feat!: ..."
```

Since this hook and `Sync` both bump versions, prefer editing a script in one place at a time (here *or* on the device) to avoid double bumps.

### Standalone iPhone integration test

Copy the complete contents of [SyncTestsStandalone.js](tests/SyncTestsStandalone.js) into a new Scriptable script called SyncTests. Keep Scriptable open and run it once with iCloud enabled and the existing Keychain token. It targets Roninjc/scriptable at main. It creates a unique sync-test/ branch with synthetic commits, an isolated iCloud folder and temporary local backups. It needs permission to create, write and delete that branch. No config changes or Git module installation are required.

Copy the final report. If interrupted, look for the reported branch and matching SyncTest UUID folders in iCloud and local Scriptable Documents. Cleanup runs on handled failures but cannot run after a forced exit. This checks iCloud-backed file access on one device, not propagation to another device. Dialog choices are automated. The rename test also checks removal of the old path.

Regenerate the standalone test with `sh tests/build-device.sh` after engine or test edits. Run `node --test tests/*.test.js` to exercise the generated file with simulated services.

## Shared widget helpers

Install the six helpers together through Sync. Import by base name in Scriptable.
Install the helpers before running updated widgets. Servers healthz requires SetWidgetBackground, Settings
and Cache. Countries a year uses Logger and Theme and keeps its own iCloud
recovery logic. Notifications is optional. Homelab alerts remain in Echobell.
The service widgets use Cache.jsonFile(path, decode, encode) to preserve
existing local files. Decode returns { time, value } and encode reverses it.

For example, with a token
already stored under the existing Keychain name `haos`:

```js
const prefs = importModule("Settings").settings("room")
const { url } = prefs.read({ url: "https://ha.example.org" })
const ha = importModule("HomeAssistant").client(url)
const cache = importModule("Cache").entry("room-temperature")
const { value, offline } = await cache.get(60000, () => ha.state("sensor.room"))
const widget = new ListWidget()
const colors = importModule("Theme").palette()
widget.backgroundColor = colors.background
widget.addText(value.state + (offline ? " (offline)" : "")).textColor = colors.text
Script.setWidget(widget)
Script.complete()
```

- `prefs.save({ url })` replaces public preferences in local JSON. Use
  `importModule("Settings").secret.set(key, token)` for secrets supplied at runtime.
  `secret.get(key)` returns null when absent. `secret.remove(key)` deletes it.
  Keychain names are global. Never put credentials in preferences, URLs or cache.
- `client(url, key, timeoutSeconds)` defaults to haos and five seconds. Use HTTPS.
  Raw and Bearer-prefixed tokens work. `ha.call(domain, service, data)` sends a
  POST. Both operations expect JSON and reject on errors.
- Cache entries expose `read()` (timestamped record or null), `write(value)`,
  `clear()` and `get(ttlMs, loader, allowStale)`. Zero forces refresh.
  Any loader error, including HTTP errors, can return old data indefinitely
  marked offline. Pass false as the third argument to propagate errors.
  Use distinct keys per account and resource. Reserve the settings: prefix.
  Writes are best effort on refresh. Cache only JSON-compatible values.
- `await importModule("Notifications").once("room-hot", { title, body })`
  returns true when scheduled. Reuse a thread ID to suppress repeats while
  pending or delivered. Clearing the notification allows another. Separate
  concurrent script executions can race.
- `importModule("Logger").logger("room", true)` enables debug alongside info,
  warn and error. Bearer values are masked. Keep sensitive data out of logs.
- `Theme.color(lightHex, darkHex)` creates an adaptive color. The palette
  includes text, background and accent. See [local simulation](preview/README.md).

## Homelab para iOS

Actualiza `Servers healthz` con Sync y ejecútalo
en la app para guardar la URL HTTPS privada en Keychain. Las siguientes
ejecuciones abren la vista previa. Para cambiar la URL, abre
`scriptable:///run?scriptName=Servers%20healthz&setup=1` en el iPhone. Añade el widget
pequeño para estados, mediano para métricas de nodos o grande para incluir
invitados. El widget existente conserva su nombre y deja de leer ServersList.
Homelab no genera notificaciones. Echobell sigue a cargo de las alertas.

El widget solicita refresco cada cinco minutos, sujeto a iOS. A partir de
12 minutos marca la muestra como antigua. Si falla la lectura o retrocede
la fecha, muestra la caché con su antigüedad. Probar con
`node --test tests/homelab.test.js`.

## Scriptable Manager

Instala **Scriptable Manager** junto con los helpers Git, Cache y Logger mediante Sync y ejecútalo desde Scriptable en el iPhone. Actualiza Git a 0.2.10 o posterior para compartir las exclusiones de Sync.

- **Scripts y versiones** comprueba qué archivos del catálogo local existen. La versión corresponde a la última sincronización y puede haber cambios locales. Se excluyen los nombres privados y las entradas sin tipo. Si falta la configuración, el inventario queda cerrado.
- **Abrir Sync** delega la revisión y las actualizaciones en Sync. **Widgets y fondos** permite editar la URL HTTPS de Homelab desde Servers healthz, elegir el fondo activo con SetActiveBackground, gestionar fondos con ManageBackgrounds o generarlos con GenerateWidgetBackgrounds. Si falta un script, el gestor indica cuál instalar.
- **Credenciales** consulta solo la presencia de claves en el llavero. No comprueba su validez.
- **Caché y almacenamiento** indica si hay copias locales de Homelab. Borrar una copia requiere confirmación y deja ese widget sin datos sin conexión hasta que se actualice. El gestor no examina ni borra historiales de ubicación.
- **Registros y diagnóstico** muestra el recuento de instalaciones y los últimos diez eventos de la sesión, sin persistir el registro.

Ejecuta `node --test tests/*.test.js` para probar el menú con el simulador. En iOS, comprueba también que los enlaces abren los scripts instalados y que al cancelar el borrado se conserva la copia local.

La lista de compras se gestiona desde el widget de listas de Home Assistant. Si Sync muestra **Shopping list** o **Shopping actions** como **Removed upstream**, puedes archivar las copias locales tras revisar los cambios. La retirada conserva la caché local y las credenciales.

### Próximas iteraciones del punto 6

Orden propuesto según utilidad diaria y posibilidad de reutilizar datos de Home Assistant.

1. **Electricidad en Noruega** — precio actual y horas más económicas.
1. **Moto y meteorología** — lluvia, viento y temperatura para el trayecto.
1. **AdGuard** — disponibilidad y bloqueos.
1. **Backups** — última copia correcta y retrasos.
1. **Casa en España** — conectividad y alertas a distancia.
1. **Today** — agenda y próximas guardias, con controles de privacidad.

### Home Status en iOS

Actualiza con Sync Home Status, Scriptable Manager, HomeAssistant, Cache, Settings y SetWidgetBackground. Usa el token existente del llavero `haos`. En **Scriptable Manager → Widgets y fondos → Configurar Home Status** introduce solo el servidor HTTPS de confianza, sin ruta de panel. El widget verifica el sensor antes de guardar. Una instalación anterior reutiliza la dirección del JSON guardado. Si esa dirección ya no está disponible, corrígela en el gestor.

El ayudante de plantilla **Scriptable Home Status** reside en Home Assistant. Edita allí las entidades. El widget solo solicita `GET /api/states/sensor.scriptable_home_status`. El estado lleva el prefijo `v1:` seguido de un objeto JSON compacto. Ejemplo ficticio del formato interno del sensor, que no hay que pegar en el móvil.

```text
v1:{"lock":"locked","door":"off","since":null,"balcony":"off","climate":[22.4,42,21.8,39],"lights":[1,0,0,1],"batteries":[0,0]}
```

`since` indica la apertura en segundos Unix. El clima contiene temperatura en °C y humedad en % de cocina y entrada, respectivamente. Las luces y las alertas de batería usan 1, 0 o null si no hay datos. La primera batería corresponde a la cerradura. El ayudante marca los porcentajes inferiores al 20 %. Mantén el estado dentro de 255 caracteres.

El diseño minimalista usa un degradado claro u oscuro por defecto. El parámetro del widget permite elegir un fondo personalizado. Para mantener el contraste con el texto blanco, elige una imagen o un color oscuro.

El widget conserva el último resumen válido en caché local. Solicita refresco cada 15 minutos, sujeto a iOS. Al tocarlo abre el panel `/dashboard-tablet`. El rojo indica atasco o entrada abierta al menos cinco minutos. El ámbar incluye datos incompletos, aperturas, batería baja y humedad inferior al 30 %. Sin conexión muestra la antigüedad de la copia. No sustituye las alarmas de Home Assistant.

Ejecuta `node preview/home-status.js` y abre `preview/out/home-status.html` para comparar tamaños, temas y escenarios ficticios.

### Fondos compartidos

Actualiza primero **SetWidgetBackground** y **BackgroundConfig** con Sync. En **Scriptable Manager → Widgets y fondos → Degradado predeterminado**, elige una vista previa, ciérrala y pulsa **Guardar**. La preferencia se guarda en el llavero. Home Status, Servers healthz y Countries a year la aplican en su próxima actualización. La selección de fotos por modo de concentración sigue siendo independiente.

| Parámetro de Scriptable | Fondo |
| --- | --- |
| Vacío o `gradient` | Degradado seleccionado. Inicialmente Sky, el original de Home Status. |
| `gradient:sky`, `gradient:ocean`, `gradient:sunset`, `gradient:midnight` | Fija ese degradado solo para este widget. |
| Posición | Foto activa para ese tamaño y apariencia. Si falta o falla la descarga, usa el degradado seleccionado. |
| `#234567` | Color sólido. |

Para los pequeños usa `top/left`, `middle/right` u otra combinación de fila y lado. Para los medianos usa `top`, `middle` o `bottom`. Para los grandes usa `top` o `middle`. Cada degradado tiene variantes clara y oscura. Ejecuta `node preview/gradients.js` para generar la comparativa en `preview/out/gradients.html`.

### Ride Today · Oslo

Instala Ride Today con Sync junto a Settings, Cache, SetWidgetBackground y BackgroundConfig. En **Scriptable Manager → Widgets y fondos → Configurar Ride Today** pega la ubicación de casa en el primer campo y la del trabajo en el segundo. Se admiten coordenadas de Oslo como `59,90; 10,80`, `59.90° N, 10.80° E`, grados con minutos y segundos o enlaces de Maps con coordenadas. Si el enlace es corto o solo contiene el nombre de un lugar, copia las coordenadas del marcador. Para importar el JSON anterior, pégalo entero en el primer campo. Se guardan en el llavero. MET Norway recibe las coordenadas para consultar los pronósticos y avisos. El parámetro del widget sigue reservado al fondo global o personalizado.

De lunes a viernes compara las 08:30 y las 16:00 en hora de Oslo. Tras la salida muestra ahora y la vuelta. Después del trabajo muestra ahora y la próxima ida. Los fines de semana compara ahora y dentro de una hora. El pequeño muestra la primera columna. El grande añade rachas y radar de una hora. Tocar abre el script y consulta las fuentes cuya caché ha caducado. iOS decide cuándo refrescar la pantalla de inicio.

[MET Norway](https://api.met.no/) proporciona el radar en mm/h, el acumulado horario en mm/1 h y los avisos para ambos puntos. Los valores meteorológicos de cada columna corresponden al origen. La referencia de [Vegvesen](https://ogckart-sn1.atlas.vegvesen.no/ogc/features/v1/collections/datex_3_1:WeatherSimple) es Linderud, fuera de la ruta. Se descartan lecturas de asfalto de más de 30 minutos. La previsión de reserva se limita a 90 minutos desde su descarga.

El aviso orientativo de posible hielo considera aire a 3 °C o menos, superficie a 1 °C o menos, nieve, aguanieve o avisos de hielo. Las rachas se destacan desde 12 m/s. Son criterios de diseño. Ninguna lectura garantiza la seguridad del recorrido. Consulta los [detalles de las fuentes](preview/ride-today.md).

Para simular sin red ejecuta `node preview/home-status.js --ride` y abre `preview/out/ride-today.html`.

## OnCall

Ejecuta OnCall en Scriptable para autorizar Calendario y comprobar la vista del widget. Usa el calendario On-Call y eventos de día completo cuyo título contiene «Jesus On-Call». Cada evento representa siete días desde las 9 locales del viernes de inicio. Para el widget pequeño, selecciona el mismo script en el widget de Scriptable. Muestra el calendario, no confirma la concentración del teléfono.

En Atajos crea un atajo que reciba como entrada el texto del disparador. Obtén el nombre de la concentración actual y pasa un diccionario a «Ejecutar script» de Scriptable (OnCall, sin abrir la app). Usa las claves `trigger` para el texto de entrada y `currentFocusMode` para el nombre, vacío si no hay ninguno. Lee la salida como diccionario. Si `action` vale `deactivate_mode`, desactiva Trabajo. Si vale `activate_mode`, usa dos ramas según `mode` para activar Trabajo o No molestar hasta que se desactive. Comprueba que Trabajo permite las llamadas y Slack, y que No molestar silencia Slack.

En cada automatización personal, selecciona ejecución inmediata, añade una acción Texto con el valor indicado y pásala al atajo.

| Automatización | Texto | Efecto |
|---|---|---|
| Al conectar el cargador | `charger` | Activa Trabajo de guardia entre las 21 y las 9. Ajusta nightStart en el script. |
| Al desconectar el cargador | `unplug` | Desactiva Trabajo si OnCall pidió activarlo y sigue seleccionado. Respeta No molestar. |
| Viernes a las 9 | `handover` | Activa No molestar al terminar la guardia. Desactívalo al levantarte. |
| Jueves a las 18, opcional | `reminder` | Avisa de la guardia de mañana. |
| Cada noche a las 23, opcional | `check` | Avisa de batería inferior al 25 % sin carga durante la guardia. No cambia la concentración. |

Para acostarte antes o si ya estás cargando, crea un atajo manual que envíe `bedtime`. Conectar el cargador en el coche también cuenta. Entrar en la franja nocturna con el cable conectado no dispara la automatización. La solicitud de activar Trabajo se recuerda hasta la primera desconexión, con un límite de 24 horas. Si Trabajo ya estaba activo al conectar, no se crea una sesión. El script no puede detectar si lo desactivaste y volviste a activar manualmente durante la carga.

Si falla el calendario se avisa y solo se reutiliza una guardia aún activa consultada hace menos de 24 horas. Nunca se activa No molestar con datos antiguos. Una consulta correcta sin eventos reemplaza la copia anterior.

Para integrar Home Assistant opcionalmente, envía desde Atajos un evento con `status` (active, recovery, off o unknown), `until` y `next` de la salida. Omite resultados con `warning`. Son instantáneas en cada ejecución. Para actualizar a diario usa también `status` como disparador a las 9, sin cambios de concentración. El estado recovery describe el día libre completo, no si sigues durmiendo.

Pendiente para Home Assistant: usar el consumo del enchufe inteligente de la mesilla para distinguir la carga al acostarse de otras cargas, por ejemplo en el coche.
