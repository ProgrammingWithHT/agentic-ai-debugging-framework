/** Packs text files into an uncompressed zip in memory, which is what Python's importer reads. */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function zip(files: Record<string, string>): Blob {
  const encoder = new TextEncoder();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const directory: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;

  const header = (signature: number, length: number, fields: [at: number, value: number, bytes: 2 | 4][]) => {
    const bytes = new Uint8Array(length);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, signature, true);
    for (const [at, value, size] of fields) size === 2 ? view.setUint16(at, value, true) : view.setUint32(at, value, true);
    return bytes;
  };

  const DATE = 0x5821; // 1 January 2024: a zip needs a valid date
  for (const [name, text] of Object.entries(files)) {
    const [path, body] = [encoder.encode(name), encoder.encode(text)];
    const [crc, size] = [crc32(body), body.length];
    parts.push(
      header(0x04034b50, 30, [[4, 20, 2], [6, 0x800, 2], [12, DATE, 2], [14, crc, 4], [18, size, 4], [22, size, 4], [26, path.length, 2]]),
      path,
      body,
    );
    directory.push(
      header(0x02014b50, 46, [[4, 20, 2], [6, 20, 2], [8, 0x800, 2], [14, DATE, 2], [16, crc, 4], [20, size, 4], [24, size, 4], [28, path.length, 2], [42, offset, 4]]),
      path,
    );
    offset += 30 + path.length + size;
  }
  const directorySize = directory.reduce((sum, part) => sum + part.length, 0);
  const count = Object.keys(files).length;
  const end = header(0x06054b50, 22, [[8, count, 2], [10, count, 2], [12, directorySize, 4], [16, offset, 4]]);
  return new Blob([...parts, ...directory, end], { type: 'application/zip' });
}
