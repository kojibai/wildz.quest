import type { LanternHand } from "./wilds-field-games";

// 8 × 7 cells, suit-major, followed by the common back. Never put the
// unrevealed face into a label, React key, texture coordinate or mesh.
export const LANTERN_BACK = 52;

export function lanternFace(id: number, hidden = false) {
  return hidden || !Number.isInteger(id) || id < 0 || id >= 52 ? LANTERN_BACK : id;
}

export function lanternPrintPosition(face: number) {
  return `${(face % 8) * 100 / 7}% ${Math.floor(face / 8) * 100 / 6}%`;
}

export function lanternTableLayout(hand?: LanternHand, guest?: readonly number[]) {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  function card(face: number, x: number, y: number, z: number, angle: number, width: number) {
    const offset = positions.length / 3;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    // A clipped paper corner and a half-texel inset prevent neighbouring
    // prints from showing through the edges as the camera approaches.
    const points = [[.06,0],[0,.04],[0,.96],[.06,1],[.94,1],[1,.96],[1,.04],[.94,0]] as const;
    for (const [u, v] of points) {
      const dx = (u - .5) * width, dz = (v - .5) * width * 136 / 96;
      positions.push(x + dx*cos - dz*sin, y, z + dx*sin + dz*cos);
      uvs.push(((face % 8)*96 + .5 + u*95)/768, 1 - (Math.floor(face/8)*136 + .5 + v*135)/952);
    }
    for (let i = 1; i < points.length-1; i++) indices.push(offset,offset+i,offset+i+1);
  }
  function row(cards: readonly number[], z: number, dealer = false, visitor = false) {
    const step = Math.min(.141, .54 / cards.length);
    cards.forEach((id, i) => {
      const across = i - (cards.length - 1) / 2;
      card(lanternFace(id, dealer && i === 1 && !hand?.result && !!hand && !("river" in hand)),
        across * step, .007 + i * .0016, z + Math.abs(across) * .003,
        (dealer ? Math.PI : 0) + across * .045, visitor ? .11 : .128);
    });
  }
  card(LANTERN_BACK, .43, .095, 0, 0, .129);
  if (hand) {
    row(hand.player, guest?.length ? .048 : .137);
    row(hand.dealer, guest?.length ? -.229 : -.137, true);
    if ("river" in hand && typeof hand.river==="number") card(lanternFace(hand.river),-.39,.012,0,-.08,.128);
  }
  if (guest?.length) row(guest, hand ? .308 : .137, false, true);
  return {positions, uvs, indices};
}
