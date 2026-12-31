// Tiny orbit helper for the example pages: drag = yaw/pitch, wheel = zoom.
export function makeOrbit(canvas, { yaw = 0, pitch = 0.25, dist = 20, target = [0, 0, 0], minD = 2, maxD = 4000 } = {}) {
  const o = { yaw, pitch, dist, target, drag: false, lx: 0, ly: 0 };
  canvas.addEventListener('pointerdown', e => { o.drag = true; o.lx = e.clientX; o.ly = e.clientY; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointerup', e => { o.drag = false; });
  canvas.addEventListener('pointermove', e => {
    if (!o.drag) return;
    o.yaw -= (e.clientX - o.lx) * 0.005;
    o.pitch = Math.max(-1.5, Math.min(1.5, o.pitch + (e.clientY - o.ly) * 0.005));
    o.lx = e.clientX; o.ly = e.clientY;
  });
  canvas.addEventListener('wheel', e => { o.dist = Math.max(minD, Math.min(maxD, o.dist * (1 + Math.sign(e.deltaY) * 0.1))); e.preventDefault(); }, { passive: false });
  o.eye = () => [
    o.target[0] + Math.cos(o.pitch) * Math.sin(o.yaw) * o.dist,
    o.target[1] + Math.sin(o.pitch) * o.dist,
    o.target[2] + Math.cos(o.pitch) * Math.cos(o.yaw) * o.dist,
  ];
  return o;
}
