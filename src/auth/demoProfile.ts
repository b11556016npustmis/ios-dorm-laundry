import type { DemoProfile } from './types';

/** 以 UID 為種子的確定性隨機：同一 UID 首次生成結果固定，重新整理不重新隨機。 */
export function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NICK_A = ['晨光', '星野', '海風', '松果', '雲朵', '月台', '青檸', '麥田', '島嶼', '微風', '山茶', '河畔'];
const NICK_B = ['住宿生', '洗衣達人', '夜貓子', '早起鳥', '收納家', '烘衣高手', '摺衣師', '泡泡俠'];
const PLANS = [
  { name: '快速洗', price: 20 }, { name: '標準洗', price: 30 }, { name: '精緻洗', price: 40 },
];

/** 只在使用者文件首次建立時呼叫；結果存入 Firestore 後不再重新生成。 */
export function generateDemoProfile(uid: string, now: number): DemoProfile {
  const rnd = mulberry32(hashSeed(uid));
  const nickname = `${NICK_A[Math.floor(rnd() * NICK_A.length)]}${NICK_B[Math.floor(rnd() * NICK_B.length)]}${Math.floor(rnd() * 90 + 10)}`;
  const demoBalance = 80 + Math.floor(rnd() * 13) * 10; // 80–200 模擬餘額
  const historyCount = Math.floor(rnd() * 4); // 0–3 筆
  const history = Array.from({ length: historyCount }, (_, i) => {
    const plan = PLANS[Math.floor(rnd() * PLANS.length)]!;
    return {
      id: `demo-history-${i + 1}`,
      machineId: `W-0${1 + Math.floor(rnd() * 8)}`,
      planName: plan.name,
      price: plan.price,
      at: now - Math.floor(rnd() * 6 + 1) * 86_400_000,
      source: 'DEMO' as const,
    };
  }).sort((a, b) => b.at - a.at);
  return {
    nickname,
    demoBalance,
    history,
    notifications: [
      { id: 'demo-welcome', message: '歡迎使用宿舍洗衣 DEMO 模擬模式，餘額與紀錄皆為示範資料。', at: now, read: false, source: 'DEMO' },
    ],
    queue: [],
    generatedAt: now,
    source: 'DEMO',
  };
}
