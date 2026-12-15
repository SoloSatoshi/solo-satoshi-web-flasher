import { sha256 } from './firmware'
import { parseKdImage, verifyKdImage } from './k230'
import type { KdImage } from './mujinaTypes'

export type NanoLocalImage =
  | { kind: 'custom'; file: File; digest: string; image: KdImage }
  | { kind: 'restore'; file: File; digest: string }

export async function inspectNanoLocalImage(file: File, factoryHash?: string): Promise<NanoLocalImage> {
  const capacity = 256 * 1024 * 1024
  if (file.name.toLowerCase().endsWith('.bin')) {
    if (!factoryHash || file.size !== capacity) throw new Error('Choose the recognized 256 MiB factory backup for this Nano.')
    const digest = await sha256(new Uint8Array(await file.arrayBuffer()))
    if (digest !== factoryHash) throw new Error('This file does not match the original factory backup for this Nano.')
    return {kind:'restore',file,digest}
  }
  const image = await parseKdImage(file)
  if (!/^k230$/i.test(image.chipInfo) || !/^(?:k230[ _-]nano3s?|(?:avalon[ _-]?)?nano[ _-]?3s)$/i.test(image.boardInfo))
    throw new Error('Choose a K230 image built for the Avalon Nano 3S.')
  for (const [index,part] of image.partitions.entries()) {
    const end = part.offset + Math.max(part.writeSize,part.eraseSize)
    if (!part.contentSize || part.offset % 131072 || part.writeSize % 2048 ||
        (part.eraseSize > part.writeSize && (part.eraseSize % 131072 || part.writeSize % 131072)) ||
        end > Math.min(capacity,image.partitions[index+1]?.offset ?? capacity))
      throw new Error(`Partition ${part.name} has an unsupported Nano 3S storage layout.`)
  }
  await verifyKdImage(image,()=>{})
  const digest = await sha256(new Uint8Array(await file.arrayBuffer()))
  return {kind:'custom',file,digest,image}
}
