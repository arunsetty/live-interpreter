// A QR code for a short link: version 5, error correction L, byte mode, up to 106 bytes, one block of data. Standard:
// ISO/IEC 18004. Returns rows of true (dark) and false, or null when the text is too long.
window.qrCode = (text) => {
  const N = 37, DATA = 108, EC = 26, bytes = [...new TextEncoder().encode(text)];
  if (bytes.length > 106) return null;
  // mode (4 bits), length (8), text, end mark, then the standard's padding bytes
  let bits = "0100" + [bytes.length, ...bytes].map((b) => b.toString(2).padStart(8, "0")).join("") + "0000";
  const code = bits.match(/.{8}/g).map((b) => parseInt(b, 2));
  for (let i = 0; code.length < DATA; i++) code.push(i % 2 ? 0x11 : 0xec);
  // Reed-Solomon error correction over GF(256)
  const mul = (a, b) => { let r = 0; for (; b; b >>= 1, a = (a << 1) ^ (a & 128 ? 0x11d : 0)) if (b & 1) r ^= a; return r; };
  let gen = [1];
  for (let i = 0, root = 1; i < EC; i++, root = mul(root, 2)) { const g = [...gen, 0]; gen.forEach((c, j) => { g[j + 1] ^= mul(c, root); }); gen = g; }
  const rest = Array(EC).fill(0);
  for (const b of code) { const f = b ^ rest.shift(); rest.push(0); for (let j = 0; j < EC; j++) rest[j] ^= mul(gen[j + 1], f); }
  const all = [...code, ...rest];
  const on = Array.from({ length: N }, () => Array(N).fill(false)), fixed = Array.from({ length: N }, () => Array(N).fill(false));
  const put = (x, y, v) => { if (x >= 0 && y >= 0 && x < N && y < N) { on[y][x] = !!v; fixed[y][x] = true; } };
  for (let i = 0; i < N; i++) { put(6, i, i % 2 === 0); put(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [N - 4, 3], [3, N - 4]]) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const d = Math.max(Math.abs(x), Math.abs(y)); put(cx + x, cy + y, d !== 2 && d !== 4); }
  for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) put(30 + x, 30 + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  // format: level L (01), mask 0
  let f = 0b01000, r = f; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >> 9) * 0x537);
  f = ((f << 10) | r) ^ 0x5412; const bit = (i) => (f >> i) & 1;
  for (let i = 0; i <= 5; i++) put(8, i, bit(i));
  put(8, 7, bit(6)); put(8, 8, bit(7)); put(7, 8, bit(8));
  for (let i = 9; i < 15; i++) put(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) put(N - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) put(8, N - 15 + i, bit(i));
  put(8, N - 8, true);
  let i = 0;
  for (let right = N - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < N; v++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = ((right + 1) & 2) === 0 ? N - 1 - v : v;
      if (fixed[y][x]) continue;
      on[y][x] = !!((all[i >> 3] >> (7 - (i & 7))) & 1) !== ((x + y) % 2 === 0); i++;
    }
  }
  return on;
};
