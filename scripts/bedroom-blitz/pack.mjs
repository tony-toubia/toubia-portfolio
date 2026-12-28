// Moves Bedroom Blitz's assets between room.js and a folder of raw files.
//   node pack.mjs unpack <room.js> <raw dir>
//   node pack.mjs pack <raw dir> <room.js>
import fs from 'node:fs';
import zlib from 'node:zlib';

const MESHES = ['Bedroom', 'Track', ...['Scarlet', 'Switchback', 'Boardwalk', 'Nightfall'].flatMap(n => [n, 'Wheel' + n])];
const SURFACES = ['wood_floor', 'rough_linen', 'wood_table_001', 'painted_plaster_wall'].flatMap(n => ['Diffuse', 'Rough', 'nor_dx'].map(k => `${n}_${k}.jpg`));
const IMAGES = [...SURFACES, 'rug_Diffuse.webp', 'floor_light.webp', 'floor_sun.webp', 'floor_bounce.webp', 'probe.png', 'sky.webp', 'detail_paint.webp', 'detail_paper.webp'];
const FONTS = ['display.woff2', 'body.woff2'];
const [job, from, to] = process.argv.slice(2);
const stem = f => f.replace(/\.\w+$/, '');

// Store each vertex byte column together as differences, and indices as steps from the
// previous one. Same content, but gzip shrinks it far better. game.js reverses this.
function encode(raw) {
  const out = Buffer.from(raw);
  for (let at = 0; at < raw.length;) {
    const verts = raw.readUInt32LE(at), indices = raw.readUInt32LE(at + 60);
    at += 64;
    let put = at;
    for (let k = 0; k < 36; k++) {
      let last = 0;
      for (let v = 0; v < verts; v++) {
        const b = raw[at + v * 36 + k];
        out[put++] = b - last;
        last = b;
      }
    }
    at += verts * 36;
    let last = 0;
    for (let i = 0; i < indices; i++) {
      const x = raw.readUInt16LE(at + i * 2), step = (x - last) & 65535;
      out[at + i] = step;
      out[at + indices + i] = step >> 8;
      last = x;
    }
    at += indices * 2;
  }
  return out;
}

function decode(raw) {
  const out = Buffer.from(raw);
  for (let at = 0; at < raw.length;) {
    const verts = raw.readUInt32LE(at), indices = raw.readUInt32LE(at + 60);
    at += 64;
    for (let k = 0; k < 36; k++) for (let v = 0, last = 0; v < verts; v++) out[at + v * 36 + k] = last = (last + raw[at + k * verts + v]) & 255;
    at += verts * 36;
    for (let i = 0, last = 0; i < indices; i++) {
      last = (last + raw[at + i] + (raw[at + indices + i] << 8)) & 65535;
      out.writeUInt16LE(last, at + i * 2);
    }
    at += indices * 2;
  }
  return out;
}

if (job === 'unpack') {
  const data = new Function(fs.readFileSync(from, 'utf8') + ';return data')();
  fs.mkdirSync(to, { recursive: true });
  for (const [name, value] of Object.entries(data)) {
    if (name === 'planes') continue;
    const image = /^data:image\/(\w+);base64,/.exec(value);
    const bytes = Buffer.from(image ? value.slice(image[0].length) : value, 'base64');
    if (image) fs.writeFileSync(`${to}/${name}.${image[1].replace('jpeg', 'jpg')}`, bytes);
    else if (bytes[0] === 0x1f) {
      const mesh = zlib.gunzipSync(bytes);
      fs.writeFileSync(`${to}/${name}.bin`, data.planes ? decode(mesh) : mesh);
    }
    else fs.writeFileSync(`${to}/${name}.woff2`, bytes);
  }
  // The builders read the untouched originals from *.src.bin.
  for (const n of ['Bedroom', 'Scarlet']) if (!fs.existsSync(`${to}/${n}.src.bin`)) fs.copyFileSync(`${to}/${n}.bin`, `${to}/${n}.src.bin`);
} else if (job === 'pack') {
  const data = { planes: '1' };
  for (const n of MESHES) data[n] = zlib.gzipSync(encode(fs.readFileSync(`${from}/${n}.bin`)), { level: 9 }).toString('base64');
  for (const f of IMAGES) data[stem(f)] = `data:image/${f.split('.').pop().replace('jpg', 'jpeg')};base64,` + fs.readFileSync(`${from}/${f}`, 'base64');
  for (const f of FONTS) data[stem(f)] = fs.readFileSync(`${from}/${f}`, 'base64');
  fs.writeFileSync(to, `const data=${JSON.stringify(data)};`);
  for (const [k, v] of Object.entries(data)) if (v.length > 2e5) console.log(k.padEnd(28), (v.length / 1e6).toFixed(2), 'MB');
  console.log('total', (fs.statSync(to).size / 1e6).toFixed(2), 'MB');
} else throw Error('unpack or pack?');
