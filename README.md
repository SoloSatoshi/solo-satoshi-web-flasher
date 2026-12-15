# Solo Satoshi Web Flasher

Build and run the browser-based USB firmware installer for supported ESP miners and the Avalon Nano 3S.

## Build

Use Node.js 22.13 or later and npm.

```sh
npm ci
npm run build
npm run preview
```

Open the URL printed by Vite on the same computer as the miner. The static
output is in `dist/`. Serve a remotely hosted copy over HTTPS. Use a current
desktop Chrome or Edge browser for Web Serial and WebUSB.

The verified firmware catalog is hosted at
[firmware.solosatoshi.com](https://firmware.solosatoshi.com/firmware-index.json).
Set `VITE_FIRMWARE_MANIFEST_URL` before building if you host your own catalog.
The installer verifies supported releases and also accepts compatible local
images through the Advanced and Nano 3S tools.

See [firmware guides](https://flash.solosatoshi.com/guides/) and
[license and source information](https://flash.solosatoshi.com/licenses.html).
The flasher is GPL-3.0-only. See [LICENSE](LICENSE), [NOTICE.md](NOTICE.md),
[LICENSE-SCOPE.md](LICENSE-SCOPE.md), and [TRADEMARKS.md](TRADEMARKS.md).
