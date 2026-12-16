/*
 * Solo Satoshi Web Flasher
 * Copyright (C) 2026 Solo Satoshi LLC
 * SPDX-License-Identifier: GPL-3.0-only
 */

import { fetchFirmwareResource, loadManifest, sha256 } from './firmware'

const repository = 'https://github.com/IxTechCrypto/mujina'
const origin = 'https://firmware.solosatoshi.com'
function releaseInfo(tag: string, imageSize: number, imageSha256: string) {
  const fileName = `nano-mujina-${tag}-release.kdimg`
  return { tag, fileName, imageSize, imageSha256,
    sourceArchiveUrl: `${origin}/mujina/nano-3s/${tag}/${imageSha256}/mujina-a2149169b7d77af02997cc71d6029d542756d39f-source.tar.gz`,
    releaseUrl: `${repository}/releases/tag/${tag}`,
    downloadUrl: `${repository}/releases/download/${tag}/${fileName}`,
    mirrorUrl: `${origin}/mujina/nano-3s/${tag}/${imageSha256}/${fileName}`,
  }
}
export const nano3sRelease = releaseInfo('v5.3.0', 129_248_512,
  '72af3d32a517191dd2fdaf35e508793090caff073a8206c7af3ec0251568a3f3')

export async function currentNanoRelease(signal: AbortSignal) {
  const { manifest: { nano3s } } = await loadManifest(signal)
  if (!nano3s || nano3s.tag !== nano3sRelease.tag || nano3s.imageSha256 !== nano3sRelease.imageSha256 ||
      nano3s.imageSize !== nano3sRelease.imageSize || nano3s.sourceArchiveUrl !== nano3sRelease.sourceArchiveUrl ||
      nano3s.sourceCommit !== 'a2149169b7d77af02997cc71d6029d542756d39f' || nano3s.sourceSha256 !== '2a798699e4d49263463f026884211ee1c2539843320000b7b4ebe6d5679ce85e') {
    throw new Error('The Nano release does not match the pinned catalog entry.')
  }
  return nano3sRelease
}

export async function downloadNano3sRelease(signal: AbortSignal, onProgress: (progress: number) => void, release = nano3sRelease) {
  const options: RequestInit = {
    signal, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'force-cache',
  }
  // Older mirrors may carry only the original image. Verification always uses the unpacked bytes.
  const packed = typeof DecompressionStream === 'function'
    ? await fetchFirmwareResource(release.mirrorUrl + '.gz', options).catch((error) => {
        if (signal.aborted) throw error
        return null
      })
    : null
  const compressed = packed?.status === 200 && packed.body
  const response = compressed ? packed : await fetchFirmwareResource(release.mirrorUrl, options)
  if (!response.ok || !response.body) throw new Error('The firmware download is unavailable.')
  const stream = compressed ? response.body.pipeThrough(new DecompressionStream('gzip')) : response.body
  const reader = stream.getReader()
  let lastProgress = -1
  const chunks: BlobPart[] = []
  let received = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      received += value.byteLength
      if (received > release.imageSize) throw new Error('The firmware download exceeded its expected size.')
      chunks.push(value as Uint8Array<ArrayBuffer>)
      const progress = Math.floor(received * 100 / release.imageSize)
      if (progress !== lastProgress) {
        lastProgress = progress
        onProgress(progress)
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
  return new File(chunks, release.fileName, { type: 'application/octet-stream' })
}

export async function prepareNano3sImage(file: File, release = nano3sRelease) {
  if (file.size !== release.imageSize
    || await sha256(new Uint8Array(await file.arrayBuffer())) !== release.imageSha256) {
    throw new Error('The image does not match the listed Mujina release.')
  }

  return { file, listedRelease: true }
}
