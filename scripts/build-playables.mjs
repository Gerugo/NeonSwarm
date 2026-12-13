import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {transform} from 'esbuild';

const rootDir = process.cwd();
const distDir = path.join(rootDir, 'dist');
const releaseDir = path.join(rootDir, 'release');
const zipPath = path.join(releaseDir, 'neon-swarm-survivor-playables.zip');
const shouldZip = process.argv.includes('--zip');

const MAX_SINGLE_FILE_BYTES = 512 * 1024;
const MAX_TOTAL_BUNDLE_BYTES = 15 * 1024 * 1024;

function makeCrc32Table() {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
}

const CRC_TABLE = makeCrc32Table();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function getDosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  const dosTime =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    ((date.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((year - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0x0f) << 5) |
    (date.getDate() & 0x1f);
  return {dosTime, dosDate};
}

function buildZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const {dosTime, dosDate} = getDosDateTime();

  for (const entry of entries) {
    const nameStr = entry.name.replace(/\\/g, '/');
    const nameBuf = Buffer.from(nameStr, 'utf8');
    const rawBuf = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data, 'utf8');
    const compressedBuf = zlib.deflateRawSync(rawBuf, {level: 9});
    const crc = crc32(rawBuf);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressedBuf.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressedBuf);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(0x0314, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressedBuf.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressedBuf.length;
  }

  const centralDirBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDirBuf, eocd]);
}

function formatKiB(bytes) {
  return `${(bytes / 1024).toFixed(2)} KiB`;
}

async function runBuild() {
  fs.rmSync(distDir, {recursive: true, force: true});
  fs.mkdirSync(distDir, {recursive: true});

  const cssSrc = fs.readFileSync(path.join(rootDir, 'src/game/styles.css'), 'utf8');
  const logicSrc = fs.readFileSync(path.join(rootDir, 'src/game/logic.js'), 'utf8');
  const fxSrc = fs.readFileSync(path.join(rootDir, 'src/game/fx.js'), 'utf8');
  const engineSrc = fs.readFileSync(path.join(rootDir, 'src/game/engine.js'), 'utf8');
  const htmlSrc = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');

  const [cssOut, logicOut, fxOut, engineOut] = await Promise.all([
    transform(cssSrc, {loader: 'css', minify: true}),
    transform(logicSrc, {loader: 'js', target: 'es2020', minify: true, legalComments: 'none'}),
    transform(fxSrc, {loader: 'js', target: 'es2020', minify: true, legalComments: 'none'}),
    transform(engineSrc, {loader: 'js', target: 'es2020', minify: true, legalComments: 'none'}),
  ]);

  let distHtml = htmlSrc
    .replace('./src/game/styles.css', './styles.css')
    .replace('./src/game/logic.js', './logic.js')
    .replace('./src/game/fx.js', './fx.js')
    .replace('./src/game/engine.js', './engine.js')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\r?\n\s*\r?\n+/g, '\n');

  const firstScriptMatch = distHtml.match(/<script\b[^>]*>/i);
  if (
    !firstScriptMatch ||
    !/src=["']https:\/\/www\.youtube\.com\/game_api\/v1["']/i.test(firstScriptMatch[0])
  ) {
    throw new Error('First <script> tag in dist/index.html must load https://www.youtube.com/game_api/v1');
  }

  const outputs = [
    {name: 'index.html', data: Buffer.from(distHtml, 'utf8')},
    {name: 'styles.css', data: Buffer.from(cssOut.code, 'utf8')},
    {name: 'logic.js', data: Buffer.from(logicOut.code, 'utf8')},
    {name: 'fx.js', data: Buffer.from(fxOut.code, 'utf8')},
    {name: 'engine.js', data: Buffer.from(engineOut.code, 'utf8')},
  ];

  let totalBytes = 0;
  let totalGzipBytes = 0;
  console.log('YouTube Playables build summary:');
  for (const out of outputs) {
    const outPath = path.join(distDir, out.name);
    fs.writeFileSync(outPath, out.data);
    const gzBytes = zlib.gzipSync(out.data, {level: 9}).length;
    totalBytes += out.data.length;
    totalGzipBytes += gzBytes;
    console.log(
      `  ${out.name.padEnd(12)} ${formatKiB(out.data.length).padStart(12)} (gzip: ${formatKiB(gzBytes)})`
    );
    if (out.data.length >= MAX_SINGLE_FILE_BYTES) {
      throw new Error(`${out.name} exceeds 512 KiB limit (${out.data.length} bytes)`);
    }
  }

  console.log(
    `  TOTAL        ${formatKiB(totalBytes).padStart(12)} (gzip: ${formatKiB(totalGzipBytes)})`
  );
  if (totalBytes >= MAX_TOTAL_BUNDLE_BYTES) {
    throw new Error(`Total bundle exceeds 15 MiB limit (${totalBytes} bytes)`);
  }

  if (shouldZip) {
    fs.mkdirSync(releaseDir, {recursive: true});
    const zipBuffer = buildZipBuffer(outputs);
    fs.writeFileSync(zipPath, zipBuffer);
    console.log(`Packaged ZIP: ${path.relative(rootDir, zipPath)} (${formatKiB(zipBuffer.length)})`);
  }
}

runBuild().catch((err) => {
  console.error(err);
  process.exit(1);
});
