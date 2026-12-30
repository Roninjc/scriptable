# Ride Today · viabilidad

Prueba de lectura del 30 de diciembre de 2026. Los tres servicios de MET respondieron para dos puntos aproximados de Oslo. Las maquetas de ride-today.html son independientes de la red y usan ejemplos ficticios.

- [Locationforecast](https://docs.api.met.no/doc/locationforecast/datamodel) · Usar complete y la hora local Europe/Oslo. next_1_hours.details.precipitation_amount es el acumulado de la hora siguiente. Evitar extrapolar a seis minutos.
- [Nowcast](https://api.met.no/weatherapi/nowcast/2.0/documentation) · Se recibieron 23 intervalos de cinco minutos con radar_coverage ok en ambos puntos. Consultar precipitation_rate en instant.details y validar cobertura y vigencia. No sustituir datos ausentes por cero.
- [MetAlerts](https://api.met.no/weatherapi/metalerts/2.0/documentation) · current.json con lat y lon devolvió un aviso de nieve en ambos puntos. Filtrar por periodo de validez, fenómeno y zona.
- [WeatherSimple](https://ogckart-sn1.atlas.vegvesen.no/ogc/features/v1/collections/datex_3_1:WeatherSimple) · La colección pública de Vegvesen devolvió GeoJSON sin credenciales para bbox=10.65,59.82,10.95,60.02. Se encontraron Linderud, Hjortnes, Furuset y Gjelleråsen con roadSurfaceTemperature y measurementTime. Mostrar nombre y antigüedad. Ninguna mide la ruta directamente. No asumir disponibilidad permanente del servicio cartográfico.

Respetar las [condiciones de MET](https://api.met.no/doc/TermsOfService), identificar la aplicación con User-Agent y contacto, mantener la atribución y reutilizar la caché según Expires. Al tocar el widget conviene ofrecer actualización manual. La cadencia del radar no garantiza la del widget de iOS.
