# Licensing and attribution

Copyright © 2026 Solo Satoshi.

Solo Satoshi modified the browser flasher on December 13, 2026.
The modifications include firmware catalog verification and Nano 3S support.

This application is distributed under the GNU General Public License version
3 only. See `LICENSE` and `LICENSE-SCOPE.md`. No trademark license is granted;
see `TRADEMARKS.md`.

Portions of the flashing workflow, hardware-selection approach, and initial
language catalog were adapted from these GPL-3.0 projects:

- [bitaxeorg/bitaxe-web-flasher](https://github.com/bitaxeorg/bitaxe-web-flasher)
- [shufps/nerdqaxe-web-flasher](https://github.com/shufps/nerdqaxe-web-flasher)

Copyright in those upstream works remains with their respective authors and
contributors. Solo Satoshi's modifications are identified by this application's
distinct source distribution and release history. The complete GPL-covered
source for the deployed version is published with the application.

The flasher mirrors unmodified images from the following projects, which
publish GPL version 3 license texts. Individual components may have other terms.

- [bitaxeorg/ESP-Miner](https://github.com/bitaxeorg/ESP-Miner)
- [bitaxeorg/BAP-GT-TOUCH](https://github.com/bitaxeorg/BAP-GT-TOUCH)
- [shufps/ESP-Miner-NerdQAxePlus](https://github.com/shufps/ESP-Miner-NerdQAxePlus)
- [WantClue/forge-os](https://github.com/WantClue/forge-os)

The NerdNOS 2.0.2 factory image comes from a fixed
[Bitaxe Web Flasher revision](https://github.com/bitaxeorg/bitaxe-web-flasher/tree/6cea6681e77809ab3e9fdfa87b9c5a37e014ab85/public/firmware).
The related [NerdMiner_v2 source](https://github.com/WantClue/NerdMiner_v2/commit/22588347597d24969f41ed56fad2641678ad59c1)
carries an MIT license. The exact source and build settings for the
factory image are unconfirmed. The NerdMiner_v2 license text is
available in the [NerdNOS notice](https://flash.solosatoshi.com/licenses/MIT-NerdNOS.txt).

Nano 3S USB firmware is published by [Mujina](https://github.com/IxTechCrypto/mujina).
The firmware catalog identifies its tagged release, image checksum, source
commit and mirrored project source archive. The K230 USB protocol implementation
credits [k230_flash_py](https://github.com/kendryte/k230_flash_py) under the
[MIT license](https://flash.solosatoshi.com/licenses/MIT-k230-flash-py.txt).

Mujina v5.3.0 is licensed under GPL version 3 or later. The USB image
contains separately licensed components. See [Nano firmware notices](https://flash.solosatoshi.com/licenses/Mujina-5.3.0.txt)
for the project archive, component notices and upstream references.
The project archive does not contain every component of the USB image.

The USB reader references Canaan Bright Sight's
[k230_flash](https://github.com/kendryte/k230_flash/tree/c6da137e84cb2dd6917192c175796bd28ca84916)
([BSD 2-Clause](https://flash.solosatoshi.com/licenses/BSD-2-Clause-k230-flash.txt)).
The loader binaries are fetched from upstream. Project licenses apply to their
respective materials. Third-party game data is licensed separately.

Affected ESP source packages include [libsecp256k1](https://github.com/bitcoin-core/secp256k1/tree/0cdc758a56360bf58a851fe91085a327ec97685a)
and its [MIT notice](https://flash.solosatoshi.com/licenses/MIT-libsecp256k1.txt).
The BAP-GT-TOUCH v1.0 tag lacks a root license file. The accompanying
[license](https://flash.solosatoshi.com/licenses/BAP-GT-TOUCH-LICENSE.txt)
comes from the [next upstream commit](https://github.com/bitaxeorg/BAP-GT-TOUCH/commit/ef57ef7fef588d3846426d4d95b102181298dfed).

The [firmware catalog](https://firmware.solosatoshi.com/firmware-index.json)
identifies available source archives and checksums for the listed projects.

The Naja Duo 1202 community image identifies Benjamin Wilson’s ESP-Miner
revision 3d4f0115. [Firmware source and notices](https://flash.solosatoshi.com/licenses.html#naja1202)
include the GPLv3 license and the libsecp256k1 and yyjson submodules.

The ESP loader programs packaged with esptool-js match the
[ESP Flasher Stub v1.2.2 release](https://github.com/espressif/esp-flasher-stub/releases/tag/v1.2.2).
Both are distributed under [Apache 2.0](https://flash.solosatoshi.com/licenses/Apache-2.0-esptool-js.txt).

Runtime components retain their own licenses. Copies required for distribution
are included under `public/licenses/` and summarized on `public/licenses.html`.

The locally hosted Manrope and Newsreader typefaces are distributed under the
SIL Open Font License version 1.1. Their license notices are included under
`public/licenses/`.
