import { DEMO_START_BALANCE, DEMO_USER_ID, MACHINES, PLANS } from '../config/dormConfig';
import type { MachineConfig, SensorSample, WashPlan } from '../domain/machine';
import { QueueBook } from '../domain/queue';
import type { Session } from '../domain/session';
import { ClockService, type SimSpeed } from '../services/clockService';
import { NotificationService } from '../services/notificationService';
import { SimulationEngine, mulberry32 } from '../services/simulationEngine';
import { StatusEvaluator, type Evaluation } from '../services/statusEvaluator';
import type { DataSource } from './dataSource';
import { seedDefaultScenario, seedUsageEvents } from './demoScenarios';
import type { AppSnapshot, MachineState, SourceCapabilities, UsageHour } from './types';

const SAMPLE_EVERY_MS = 5_000; // 模擬感測取樣間隔（模擬時間）
const HISTORY_CAP = 60;
const QUEUE_START_DELAY_MS = 60_000; // 排隊者（模擬住宿生）收到空機後前往使用的延遲

export interface DemoProviderOptions {
  /** 機台配置（預設正式 DEMO 配置；驗收可用測試 fixture 注入，不污染正式 config） */
  machines?: MachineConfig[];
  plans?: WashPlan[];
  /** 主要使用者（snapshot 的 balance / mine / myQueuePosition 以此為準） */
  userId?: string;
  startBalance?: number;
  /** 是否套用預設情境種子（自訂配置驗收時可關閉，全部空閒起步） */
  seedScenario?: boolean;
}

/**
 * DEMO 資料來源：純軟體模擬。所有狀態皆為模擬資料，
 * 不連接 Firebase、不連接 ESP32、餘額為模擬交易。
 */
export class DemoProvider implements DataSource {
  readonly type = 'DEMO' as const;
  readonly capabilities: SourceCapabilities = {
    startWash: true, queue: true, reportFault: true,
    sensors: true, speedControl: true, reset: true,
  };
  readonly notifications = new NotificationService();

  private clock: ClockService;
  private engine: SimulationEngine;
  private evaluators = new Map<string, StatusEvaluator>();
  private evaluations = new Map<string, Evaluation>();
  private latestSample = new Map<string, SensorSample>();
  private history = new Map<string, SensorSample[]>();
  private queue = new QueueBook();
  private sessions = new Map<string, Session>();
  private balances = new Map<string, number>();
  private readonly machines: MachineConfig[];
  private readonly plans: WashPlan[];
  private readonly userId: string;
  private readonly startBalance: number;
  private readonly seedScenario: boolean;
  /** seed 回放期間抑制通知，避免舊事件在重置/啟動時冒出 */
  private seeding = false;
  private usageEvents: number[] = [];
  private listeners = new Set<(s: AppSnapshot) => void>();
  private sampleAccMs = 0;
  private sessionSeq = 0;
  /** 排隊者自動前往使用的排程（明確模擬事件） */
  private queueStartAt = new Map<string, number>();
  private startInFlight = new Set<string>();

  constructor(baseMs: number = Date.now(), options: DemoProviderOptions = {}) {
    this.machines = options.machines ?? MACHINES;
    this.plans = options.plans ?? PLANS;
    this.userId = options.userId ?? DEMO_USER_ID;
    this.startBalance = options.startBalance ?? DEMO_START_BALANCE;
    this.seedScenario = options.seedScenario ?? true;
    this.clock = new ClockService(baseMs);
    this.engine = new SimulationEngine(this.machines);
    this.seedAll(baseMs);
  }

  /** 模擬餘額（可查任一 DEMO 使用者；未使用者回傳起始餘額） */
  balanceOf(userId: string = this.userId): number {
    return this.balances.get(userId) ?? this.startBalance;
  }

