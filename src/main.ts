import {
  AlarmClock, BellRing, ChevronRight, CircleCheck, CircleHelp, DoorOpen, Flame,
  LoaderCircle, Play, PlugZap, RotateCcw, Shirt, Sparkles, Users, WashingMachine,
  Weight, WifiOff, Wrench, X, Zap, createIcons,
} from 'lucide';

const icons = {
  AlarmClock, BellRing, ChevronRight, CircleCheck, CircleHelp, DoorOpen, Flame,
  LoaderCircle, Play, PlugZap, RotateCcw, Shirt, Sparkles, Users, WashingMachine,
  Weight, WifiOff, Wrench, X, Zap,
};
import './styles/main.css';
import { FLOORS } from './config/dormConfig';
import { DemoProvider } from './data/demoProvider';
import type { AppSnapshot } from './data/types';
import { BUCKET_META, BUCKET_ORDER, statusBucket } from './domain/machineStatus';
import { AppStore } from './store/appStore';
import { backgroundGapTickMs } from './services/clockService';
import { el } from './ui/dom';
import { renderFloorPlan } from './ui/floorPlan';
import { renderMachineList } from './ui/machineList';
import { MachineSheet } from './ui/machineSheet';
import { IslandNotifier } from './ui/notifications';
import { AuthController } from './auth/authController';
import { FirebaseAuthGateway } from './auth/authGateway';
import { FirestoreUserRepository } from './auth/userRepository';
import { readFirebaseConfig } from './auth/firebaseConfig';
import { renderAdmin, renderAuth } from './ui/authView';

const $ = (id: string): HTMLElement => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`missing #${id}`);
  return node;
};

const provider = new DemoProvider();
const store = new AppStore(provider);

let floorId = FLOORS[0]?.id ?? '';
let view: 'plan' | 'list' = 'plan';

const island = new IslandNotifier($('island'), () => {
  const free = store.get().machines.filter((m) => m.status === 'idle' || m.status === 'door_open').length;
  return `${free} 台空閒可用（模擬）`;
});
provider.notifications.onNotify((n) => {
  island.push(n);
  refreshIcons();
});

function refreshIcons(): void {
  createIcons({ icons });
}


// 身分與權限（Phase 2）：與 DEMO 資料來源分離。
// Firebase 未設定時顯示設定提示，DEMO 展示仍可檢視，但不進假登入/假管理員模式。
const { config: firebaseConfig, missing: missingFirebaseConfig } = readFirebaseConfig();
const userRepo = firebaseConfig ? new FirestoreUserRepository(firebaseConfig) : null;
const auth = new AuthController(
  firebaseConfig ? new FirebaseAuthGateway(firebaseConfig) : null,
  userRepo,
  missingFirebaseConfig,
);
let adminOpen = false;
async function refreshAdmin(): Promise<void> {
  if (!adminOpen || !userRepo) return;
  try {
    const [users, audit] = await Promise.all([userRepo.listUsers(), userRepo.listAuditLog()]);
    renderAdmin($('adminCard'), auth.get(), users, audit, (uid, status) => {
      void userRepo.setUserStatus(uid, status).then(refreshAdmin);
    }, () => { adminOpen = false; $('adminCard').replaceChildren(); });
  } catch {
    renderAdmin($('adminCard'), auth.get(), [], [], () => {}, () => { adminOpen = false; $('adminCard').replaceChildren(); });
  }
}
auth.subscribe((state) => {
  renderAuth($('authCard'), state, {
    signInStudent: () => void auth.signInStudent(),
    signInAdmin: (email, password) => void auth.signInAdmin(email, password),
    signOut: () => { adminOpen = false; $('adminCard').replaceChildren(); void auth.signOut(); },
    openAdmin: () => { adminOpen = true; void refreshAdmin(); },
  });
  if (state.phase !== 'admin' && adminOpen) { adminOpen = false; $('adminCard').replaceChildren(); }
});
auth.start();

const sheet = new MachineSheet($('sheetWrap'), $('sheet'), $('sheetBody'), {
  startWash: (id, planId) => void provider.startWash(id, planId),
  joinQueue: (id) => void provider.joinQueue(id),
  cancelQueue: (id) => void provider.cancelQueue(id),
  takeClothes: (id) => void provider.takeClothes(id),
  reportFault: (id) => void provider.reportFault(id),
  restoreMachine: (id) => void provider.restoreMachine(id),
  refreshIcons,
});
$('backdrop').addEventListener('click', () => sheet.close());

interface SegOption<T> {
  value: T;
  label: string;
}

