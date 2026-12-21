const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SVG_PATH = path.join(ROOT, 'build', 'icon.svg');
const PNG_PATH = path.join(ROOT, 'build', 'icon.png');
const ICO_PATH = path.join(ROOT, 'build', 'icon.ico');

function bitmapToIcoDib(bgraBuffer, size) {
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0); // biSize
  header.writeInt32LE(size, 4); // biWidth
  header.writeInt32LE(size * 2, 8); // biHeight (XOR + AND)
  header.writeUInt16LE(1, 12); // biPlanes
  header.writeUInt16LE(32, 14); // biBitCount (BGRA)
  header.writeUInt32LE(0, 16); // BI_RGB
  header.writeUInt32LE(size * size * 4, 20); // biSizeImage

  // Flip rows bottom-to-top for BMP DIB order
  const rowBytes = size * 4;
  const xorMask = Buffer.alloc(size * rowBytes);
  for (let y = 0; y < size; y++) {
    const srcOffset = (size - 1 - y) * rowBytes;
    const dstOffset = y * rowBytes;
    bgraBuffer.copy(xorMask, dstOffset, srcOffset, srcOffset + rowBytes);
  }

  // 1-bit AND mask padded to 4-byte row boundary
  const andRowBytes = Math.ceil(size / 32) * 4;
  const andMask = Buffer.alloc(andRowBytes * size, 0);

  return Buffer.concat([header, xorMask, andMask]);
}

function buildIco(frames) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(frames.length, 4);

  const dirEntries = [];
  let offset = 6 + frames.length * 16;

  for (const frame of frames) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(frame.size >= 256 ? 0 : frame.size, 0);
    entry.writeUInt8(frame.size >= 256 ? 0 : frame.size, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(frame.payload.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += frame.payload.length;
  }

  return Buffer.concat([header, ...dirEntries, ...frames.map((f) => f.payload)]);
}

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const svg = fs.readFileSync(SVG_PATH, 'utf8');
  const html = `<!doctype html><html><body style="margin:0;padding:0;width:256px;height:256px;overflow:hidden;background:transparent;">${svg}</body></html>`;

  const win = new BrowserWindow({
    width: 256,
    height: 256,
    show: false,
    frame: false,
    transparent: true,
    webPreferences: {
      offscreen: true,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  await new Promise((r) => setTimeout(r, 120));

  const captured = await win.webContents.capturePage({ x: 0, y: 0, width: 256, height: 256 });
  fs.writeFileSync(PNG_PATH, captured.toPNG());

  const sizes = [16, 32, 48, 64, 256];
  const frames = sizes.map((size) => {
    const img = size === 256 ? captured : captured.resize({ width: size, height: size, quality: 'best' });
    const payload = size === 256 ? img.toPNG() : bitmapToIcoDib(img.toBitmap(), size);
    return { size, payload };
  });

  fs.writeFileSync(ICO_PATH, buildIco(frames));
  console.log(`Generated ${PNG_PATH} and ${ICO_PATH} (${frames.map((f) => f.size).join(', ')}px)`);

  win.destroy();
  app.quit();
}).catch((err) => {
  console.error(err);
  app.exit(1);
});