  private seedAll(now: number): void {
    this.engine = new SimulationEngine(this.machines);
    this.queue = new QueueBook();
    this.sessions.clear();
    this.balances.clear();
    this.queueStartAt.clear();
    this.startInFlight.clear();
    this.notifications.clear();
    if (this.seedScenario) seedDefaultScenario(this.engine, this.queue, now);
    this.usageEvents = seedUsageEvents(now, mulberry32(42));
    // 回放過去 45 分鐘的感測取樣，讓判斷器與電流圖一開始就有歷史
    // （狀態由取樣推導，不是直接指定）
    this.evaluators.clear();
    this.history.clear();
    for (const c of this.machines) {
      this.evaluators.set(c.id, new StatusEvaluator());
      this.history.set(c.id, []);
    }
    this.seeding = true;
    for (let t = now - 45 * 60_000; t <= now; t += 30_000) {
      this.engine.advanceTo(t);
      this.sampleAll(t, true);
    }
    this.seeding = false;
    this.sampleAccMs = 0;
  }

  private sampleAll(now: number, recordHistory: boolean): void {
    for (const c of this.machines) {
      const sample = this.engine.sample(c.id, now);
      const evaluator = this.evaluators.get(c.id);
      if (!evaluator) continue;
      const evaluation = evaluator.evaluate(sample, now);
      this.evaluations.set(c.id, evaluation);
      if (sample.valid) this.latestSample.set(c.id, sample);
      if (recordHistory && sample.valid) {
        const h = this.history.get(c.id) ?? [];
        h.push(sample);
        while (h.length > HISTORY_CAP) h.shift();
        this.history.set(c.id, h);
      }
      this.maybeNotifyStatus(c.id, evaluation, now);
    }
  }

