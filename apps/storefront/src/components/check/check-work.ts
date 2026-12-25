/** The small calculation the server asks for (internal/captcha `worked`): SHA-256 of "<id>:<nonce>"
 * must start with `bits` zero bits. It runs while the buyer looks at the picture. */
export async function solveWork(id: string, bits: number): Promise<string> {
  const text = new TextEncoder();
  for (let from = 0; ; from += 256) {
    const sums = await Promise.all(Array.from({ length: 256 }, (_, i) => crypto.subtle.digest('SHA-256', text.encode(`${id}:${from + i}`))));
    const hit = sums.findIndex((s) => new DataView(s).getUint32(0) >>> (32 - bits) === 0);
    if (hit >= 0) return String(from + hit);
  }
}
