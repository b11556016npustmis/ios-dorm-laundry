import type { MachineState } from '../data/types';
import { el } from './dom';

/** 排隊資訊列：人數與我的順位 */
export function queueInfo(m: MachineState): HTMLElement {
  const text = m.myQueuePosition !== null
    ? `排隊 ${m.queueCount} 人 · 你是第 ${m.myQueuePosition} 位`
    : `排隊 ${m.queueCount} 人`;
  return el('p', 'text-[12px] text-[#8E8E93]', text);
}
