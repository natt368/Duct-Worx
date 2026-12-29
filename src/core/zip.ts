/** A small zip writer (no compression). */
export function zip(files: [name: string, text: string][]): Uint8Array {
  const te = new TextEncoder();
  const crc = (u: Uint8Array) => { let c = -1; for (const b of u) { c ^= b; for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; };
  const L: Uint8Array[] = [], D: Uint8Array[] = [];
  let at = 0;
  const h = (n: number, z: [number, 2 | 4, number][]) => {
    const u = new Uint8Array(n), d = new DataView(u.buffer);
    z.forEach(([o, s, v]) => (s === 4 ? d.setUint32(o, v, true) : d.setUint16(o, v, true)));
    return u;
  };
  for (const [nm, t] of files) {
    const n = te.encode(nm), u = te.encode(t), c = crc(u);
    L.push(h(30, [[0, 4, 0x04034b50], [4, 2, 20], [12, 2, 33], [14, 4, c], [18, 4, u.length], [22, 4, u.length], [26, 2, n.length]]), n, u);
    D.push(h(46, [[0, 4, 0x02014b50], [4, 2, 20], [6, 2, 20], [14, 2, 33], [16, 4, c], [20, 4, u.length], [24, 4, u.length], [28, 2, n.length], [42, 4, at]]), n);
    at += 30 + n.length + u.length;
  }
  const ds = D.reduce((a, u) => a + u.length, 0);
  const all = [...L, ...D, h(22, [[0, 4, 0x06054b50], [8, 2, files.length], [10, 2, files.length], [12, 4, ds], [16, 4, at]])];
  const r = new Uint8Array(at + ds + 22);
  let q = 0;
  for (const u of all) { r.set(u, q); q += u.length; }
  return r;
}