function segmented<T extends string | number>(
  root: HTMLElement,
  options: SegOption<T>[],
  get: () => T,
  set: (v: T) => void,
): void {
  const thumb = el('span', 'thumb');
  root.replaceChildren(thumb);
  const buttons = options.map((o) => {
    const b = el('button', undefined, o.label);
    b.type = 'button';
    b.setAttribute('role', 'tab');
    b.addEventListener('click', () => {
      set(o.value);
      paint();
      render(store.get());
    });
    root.append(b);
    return b;
  });
  const paint = () => {
    const i = options.findIndex((o) => o.value === get());
    const b = buttons[i];
    if (b) {
      thumb.style.left = `${b.offsetLeft}px`;
      thumb.style.width = `${b.offsetWidth}px`;
    }
    buttons.forEach((x, j) => {
      x.style.color = j === i ? '#1C1C1E' : '#3A3A3C';
      x.setAttribute('aria-selected', String(j === i));
    });
  };
  requestAnimationFrame(paint);
  window.addEventListener('resize', paint);
}

segmented($('floorSeg'), FLOORS.map((f) => ({ value: f.id, label: f.label })), () => floorId, (v) => (floorId = v));
segmented($('viewSeg'), [
  { value: 'plan' as const, label: '平面圖' },
  { value: 'list' as const, label: '列表' },
], () => view, (v) => (view = v));
segmented($('speedSeg'), [
  { value: 1, label: '即時 1x' },
  { value: 60, label: '展示 60x' },
  { value: 600, label: '快轉 600x' },
], () => store.get().speed, (v) => provider.setSpeed(v));

$('resetBtn').addEventListener('click', () => {
  sheet.close();
  island.clear();
  provider.reset();
});

let stageSig = '';
let heatSig = '';

function render(snap: AppSnapshot): void {
  $('balance').textContent = `$${snap.balance}`;
  $('today').textContent = new Date(snap.simNow).toLocaleDateString('zh-TW', {
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });
  $('syncLine').textContent =
    `DEMO 模擬模式 · 模擬機台狀態 · 模擬時間 ${new Date(snap.simNow).toLocaleTimeString('zh-TW', { hour12: false })}`;

  const summary = $('summary');
  summary.replaceChildren(
    ...BUCKET_ORDER.map((bucket) => {
      const n = snap.machines.filter((m) => statusBucket(m.status) === bucket).length;
      const cell = el('div');
      const num = el('p', 'num text-[22px] font-extrabold', String(n));
      num.style.color = BUCKET_META[bucket].color;
      cell.append(num, el('p', 'text-[10px] font-bold text-[#8E8E93]', BUCKET_META[bucket].label));
      return cell;
    }),
  );

  const floorMachines = snap.machines.filter((m) => m.floorId === floorId);
  const sig =
    floorId + view +
    floorMachines
      .map((m) => [m.machineId, m.status, m.remainUntil ? Math.ceil((m.remainUntil - snap.simNow) / 1000) : '', m.queueCount, m.mine ? 1 : 0].join(':'))
      .join('|');
  if (sig !== stageSig) {
    stageSig = sig;
    const floorLabel = FLOORS.find((f) => f.id === floorId)?.label ?? floorId;
    const stage =
      view === 'plan'
        ? renderFloorPlan(floorMachines, floorLabel, snap.simNow, (id) => sheet.open(id, store.get()))
        : renderMachineList(floorMachines, snap.simNow, (id) => sheet.open(id, store.get()));
    $('stage').replaceChildren(stage);
    refreshIcons();
  }

  const nowHour = new Date(snap.simNow).getHours();
  const hSig = snap.usage.map((u) => u.sessions).join(',') + nowHour;
  if (hSig !== heatSig) {
    heatSig = hSig;
    $('heat').replaceChildren(
      ...snap.usage.map((u) => {
        const cell = el('div', 'heat num', String(u.hour));
        cell.style.background =
          u.percent > 80 ? 'rgba(255,59,48,.75)'
          : u.percent > 60 ? 'rgba(255,149,0,.7)'
          : u.percent > 40 ? 'rgba(255,204,0,.65)'
          : 'rgba(52,199,89,.55)';
        if (u.hour === nowHour) {
          cell.style.outline = '2px solid #1C1C1E';
          cell.style.outlineOffset = '1px';
        }
        cell.title = `${u.hour}:00 模擬使用率 ${u.percent}%（${u.sessions} 次）`;
        return cell;
      }),
    );
  }

  sheet.render(snap);
  island.showIdle();
  refreshIcons();
}

store.subscribe(render);
render(store.get());
island.showIdle();
refreshIcons();

// 模擬時間推進：真實經過時間 × 速度，顯示以絕對時間計算
let lastTick = performance.now();
let timer: number | null = null;
function startLoop(): void {
  stopLoop();
  lastTick = performance.now();
  timer = window.setInterval(() => {
    const now = performance.now();
    provider.tick(now - lastTick);
    lastTick = now;
  }, 250);
}
function stopLoop(): void {
  if (timer !== null) {
    window.clearInterval(timer);
    timer = null;
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stopLoop();
  } else {
    // 回到前景：以真實間隔校正（上限 1 小時模擬時間，避免長時間離開造成爆量運算）
    const gapMs = performance.now() - lastTick;
    provider.tick(backgroundGapTickMs(gapMs, store.get().speed));
    startLoop();
  }
});
startLoop();
