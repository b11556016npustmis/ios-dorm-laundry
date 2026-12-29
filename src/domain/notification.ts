export interface AppNotification {
  /** 事件唯一鍵，同一事件只通知一次（去重） */
  eventKey: string;
  icon: string;
  message: string;
  color: string;
  at: number;
}
