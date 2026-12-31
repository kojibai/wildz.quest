import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import QRCode from "qrcode";
import {
  createWildsWalletReceiveCoordinate, encodeWildsWalletReceiveCoordinate, parseWildsWalletReceiveCoordinate
} from "../src/features/play/wallet/wilds-wallet-coordinate";

test("the scanner leaves jsQR cold until use, then reads the original coordinate and rejects blank frames", async () => {
  const require = createRequire(import.meta.url);
  const decoder = require.resolve("jsqr");
  const scanner = await import("../src/features/play/wallet/WildsWalletQrScanner");
  assert.equal(require.cache[decoder], undefined);
  const read = await scanner.openWalletQrReader();
  const coordinate = createWildsWalletReceiveCoordinate({
    recipientUsername: "fixture", recipientLocator: "wildz:receive:v2.a.b.c"
  });
  const { modules } = QRCode.create(encodeWildsWalletReceiveCoordinate(coordinate));
  const scale = 4, margin = 4, size = (modules.size + 2 * margin) * scale;
  const data = new Uint8ClampedArray(size * size * 4).fill(255);
  const image = { getImageData: () => ({ data }) } as unknown as CanvasRenderingContext2D;
  assert.equal(read(image, size, size), null);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const row = Math.floor(y / scale) - margin, col = Math.floor(x / scale) - margin;
    if (row >= 0 && col >= 0 && row < modules.size && col < modules.size && modules.get(row, col)) {
      const i = (y * size + x) * 4;
      data.fill(0, i, i + 3);
    }
  }
  const value = read(image, size, size);
  assert.ok(value);
  assert.deepEqual(parseWildsWalletReceiveCoordinate(value), coordinate);
});
