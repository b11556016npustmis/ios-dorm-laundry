import type { SensorSample } from '../domain/machine';

/** 電流歷史折線圖（含 0.5A 參考閾值虛線），承接原版 Canvas 圖表。 */
export function drawCurrentChart(canvas: HTMLCanvasElement, history: SensorSample[]): void {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = 90;
  if (!w) return;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);
  const max = 6;
  const data = history.map((s) => s.currentA);
  ctx.strokeStyle = 'rgba(255,59,48,.5)';
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  const ty = h - 8 - (0.5 / max) * (h - 20);
  ctx.moveTo(0, ty);
  ctx.lineTo(w, ty);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(255,59,48,.8)';
  ctx.font = '9px sans-serif';
  ctx.fillText('0.5A 閾值', 4, ty - 3);
  if (data.length < 2) return;
  const xAt = (i: number) => (i / Math.max(1, data.length - 1)) * (w - 8) + 4;
  const yAt = (v: number) => h - 8 - (Math.min(v, max) / max) * (h - 20);
  ctx.beginPath();
  data.forEach((v, i) => (i ? ctx.lineTo(xAt(i), yAt(v)) : ctx.moveTo(xAt(i), yAt(v))));
  ctx.strokeStyle = '#007AFF';
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.lineTo(xAt(data.length - 1), h - 8);
  ctx.lineTo(4, h - 8);
  ctx.closePath();
  ctx.fillStyle = 'rgba(0,122,255,.14)';
  ctx.fill();
}
