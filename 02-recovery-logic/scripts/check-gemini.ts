// Live Gemini check with a SYNTHETIC image (a generated rectangle, no personal data). Prints only a summary; never the key.
//   npm run check:gemini
// Exits non-zero when Gemini is not reachable, so the result is never mistaken for a pass.
import { deflateSync } from 'node:zlib';
import { visualAgent } from '../server/agents';
import { createGeminiClient, describeError } from '../server/gemini';

function crc32(buf: Buffer): number {
  let c, crc = 0xffffffff;
  for (const b of buf) { c = (crc ^ b) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; }
  return (crc ^ 0xffffffff) >>> 0;
}
const chunk = (type: string, data: Buffer) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};
/** 240x400 light-grey canvas with a black rounded-ish phone body, a blue screen and a red sticker. */
function syntheticPhonePng(): Uint8Array {
  const w = 240, h = 400, rows: Buffer[] = [];
  for (let y = 0; y < h; y++) {
    const row = Buffer.alloc(1 + w * 3); // filter byte 0
    for (let x = 0; x < w; x++) {
      let rgb = [225, 225, 225];
      if (x > 50 && x < 190 && y > 30 && y < 370) rgb = [20, 20, 20];
      if (x > 60 && x < 180 && y > 60 && y < 330) rgb = [40, 90, 200];
      if (x > 120 && x < 160 && y > 280 && y < 320) rgb = [210, 30, 30];
      row[1 + x * 3] = rgb[0]!; row[2 + x * 3] = rgb[1]!; row[3 + x * 3] = rgb[2]!;
    }
    rows.push(row);
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Uint8Array.from(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]));
}

const client = createGeminiClient(process.env);
if (!client) { console.log('No live Gemini client: GEMINI_API_KEY is not set (or AI_MODE=mock). Nothing was called.'); process.exit(2); }
const events: string[] = [];
try {
  console.log(`Model: ${client.model}`);
  try { console.log(`Ping (primary model) reply: ${JSON.stringify(await client.ping())}`); } catch (e) { console.log(`Ping (primary model) failed: ${describeError(e).slice(0, 120)}`); }
  const out = await visualAgent({ client, emit: e => events.push(`${e.agent}/${e.type}/${e.source}${e.type === 'fallback' ? ` (${e.message.slice(0, 150)})` : ''}`) }, { image: { bytes: syntheticPhonePng(), mimeType: 'image/png' }, hint: 'phone found near the food court' });
  const a = out.analysis;
  console.log(`Visual agent source: ${a.source}  category: ${a.category}  object: ${a.objectType}  colours: ${a.colors.join(', ')}  confidence: ${a.confidence}  private features: ${a.distinctiveFeatureCount}`);
  console.log(`Events: ${events.join(', ')}`);
  if (a.source !== 'gemini') { console.log('RESULT: FALLBACK (Gemini did not answer; the offline mock was used).'); process.exit(1); }
  console.log('RESULT: LIVE (Gemini analysed the synthetic image).');
} catch (e) { console.log(`RESULT: FAILED ${describeError(e)}`); process.exit(1); }