  private maybeNotifyStatus(machineId: string, evaluation: Evaluation, now: number): void {
    if (this.seeding) return;
    if (evaluation.status === 'occupied' && evaluation.completedSince !== null) {
      this.notifications.notify({
        eventKey: `occupied:${machineId}:${evaluation.completedSince}`,
        icon: 'alarm-clock',
        message: `${machineId} 已洗完超過 10 分鐘未取（模擬）`,
        color: '#FF3B30',
        at: now,
      });
    }
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const cb of this.listeners) cb(snap);
  }

  subscribe(cb: (s: AppSnapshot) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  async getMachines(): Promise<MachineState[]> {
    return this.getSnapshot().machines;
  }

  async getMachine(machineId: string): Promise<MachineState | null> {
    return this.getSnapshot().machines.find((m) => m.machineId === machineId) ?? null;
  }

  getSnapshot(): AppSnapshot {
    const now = this.clock.now();
    const machines: MachineState[] = this.machines.map((c) => {
      const evaluation = this.evaluations.get(c.id);
      const truth = this.engine.truth(c.id);
      const mySession = [...this.sessions.values()].find(
        (s) => s.machineId === c.id && s.userId === this.userId && (s.state === 'running' || s.state === 'completed'),
      );
      const state: MachineState = {
        machineId: c.id,
        floorId: c.floorId,
        label: c.label,
        status: evaluation?.status ?? 'unknown',
        source: 'DEMO',
        updatedAt: this.latestSample.get(c.id)?.at ?? now,
        confidence: evaluation?.confidence ?? null,
        queueCount: this.queue.count(c.id),
        myQueuePosition: this.queue.positionOf(c.id, this.userId),
        mine: mySession !== undefined,
        sensors: this.latestSample.get(c.id) ?? null,
        history: [...(this.history.get(c.id) ?? [])],
      };
      if (mySession) {
        state.sessionId = mySession.sessionId;
        if (mySession.state === 'running') state.remainUntil = mySession.remainUntil;
      } else if (truth.kind === 'washing' && truth.sessionEndsAt !== null) {
        state.remainUntil = truth.sessionEndsAt;
      }
      if (evaluation?.completedSince != null) state.completedSince = evaluation.completedSince;
      if (truth.kind === 'fault' && truth.faultUntil !== null) state.fixUntil = truth.faultUntil;
      return state;
    });
    return {
      source: 'DEMO',
      capabilities: this.capabilities,
      machines,
      balance: this.balanceOf(),
      simNow: now,
      speed: this.clock.getSpeed(),
      usage: this.usage(),
    };
  }

  private usage(): UsageHour[] {
    const counts = new Array<number>(24).fill(0);
    for (const at of this.usageEvents) {
      const h = new Date(at).getHours();
      counts[h] = (counts[h] ?? 0) + 1;
    }
    const max = Math.max(1, ...counts);
    return counts.map((sessions, hour) => ({ hour, sessions, percent: Math.round((sessions / max) * 100) }));
  }

  /** 推進模擬：子步進確保 600x 時取樣與事件順序正確 */
  tick(realDeltaMs: number): void {
    const simDelta = this.clock.advance(realDeltaMs);
    if (simDelta <= 0) return;
    let remaining = simDelta;
    let cursor = this.clock.now() - simDelta;
    while (remaining > 0) {
      const step = Math.min(remaining, SAMPLE_EVERY_MS);
      cursor += step;
      remaining -= step;
      this.advanceSimTo(cursor, step);
    }
    this.emit();
  }

  private advanceSimTo(now: number, stepMs: number): void {
    for (const ev of this.engine.advanceTo(now)) {
      if (ev.type === 'session-finished') {
        const session = [...this.sessions.values()].find(
          (s) => s.machineId === ev.machineId && s.state === 'running',
        );
        if (session) session.state = 'completed';
        this.notifications.notify({
          eventKey: `finished:${ev.machineId}:${ev.at}`,
          icon: 'bell-ring',
          message: ev.ownerId === this.userId
            ? `${ev.machineId} 洗好了，請盡快取衣（模擬）`
            : `${ev.machineId} 已洗完，等待取衣（模擬）`,
          color: '#FF9500',
          at: now,
        });
      } else if (ev.type === 'picked-up') {
        this.onMachineFreed(ev.machineId, now);
      } else if (ev.type === 'repaired') {
        this.notifications.notify({
          eventKey: `repaired:${ev.machineId}:${ev.at}`,
          icon: 'wrench',
          message: `${ev.machineId} 維修完成，恢復可用（模擬）`,
          color: '#34C759',
          at: now,
        });
        this.onMachineFreed(ev.machineId, now);
      }
    }
    // 排隊者（模擬住宿生）依序前往使用已釋出的機台
    for (const [machineId, at] of [...this.queueStartAt.entries()]) {
      if (now >= at) {
        this.queueStartAt.delete(machineId);
        this.startQueuedResident(machineId, now);
      }
    }
    this.sampleAccMs += stepMs;
    if (this.sampleAccMs >= SAMPLE_EVERY_MS) {
      this.sampleAccMs = 0;
      this.sampleAll(now, true);
    }
  }

  private onMachineFreed(machineId: string, now: number): void {
    const head = this.queue.head(machineId);
    if (!head) return;
    if (head.userId === this.userId) {
      head.state = 'notified';
      this.notifications.notify({
        eventKey: `idle-for-me:${machineId}:${head.queueId}`,
        icon: 'circle-check',
        message: `${machineId} 現在有空機了，輪到你了（模擬）`,
        color: '#34C759',
        at: now,
      });
    } else {
      // 模擬住宿生收到通知後 1 分鐘前往使用（明確事件，非衣物自動消失）
      this.queueStartAt.set(machineId, now + QUEUE_START_DELAY_MS);
    }
  }

  private startQueuedResident(machineId: string, now: number): void {
    const head = this.queue.head(machineId);
    const truth = this.engine.truth(machineId);
    if (!head || truth.kind !== 'empty') return;
    this.queue.complete(machineId, head.userId);
    const plan = this.plans.find((p) => p.id === 'std') ?? this.plans[0];
    if (!plan) return;
    this.engine.startWashing(machineId, now, plan.minutes, head.userId, 4);
    this.usageEvents.push(now);
    this.notifications.notify({
      eventKey: `queue-started:${machineId}:${head.queueId}`,
      icon: 'play',
      message: `${machineId} 排隊者已開始洗衣（模擬）`,
      color: '#007AFF',
      at: now,
    });
    this.sampleAll(now, true);
  }

  async startWash(machineId: string, planId: string, userId: string = this.userId): Promise<{ ok: boolean; message: string }> {
    const now = this.clock.now();
    // 防重複點擊扣款：同一機台進行中或已有我的 session 時直接回傳既有結果
    if (this.startInFlight.has(machineId)) return { ok: false, message: '處理中，請勿重複點擊' };
    const existing = [...this.sessions.values()].find(
      (s) => s.machineId === machineId && s.userId === userId && s.state === 'running',
    );
    if (existing) return { ok: true, message: `${machineId} 已在洗滌中（模擬）` };
    const plan = this.plans.find((p) => p.id === planId);
    if (!plan) return { ok: false, message: '方案不存在' };
    const evaluation = this.evaluations.get(machineId);
    const truth = this.engine.truth(machineId);
    const queueHead = this.queue.head(machineId);
    const myTurn = queueHead === null || queueHead.userId === userId;
    if (truth.kind !== 'empty' || (evaluation?.status !== 'idle' && evaluation?.status !== 'door_open')) {
      return { ok: false, message: `${machineId} 目前不可使用` };
    }
    if (!myTurn) return { ok: false, message: `${machineId} 有人排隊中，請先加入排隊` };
    if (this.balanceOf(userId) < plan.price) return { ok: false, message: '模擬餘額不足' };

    this.startInFlight.add(machineId);
    try {
      this.balances.set(userId, this.balanceOf(userId) - plan.price); // DEMO 模擬交易，非真實付款
      const session: Session = {
        sessionId: `s-${++this.sessionSeq}`,
        machineId,
        userId,
        planId: plan.id,
        price: plan.price,
        startedAt: now,
        remainUntil: now + plan.minutes * 60_000,
        endedAt: null,
        pickedUpAt: null,
        state: 'running',
      };
      this.sessions.set(session.sessionId, session);
      this.queue.complete(machineId, userId);
      this.engine.startWashing(machineId, now, plan.minutes, userId, null);
      this.usageEvents.push(now);
      this.sampleAll(now, true);
      this.notifications.notify({
        eventKey: `started:${session.sessionId}`,
        icon: 'play',
        message: `${machineId} 已開始${plan.name}，約 ${plan.minutes} 分鐘（模擬扣款 $${plan.price}）`,
        color: '#007AFF',
        at: now,
      });
      this.emit();
      return { ok: true, message: '已開始洗衣（模擬）' };
    } finally {
      this.startInFlight.delete(machineId);
    }
  }

  async joinQueue(machineId: string, userId: string = this.userId): Promise<{ ok: boolean; message: string }> {
    const now = this.clock.now();
    const entry = this.queue.join(machineId, userId, now);
    if (!entry) return { ok: false, message: '你已在排隊中，不需重複加入' };
    const position = this.queue.positionOf(machineId, userId);
    this.notifications.notify({
      eventKey: `queued:${entry.queueId}`,
      icon: 'users',
      message: `已加入 ${machineId} 排隊（第 ${position} 位），有空機將通知你（模擬）`,
      color: '#FF9500',
      at: now,
    });
    this.emit();
    return { ok: true, message: '已加入排隊（模擬）' };
  }

  async cancelQueue(machineId: string, userId: string = this.userId): Promise<{ ok: boolean; message: string }> {
    const ok = this.queue.cancel(machineId, userId);
    if (!ok) return { ok: false, message: '你不在此機台的排隊中' };
    this.notifications.notify({
      eventKey: `queue-cancelled:${machineId}:${this.clock.now()}`,
      icon: 'x',
      message: `已取消 ${machineId} 排隊（模擬）`,
      color: '#8E8E93',
      at: this.clock.now(),
    });
    // 若取消後隊首是模擬住宿生且機台空閒，依序處理
    if (this.engine.truth(machineId).kind === 'empty') this.onMachineFreed(machineId, this.clock.now());
    this.emit();
    return { ok: true, message: '已取消排隊（模擬）' };
  }

  async takeClothes(machineId: string, userId: string = this.userId): Promise<{ ok: boolean; message: string }> {
    const session = [...this.sessions.values()].find(
      (s) => s.machineId === machineId && s.userId === userId && s.state === 'completed',
    );
    if (!session) return { ok: false, message: '沒有可取衣的模擬 session' };
    if (!this.engine.pickUp(machineId)) return { ok: false, message: '機台狀態不允許取衣' };
    session.state = 'picked';
    session.pickedUpAt = this.clock.now();
    this.sampleAll(this.clock.now(), true);
    this.notifications.notify({
      eventKey: `picked:${session.sessionId}`,
      icon: 'circle-check',
      message: `${machineId} 取衣完成，謝謝使用（模擬）`,
      color: '#34C759',
      at: this.clock.now(),
    });
    this.onMachineFreed(machineId, this.clock.now());
    this.emit();
    return { ok: true, message: '取衣完成（模擬）' };
  }

  async reportFault(machineId: string): Promise<{ ok: boolean; message: string }> {
    const now = this.clock.now();
    const truth = this.engine.truth(machineId);
    if (truth.kind === 'fault') return { ok: false, message: `${machineId} 已在維修中` };
    // 我的 session 被故障中斷 → 模擬退款
    const session = [...this.sessions.values()].find(
      (s) => s.machineId === machineId && (s.state === 'running' || s.state === 'completed'),
    );
    let refundNote = '';
    if (session) {
      session.state = 'cancelled'; // 狀態先轉移，重複觸發故障/退款不會再退第二次
      this.balances.set(session.userId, this.balanceOf(session.userId) + session.price);
      refundNote = `，已模擬退款 $${session.price}`;
    }
    this.engine.reportFault(machineId, now);
    this.sampleAll(now, true);
    this.notifications.notify({
      eventKey: `fault:${machineId}:${now}`,
      icon: 'wrench',
      message: `${machineId} 已回報故障，維修中（模擬）${refundNote}`,
      color: '#8E8E93',
      at: now,
    });
    this.emit();
    return { ok: true, message: '已回報故障（模擬）' };
  }

  async restoreMachine(machineId: string): Promise<{ ok: boolean; message: string }> {
    if (this.engine.truth(machineId).kind !== 'fault') return { ok: false, message: '機台不在故障狀態' };
    this.engine.restore(machineId);
    this.sampleAll(this.clock.now(), true);
    this.notifications.notify({
      eventKey: `restored:${machineId}:${this.clock.now()}`,
      icon: 'wrench',
      message: `${machineId} 已恢復可用（模擬）`,
      color: '#34C759',
      at: this.clock.now(),
    });
    this.onMachineFreed(machineId, this.clock.now());
    this.emit();
    return { ok: true, message: '已恢復可用（模擬）' };
  }

  setSpeed(speed: number): void {
    if (speed === 1 || speed === 60 || speed === 600) {
      this.clock.setSpeed(speed as SimSpeed);
      this.emit();
    }
  }

  reset(): void {
    const base = Date.now();
    this.clock.reset(base);
    this.seedAll(base);
    this.notifications.notify({
      eventKey: `reset:${base}`,
      icon: 'rotate-ccw',
      message: '示範資料已重置（DEMO 模擬模式）',
      color: '#007AFF',
      at: base,
    });
    this.emit();
  }
}
