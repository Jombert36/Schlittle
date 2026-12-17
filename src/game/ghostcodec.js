// Ghost-Frames kompakt speichern: [s, phi, anschieben] als Int16, base64. ~7 KB pro Minute.
const SCALE = [20, 10000, 1];
export function encodeFrames(frames) {
  const W = SCALE.length, arr = new Int16Array(frames.length * W);
  frames.forEach((f, i) => { for (let k = 0; k < W; k++) arr[i * W + k] = Math.max(-32768, Math.min(32767, Math.round((f[k] || 0) * SCALE[k]))); });
  const bytes = new Uint8Array(arr.buffer);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function decodeFrames(b64) {
  const s = atob(b64), bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  const arr = new Int16Array(bytes.buffer), W = SCALE.length, out = [];
  for (let i = 0; i + W <= arr.length; i += W) out.push([arr[i] / SCALE[0], arr[i + 1] / SCALE[1], arr[i + 2]]);
  return out;
}
