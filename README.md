# Solo Satoshi Web Flasher

Install Bitcoin miner firmware over USB from a desktop browser. You choose the device and start each write. No account or desktop installer is required.

**[Open the flasher](https://flash.solosatoshi.com/#installer)** · [Nano 3S guide](https://flash.solosatoshi.com/guides/flash-mujina-avalon-nano-3s/) · [ESP guide](https://flash.solosatoshi.com/guides/bitaxe-firmware-update/) · [Build from source](#build-from-source) · [Download browser source](https://flash.solosatoshi.com/source/latest.tar.gz)

> [!IMPORTANT]
> Check that the address bar shows **https://flash.solosatoshi.com** before granting USB access. The flasher never needs a wallet seed phrase or private key. Keep miner backups private. They can contain Wi-Fi and mining pool credentials.

## Choose your installer

Use an up-to-date version of Chrome or Edge on a computer, a USB **data** cable and stable power. ESP devices use Web Serial. The Nano 3S uses WebUSB. Keep power and USB connected until verification finishes.

| Hardware | Tab | What to select |
| --- | --- | --- |
| Bitaxe, BitForge, NerdAxe or NerdNOS | **Verified releases** | Match the exact model and printed board revision. USB selection alone cannot identify the board. |
| Bitaxe Turbo Touch display | **Verified releases** | Choose **Bitaxe**, then **Turbo Touch (Screen Only)**. The Bitaxe GT miner inside the unit uses separate firmware. |
| Avalon Nano 3S | **Mujina** | **IxOS powered by Mujina**, using the [v5.3.0 release](https://github.com/IxTechCrypto/mujina/releases/tag/v5.3.0) for Nano 3S. |
| Local Nano 3S build | **Flash a local file** in **Mujina** | A full USB image (`.kdimg`). OTA packages and raw backups are incompatible with this option. |
| Local ESP32-S3 build | **Advanced** | A merged `.bin` for address `0x0`. This overwrites settings. |

## Build from source

Install Node.js 22.13 or later and npm. Clone this repository and run:

```sh
npm ci
npm run build
npm run preview
```

Open the local URL printed by Vite on the computer connected to the miner.
The site files are in `dist/`. For remote hosting, serve them over HTTPS so
the browser can grant USB access. Use current desktop Chrome or Edge.

The flasher uses the [signed Solo Satoshi catalog](https://firmware.solosatoshi.com/firmware-index.json)
by default. Set `VITE_FIRMWARE_MANIFEST_URL` before building to use a mirror
serving the same signed catalog. The bundled signed catalog provides a local
fallback.

## What “verified” means

1. **Signed catalog.** The browser checks Solo Satoshi’s digital signature on the [live firmware catalog](https://firmware.solosatoshi.com/firmware-index.json) using ECDSA P-256 and SHA-256. If that catalog is unavailable, fails validation or is over seven days old, the browser tries the [signed catalog bundled with the site](https://flash.solosatoshi.com/firmware-index.json). That copy may list older releases.
2. **Before writing.** The browser compares the downloaded image’s size and SHA-256 with the catalog. For the Nano it also checks the pinned release, USB loader hashes, board metadata, storage layout and partition checksums.
3. **After writing.** The browser compares the ESP bootloader’s MD5 result with the data it sent to catch transfer errors. The Nano installer checks each written partition against its expected SHA-256.

These checks establish that a listed download matches the file Solo Satoshi selected. They cannot guarantee firmware behavior or prove a build is reproducible. For **local files**, the browser checks the format and, for Nano images, partition checksums. Only install files you built or trust.

Solo Satoshi checks for eligible ESP releases every six hours. **NerdNOS v2.0.2** and **Mujina v5.3.0** are pinned to specific images. Catalog updates never flash a connected device automatically.

<details>
<summary><strong>Verify a download yourself</strong></summary>

For the browser app, download [latest.tar.gz](https://flash.solosatoshi.com/source/latest.tar.gz) and compare its SHA-256 with the `sha256` field in [version.json](https://flash.solosatoshi.com/source/version.json). The `archive` field identifies the versioned file for that commit.

| Platform | Run in the download folder |
| --- | --- |
| macOS | `shasum -a 256 latest.tar.gz` |
| Linux | `sha256sum latest.tar.gz` |
| Windows PowerShell | `Get-FileHash .\latest.tar.gz -Algorithm SHA256` |

For a firmware file, use its filename in the same command. Compare the result with the matching model, board and release under `firmware[].sha256` in the signed catalog. For the Nano, use `nano3s.imageSha256`. The source archive has a different checksum.

**If the values differ, stop.** Check the filename and release, then download a fresh copy. If the mismatch persists, contact support.

</details>

<details>
<summary><strong>Verify the catalog signature offline with Node.js</strong></summary>

Save the [catalog](https://firmware.solosatoshi.com/firmware-index.json) as `firmware-index.json` without reformatting it. Save this example as `verify.mjs` in the same folder and run `node verify.mjs` there with Node.js 22. It reads one local file and requires no packages or USB access.

```js
import { readFileSync } from 'node:fs'
import { createPublicKey, verify } from 'node:crypto'

const spki = 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE/dkkmyb1RgHjG+t5uLH+n4JKNz9lwroLReVoDLwdyguK5AC8GCWv0fuIyV2ifO47ftYhzbQoUzezjyGiSxAFzg=='
const key = createPublicKey({ key: Buffer.from(spki, 'base64'), type: 'spki', format: 'der' })
const { signature, ...catalog } = JSON.parse(readFileSync('firmware-index.json', 'utf8'))
const valid = verify('sha256', Buffer.from(JSON.stringify(catalog)),
  { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64'))
if (!valid) throw new Error('Invalid catalog signature')
console.log('Signature valid. Catalog created', catalog.generatedAt)
```

Compare the public key above with `CATALOG_KEY` in `src/lib/firmware.ts` from a trusted copy of the browser source. A valid signature confirms the catalog was signed with the corresponding key. Check the date separately, since an older signed catalog can still pass this test.

</details>

## Install Mujina on an Avalon Nano 3S

Installing Mujina replaces factory firmware, calibration and settings. [Canaan lists unofficial firmware as a condition that voids its limited warranty](https://support.canaan.io/en-us/knowledgebase/article/KA-01199).

1. **Connect.** Power off the Nano. Remove the Wi-Fi dongle and connect that port to your computer with a USB-A to USB-A data cable. Hold the recessed button as you power on. In **Mujina**, choose **Connect Nano 3S** and select **K230 USB Boot Device**. If prompted again, keep the cable connected and select **USB download gadget**.
2. **Back up.** Choose **Save backup to computer**. If your browser downloads the backup, select the downloaded file when prompted so the flasher can verify it. Keep a private copy for this specific miner.
3. **Review the warranty** and read the acknowledgment before continuing.
4. Select **Verify Nano for installation** to compare the connected miner’s storage with the verified backup.
5. Choose **Install IxTech Mujina v5.3.0**. Wait for **Firmware installed and verified**. Power off, replace the USB data cable with the Wi-Fi dongle and power on normally.

If the backup cannot be read or verified, stop before installation. Keep the error message and follow the [Nano troubleshooting guide](https://flash.solosatoshi.com/guides/flash-mujina-avalon-nano-3s/).

## Install a verified ESP release

1. Connect the device with a USB data cable. Open **Verified releases**, choose **Connect** and approve the USB serial port.
2. Choose the family and release channel. Confirm the model and board, then choose the firmware. Depending on hardware support, the list can include up to six stable releases and a newer prerelease.
3. Check the settings option. **Preserve miner settings** is off by default. When enabled, the flasher skips the settings partition identified in the firmware image. Save your configuration separately before changing firmware.
4. Choose **Start Flashing**. Wait for verification and restart. Choose **Flash another miner** to begin a new selection.

## Privacy and support

USB traffic stays between your browser and the device. The flasher does not upload your backups, custom firmware or local logs. The site makes network requests for downloads and services. The [privacy policy](https://flash.solosatoshi.com/privacy.html) explains analytics choices and what is sent when you submit a report.

- **Device missing?** Check the cable and close other tools using the port. For Nano on Windows, check the WinUSB driver. On Linux, check USB access permissions.
- **Install failed?** Use **Report an issue** on the flasher. Include the model, board revision, release, browser and exact error. Review any troubleshooting logs and remove sensitive details before sharing.
- **Security concern?** [Contact Solo Satoshi privately](https://www.solosatoshi.com/contact/) with a short description and a way to reach you. Never send a miner backup, password, token or private key.

## Source and licenses

The browser app is licensed under **GPL-3.0-only**. Its [source archive](https://flash.solosatoshi.com/source/latest.tar.gz) includes `CORRESPONDING-SOURCE.md` with build instructions. The flasher includes work adapted from the [Bitaxe web flasher](https://github.com/bitaxeorg/bitaxe-web-flasher) and [NerdQAxe web flasher](https://github.com/shufps/nerdqaxe-web-flasher).

Firmware projects have separate licenses. The catalog lists source archives under `sources` and `nano3s.sourceArchiveUrl`. The Mujina project archive covers only part of the full USB image. See the [Nano 3S component notices](https://flash.solosatoshi.com/licenses/Mujina-5.3.0.txt).

| Hardware | Upstream project |
| --- | --- |
| Avalon Nano 3S | [Mujina](https://github.com/IxTechCrypto/mujina) |
| Bitaxe | [ESP-Miner](https://github.com/bitaxeorg/ESP-Miner) |
| BitForge | [forge-os](https://github.com/WantClue/forge-os) |
| NerdAxe | [ESP-Miner-NerdQAxePlus](https://github.com/shufps/ESP-Miner-NerdQAxePlus) |
| Bitaxe Turbo Touch display | [BAP-GT-TOUCH](https://github.com/bitaxeorg/BAP-GT-TOUCH) |
| NerdNOS | [Factory image revision](https://github.com/bitaxeorg/bitaxe-web-flasher/tree/6cea6681e77809ab3e9fdfa87b9c5a37e014ab85/public/firmware) · [Related NerdMiner_v2 source](https://github.com/WantClue/NerdMiner_v2/commit/22588347597d24969f41ed56fad2641678ad59c1) |

[Licenses and attribution](https://flash.solosatoshi.com/licenses.html) · [Privacy policy](https://flash.solosatoshi.com/privacy.html) · [Terms of service](https://flash.solosatoshi.com/terms.html)
