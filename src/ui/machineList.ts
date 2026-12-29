import type { MachineState } from '../data/types';
import { STATUS_META } from '../domain/machineStatus';
import { badge, drum, subText } from './floorPlan';
import { el, icon } from './dom';

/** 列表視圖（承接原版） */
export function renderMachineList(
  machines: MachineState[],
  now: number,
  onOpen: (id: string) => void,
): HTMLElement {
  const root = el('div', 'glass card divide-y divide-black/5 overflow-hidden');
  for (const m of machines) {
    const btn = el('button', 'w-full flex items-center gap-3 p-3.5 text-left');
    btn.type = 'button';
    btn.setAttribute('aria-label', `${m.label} ${STATUS_META[m.status].label}`);
    btn.addEventListener('click', () => onOpen(m.machineId));
    const mid = el('span', 'flex-1 min-w-0');
    const title = el('span', 'font-extrabold block', m.label);
    if (m.mine) title.append(el('span', 'text-[#007AFF] text-[11px]', ' 我的'));
    const current = m.sensors ? m.sensors.currentA.toFixed(2) : '–';
    mid.append(
      title,
      el('span', 'num text-[12px] text-[#8E8E93]', `${subText(m, now)} · 排隊 ${m.queueCount} 人 · ${current} A`),
    );
    btn.append(drum(m, 46), mid, badge(m), icon('chevron-right', 'w-4 h-4 text-[#C7C7CC]'));
    root.append(btn);
  }
  return root;
}
