import type { MachineState } from '../data/types';
import { STATUS_META } from '../domain/machineStatus';
import { formatDuration } from '../services/clockService';
import { el } from './dom';

export function subText(m: MachineState, now: number): string {
  switch (m.status) {
    case 'washing':
    case 'finishing':
      return m.remainUntil ? `剩 ${formatDuration(m.remainUntil - now)}` : '洗滌中';
    case 'completed':
      return '等待取衣';
    case 'occupied':
      return m.completedSince ? `佔用 ${formatDuration(now - m.completedSince)}` : '長時間未取衣';
    case 'error':
      return m.fixUntil ? `維修中 · 剩 ${formatDuration(m.fixUntil - now)}` : '維修中';
    case 'door_open':
      return '門開啟';
    case 'offline':
      return '裝置離線';
    case 'unknown':
      return '狀態未知';
    case 'idle':
      return '可立即使用';
  }
}

export function drum(m: MachineState, size: number): HTMLElement {
  const run = m.status === 'washing' || m.status === 'finishing';
  const d = el('div', `drum ${run ? 'spin' : ''}`);
  d.style.width = `${size}px`;
  d.style.height = `${size}px`;
  d.style.margin = '0 auto';
  if (run) {
    const bubbles: Array<[string, string, string, string]> = [
      ['16%', '26%', '58%', '0s'],
      ['11%', '58%', '44%', '.7s'],
      ['8%', '44%', '26%', '1.3s'],
    ];
    for (const [s, left, top, delay] of bubbles) {
      const b = el('span', 'bubble');
      b.style.width = s;
      b.style.height = s;
      b.style.left = left;
      b.style.top = top;
      b.style.animationDelay = delay;
      d.append(b);
    }
  }
  return d;
}

export function badge(m: MachineState): HTMLElement {
  const meta = STATUS_META[m.status];
  const wrap = el('span', 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold', meta.label);
  wrap.style.background = meta.bg;
  wrap.style.color = meta.color;
  const dot = el('span', `w-1.5 h-1.5 rounded-full ${m.status === 'washing' || m.status === 'occupied' ? 'pulse-dot' : ''}`);
  dot.style.background = meta.color;
  wrap.prepend(dot);
  return wrap;
}

export function machineTitle(m: MachineState): HTMLElement {
  const p = el('p', 'font-extrabold mt-2', m.label);
  if (m.mine) p.append(el('span', 'text-[#007AFF] text-[11px]', ' 我的'));
  return p;
}

/** 平面圖視圖（承接原版磁磚地板 + 機台卡片） */
export function renderFloorPlan(
  machines: MachineState[],
  floorLabel: string,
  now: number,
  onOpen: (id: string) => void,
): HTMLElement {
  const root = el('div', 'tile card p-4');
  const head = el('div', 'flex justify-between items-center mb-3');
  head.append(
    el('span', 'text-[12px] font-bold text-[#8E8E93]', `${floorLabel}平面圖`),
    el('span', 'text-[12px] text-[#8E8E93]', '點選機台查看模擬感測器'),
  );
  const grid = el('div', 'grid grid-cols-2 gap-3');
  for (const m of machines) {
    const btn = el('button', 'machine glass card p-3 text-center');
    btn.type = 'button';
    btn.setAttribute('aria-label', `${m.label} ${STATUS_META[m.status].label}`);
    btn.addEventListener('click', () => onOpen(m.machineId));
    const badgeWrap = el('div', 'mt-1');
    badgeWrap.append(badge(m));
    btn.append(drum(m, 74), machineTitle(m), badgeWrap, el('p', 'num text-[12px] text-[#8E8E93] mt-1', subText(m, now)));
    grid.append(btn);
  }
  const foot = el('div', 'flex justify-between text-[11px] text-[#AEAEB2] mt-3 px-1');
  foot.append(el('span', undefined, '🚪 入口'), el('span', undefined, '🧺 折衣桌'), el('span', undefined, '🪟 窗'));
  root.append(head, grid, foot);
  return root;
}
