// Swept expanded box test; conservative capsule bounds cannot miss a thin wall.
export function sweptBodyBox(radius: number, sx: number, sz: number, tx: number, tz: number, x: number, z: number, hx: number, hz: number) {
    const dx = tx - sx, dz = tz - sz;
    let low = 0, high = 1;
    if (Math.abs(dx) < 1e-12) { if (Math.abs(sx - x) > hx + radius) return false; }
    else { const a = (x - hx - radius - sx) / dx, b = (x + hx + radius - sx) / dx; low = Math.max(low, Math.min(a, b)); high = Math.min(high, Math.max(a, b)); }
    if (Math.abs(dz) < 1e-12) { if (Math.abs(sz - z) > hz + radius) return false; }
    else { const a = (z - hz - radius - sz) / dz, b = (z + hz + radius - sz) / dz; low = Math.max(low, Math.min(a, b)); high = Math.min(high, Math.max(a, b)); }
    return low <= high;
  }
