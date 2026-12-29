export interface FirebaseWebConfig {
  apiKey: string; authDomain: string; projectId: string;
  storageBucket?: string; messagingSenderId?: string; appId: string;
}
const REQUIRED = [
  ['VITE_FIREBASE_API_KEY', 'apiKey'],
  ['VITE_FIREBASE_AUTH_DOMAIN', 'authDomain'],
  ['VITE_FIREBASE_PROJECT_ID', 'projectId'],
  ['VITE_FIREBASE_APP_ID', 'appId'],
] as const;

/**
 * 讀取學校/宿舍管理單位提供的 Firebase Web 設定（.env）。
 * 缺失時回傳 missing 清單，UI 顯示設定提示；絕不捏造專案 ID/API Key，
 * 也絕不默默退回假登入。Web apiKey 本身不是秘密，但仍不寫死在程式碼。
 */
export function readFirebaseConfig(
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): { config: FirebaseWebConfig | null; missing: string[] } {
  const missing: string[] = [];
  const values: Record<string, string> = {};
  for (const [envKey, field] of REQUIRED) {
    const v = env[envKey]?.trim();
    if (!v) missing.push(envKey);
    else values[field] = v;
  }
  if (missing.length > 0) return { config: null, missing };
  return {
    config: {
      apiKey: values['apiKey']!, authDomain: values['authDomain']!,
      projectId: values['projectId']!, appId: values['appId']!,
      ...(env['VITE_FIREBASE_STORAGE_BUCKET'] ? { storageBucket: env['VITE_FIREBASE_STORAGE_BUCKET'] } : {}),
      ...(env['VITE_FIREBASE_MESSAGING_SENDER_ID'] ? { messagingSenderId: env['VITE_FIREBASE_MESSAGING_SENDER_ID'] } : {}),
    },
    missing: [],
  };
}
