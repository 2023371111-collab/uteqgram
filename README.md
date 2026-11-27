# UTEQGram — PWA del proyecto del curso

Aplicación web progresiva para compartir momentos del campus (título + ubicación) que funciona con y sin conexión.

- **Aplicación publicada:** https://proyecto-curso-web.web.app
- **Hosting:** Firebase Hosting (proyecto `proyecto-curso-web`)
- **Datos remotos:** Firebase Realtime Database (API REST)
- **Datos locales/offline:** IndexedDB + Cache Storage + Service Worker + Background Sync

## Estructura

```
public/                 Carpeta publicada en Firebase Hosting
  index.html            Home (Feed) + pantalla "Crear publicación"
  help/index.html       Pantalla Ayuda (con estado del dispositivo)
  offline.html          Pantalla de respaldo sin conexión
  manifest.json         Web App Manifest (instalación)
  sw.js                 Service Worker (caché, offline, Background Sync)
  src/js/app.js         Registro del SW, instalación, aviso de conexión, notificaciones
  src/js/feed.js        Render del feed en el cliente, publicar, sincronizar pendientes
  src/js/utility.js     IndexedDB y acceso a Firebase (compartido página/SW)
  src/js/idb.js         Envoltorio con promesas de IndexedDB
  src/vendor/           Material Design Lite e íconos (copia local, sin CDN)
tests/unit.test.js      Pruebas unitarias y de configuración
tests/e2e.test.js       Pruebas de extremo a extremo en Chrome (incluye modo offline)
firebase.json           Configuración de Firebase Hosting
```

## Ejecutar en local (Windows)

Doble clic en `iniciar.cmd` y abrir http://localhost:8080 en Chrome o Edge, o bien:

```
npm.cmd ci
npm.cmd start
```

No abras `index.html` directamente: el Service Worker requiere `localhost` o HTTPS.

## Pruebas

```
npm.cmd test          # 7 pruebas unitarias y de configuración
npm.cmd run test:e2e  # 10 pruebas en Chrome real: remoto, local, offline, reconexión
```

Las pruebas E2E usan Chrome o Edge instalados (variable `CHROME_PATH` para otra ruta). Las escrituras a Firebase se interceptan para no modificar la base real.

## Publicar

```
npm.cmd install -g firebase-tools
firebase login
npm.cmd run deploy
```

## Probar el modo offline a mano

1. Abrir la app con internet una vez (se instala el Service Worker).
2. DevTools > Network > **Offline** (o modo avión).
3. Recargar: el feed sale de IndexedDB y aparece el aviso "Sin conexión".
4. Pulsar **+**, publicar: la tarjeta aparece como *Pendiente de enviar*.
5. Volver a **Online**: la publicación se envía sola a Firebase.
