/** Standard PNG CRC-32, shared by export and import. Accepts separate chunks to
 * avoid copying entire image payloads just to validate their checksum. */
const table = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  return crc >>> 0;
});
// Advance eight bytes per iteration on large image and Vault chunks. Each
// successive table includes the CRC contribution of one more trailing byte.
function advance(previous: Uint32Array) {
  return previous.map(crc => (crc >>> 8) ^ table[crc & 255]!);
}
const t1 = advance(table), t2 = advance(t1), t3 = advance(t2);
const t4 = advance(t3), t5 = advance(t4), t6 = advance(t5), t7 = advance(t6);

export function pngCrc32(...parts: readonly Uint8Array[]): number {
  return extendPngCrc32(0, ...parts);
}

export function extendPngCrc32(previous: number, ...parts: readonly Uint8Array[]): number {
  let crc = previous ^ 0xffffffff;
  for (const bytes of parts) {
    let i = 0;
    for (; i + 8 <= bytes.length; i += 8) {
      crc = t7[(crc ^ bytes[i]!) & 255]! ^ t6[((crc >>> 8) ^ bytes[i+1]!) & 255]!
        ^ t5[((crc >>> 16) ^ bytes[i+2]!) & 255]! ^ t4[(crc >>> 24) ^ bytes[i+3]!]!
        ^ t3[bytes[i+4]!]! ^ t2[bytes[i+5]!]! ^ t1[bytes[i+6]!]! ^ table[bytes[i+7]!]!;
    }
    for (; i < bytes.length; i++) crc = (crc >>> 8) ^ table[(crc ^ bytes[i]!) & 255]!;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
