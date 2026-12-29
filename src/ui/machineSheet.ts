import { PLANS } from '../config/dormConfig';
import type { WashPlan } from '../domain/machine';
import type { AppSnapshot, MachineState } from '../data/types';
import { formatDuration } from '../services/clockService';
import { drawCurrentChart } from './charts';
import { badge, drum, subText } from './floorPlan';
import { queueInfo } from './queueView';
import { el, icon } from './dom';

export interface SheetActions {
  startWash(machineId: string, planId: string): void;
  joinQueue(machineId: string): void;
  cancelQueue(machineId: string): void;
  takeClothes(machineId: string): void;
  reportFault(machineId: string): void;
  restoreMachine(machineId: string): void;
  refreshIcons(): void;
}

/**
 * Bottom Sheet（承接原版外觀與動畫）。
 * 修正原版競態：關閉 timeout 保存並在重開時清除，快速開關不會被舊 timeout 關掉。
 * 支援 Esc 關閉與開啟時焦點移入。
 */
export class MachineSheet {
  private openId: string | null = null;
  private selPlan = 'std';
  private closeTimer: number | null = null;
  private lastSig = '';

  constructor(
    private wrap: HTMLElement,
    private sheet: HTMLElement,
    private body: HTMLElement,
    private actions: SheetActions,
    private plans: WashPlan[] = PLANS,
  ) {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.openId) this.close();
    });
  }

  get isOpen(): boolean {
    return this.openId !== null;
  }

  open(id: string, snapshot: AppSnapshot): void {
    if (this.closeTimer !== null) {
      window.clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
    this.openId = id;
    this.selPlan = this.plans.find((p) => p.id === 'std')?.id ?? this.plans[0]?.id ?? 'std';
    this.lastSig = '';
    this.render(snapshot, true);
    this.wrap.classList.remove('hidden');
    requestAnimationFrame(() => this.sheet.classList.remove('translate-y-full'));
    const closeBtn = this.body.querySelector<HTMLButtonElement>('[data-close]');
    closeBtn?.focus();
  }

  close(): void {
    this.openId = null;
    this.sheet.classList.add('translate-y-full');
    if (this.closeTimer !== null) window.clearTimeout(this.closeTimer);
    this.closeTimer = window.setTimeout(() => {
      this.wrap.classList.add('hidden');
      this.closeTimer = null;
    }, 380);
  }

  render(snapshot: AppSnapshot, force = false): void {
    if (!this.openId) return;
    const m = snapshot.machines.find((x) => x.machineId === this.openId);
    if (!m) return;
    const sig = [m.status, m.queueCount, m.myQueuePosition, m.mine, this.selPlan, snapshot.balance].join('|');
    if (force || sig !== this.lastSig) {
      this.lastSig = sig;
      this.build(m, snapshot);
      this.actions.refreshIcons();
    }
    this.updateValues(m, snapshot.simNow);
  }

  private build(m: MachineState, snapshot: AppSnapshot): void {
    const head = el('div', 'flex items-center gap-4 mb-4');
    const headMid = el('div', 'flex-1');
    const title = el('h2', 'text-[24px] font-extrabold', `${m.label} `);
    title.append(el('span', 'text-[14px] text-[#8E8E93] font-bold', m.floorId));
    const badgeWrap = el('div', 'mt-1');
    badgeWrap.append(badge(m));
    const sub = el('p', 'num text-[14px] font-semibold mt-1');
    sub.id = 'sheetSub';
    headMid.append(title, badgeWrap, sub, queueInfo(m));
    const closeBtn = el('button', 'btn w-9 h-9 rounded-full bg-[rgba(118,118,128,.16)] flex items-center justify-center');
    closeBtn.type = 'button';
    closeBtn.dataset.close = '1';
    closeBtn.setAttribute('aria-label', '關閉');
    closeBtn.append(icon('x', 'w-4 h-4'));
    closeBtn.addEventListener('click', () => this.close());
    head.append(drum(m, 84), headMid, closeBtn);

    const sensorTitle = el('p', 'text-[13px] font-bold text-[#8E8E93] mb-2', '模擬感測數據（DEMO）');
    const sensorGrid = el('div', 'grid grid-cols-4 gap-2 mb-4');
    const sensorDefs: Array<[string, string, string, string]> = [
      ['zap', '電流', 'current', 'A'],
      ['plug-zap', '電壓', 'voltage', 'V'],
      ['door-open', '門蓋角度', 'doorAngle', '°'],
      ['weight', '衣物重量', 'weight', 'kg'],
    ];
    for (const [iconName, label, key, unit] of sensorDefs) {
      const card = el('div', 'glass card p-3 text-center');
      const value = el('p', 'num font-extrabold text-[16px]');
      const span = el('span', undefined, '–');
      span.id = `sv-${key}`;
      value.append(span, el('span', 'text-[11px] text-[#8E8E93] font-semibold', ` ${unit}`));
      card.append(icon(iconName, 'w-4 h-4 mx-auto text-[#007AFF]'), el('p', 'text-[11px] font-bold text-[#8E8E93] mt-1', label), value);
      sensorGrid.append(card);
    }

    const chartCard = el('div', 'glass card p-3 mb-4');
    const canvas = el('canvas', 'w-full');
    canvas.id = 'chart';
    canvas.style.height = '90px';
    canvas.setAttribute('aria-label', '模擬電流歷史折線圖');
    chartCard.append(el('p', 'text-[12px] font-bold text-[#8E8E93] mb-1', '模擬電流歷史（最近取樣 · 每 5 秒）'), canvas);

    this.body.replaceChildren(head, sensorTitle, sensorGrid, chartCard, this.actionArea(m, snapshot), this.faultButton(m));
  }

  private actionArea(m: MachineState, snapshot: AppSnapshot): HTMLElement {
    const wrap = el('div');
    const primary = (label: string, cls: string, fn: () => void) => {
      const b = el('button', `btn w-full py-3.5 text-white font-bold text-[16px] ${cls}`, label);
      b.type = 'button';
      b.addEventListener('click', fn);
      return b;
    };
    if (m.status === 'idle' || m.status === 'door_open') {
      wrap.append(el('p', 'text-[13px] font-bold text-[#8E8E93] mb-2', '選擇方案（DEMO 模擬交易）'));
      const grid = el('div', 'grid grid-cols-3 gap-2 mb-3');
      for (const p of this.plans) {
        const b = el('button', `plan glass card p-3 text-center ${this.selPlan === p.id ? 'sel' : ''}`);
        b.type = 'button';
        b.style.border = '1.5px solid rgba(0,0,0,.08)';
        b.setAttribute('aria-label', p.name);
        b.append(
          icon(p.icon, 'w-5 h-5 mx-auto text-[#007AFF]'),
          el('p', 'font-bold text-[14px] mt-1', p.name),
          el('p', 'num text-[12px] text-[#8E8E93]', `${p.minutes} 分 · $${p.price}`),
        );
        b.addEventListener('click', () => {
          this.selPlan = p.id;
          this.render(snapshot, true);
        });
        grid.append(b);
      }
      wrap.append(grid, primary('開始洗衣（模擬）', 'bg-[#007AFF]', () => this.actions.startWash(m.machineId, this.selPlan)));
    } else if (m.mine && (m.status === 'completed' || m.status === 'occupied')) {
      wrap.append(primary('我已取衣完成', 'bg-[#34C759]', () => this.actions.takeClothes(m.machineId)));
    } else if (m.mine) {
      wrap.append(el('p', 'text-center text-[14px] font-semibold text-[#007AFF] py-2', '你的衣物洗滌中，完成會通知你（模擬）'));
    } else if (m.status === 'error' || m.status === 'offline' || m.status === 'unknown') {
      const p = el('p', 'text-center text-[14px] font-semibold text-[#8E8E93] py-2');
      p.id = 'fixLine';
      wrap.append(p);
    } else if (m.myQueuePosition !== null) {
      wrap.append(
        el('p', 'text-center text-[14px] font-semibold text-[#FF9500] py-2', `你排在第 ${m.myQueuePosition} 位，有空機將通知你（模擬）`),
        primary('取消排隊', 'bg-[#8E8E93]', () => this.actions.cancelQueue(m.machineId)),
      );
    } else {
      wrap.append(primary(`預約排隊（目前 ${m.queueCount} 人）`, 'bg-[#1C1C1E]', () => this.actions.joinQueue(m.machineId)));
    }
    return wrap;
  }

  private faultButton(m: MachineState): HTMLElement {
    const isError = m.status === 'error';
    const b = el(
      'button',
      `btn w-full mt-3 py-2.5 text-[14px] font-semibold ${isError ? 'text-[#34C759]' : 'text-[#FF3B30]'}`,
      isError ? '取消報修（恢復可用，模擬）' : '回報故障（模擬）',
    );
    b.type = 'button';
    b.addEventListener('click', () => {
      if (isError) this.actions.restoreMachine(m.machineId);
      else this.actions.reportFault(m.machineId);
    });
    return b;
  }

  private updateValues(m: MachineState, now: number): void {
    const set = (id: string, v: string) => {
      const node = document.getElementById(id);
      if (node) node.textContent = v;
    };
    const s = m.sensors;
    set('sv-current', s ? s.currentA.toFixed(2) : '–');
    set('sv-voltage', s ? s.voltageV.toFixed(0) : '–');
    set('sv-doorAngle', s ? s.doorAngleDeg.toFixed(0) : '–');
    set('sv-weight', s ? s.weightKg.toFixed(1) : '–');
    set('sheetSub', subText(m, now));
    if (m.fixUntil) set('fixLine', `維修中，預估 ${formatDuration(m.fixUntil - now)} 後恢復（模擬）`);
    const canvas = document.getElementById('chart');
    if (canvas instanceof HTMLCanvasElement) drawCurrentChart(canvas, m.history);
  }
}
