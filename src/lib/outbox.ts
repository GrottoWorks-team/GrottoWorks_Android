// Hàng đợi gửi lại (outbox) cho các thao tác hiện trường cần mạng.
//
// TNV làm việc ở công trình, sóng yếu: bấm "Bắt đầu làm việc" hay "Gửi duyệt" mà
// mất mạng thì trước đây chỉ hiện lỗi và người dùng phải tự làm lại. Nay thao tác
// được lưu vào AsyncStorage và tự gửi lại khi app quay lại foreground / mỗi 30s.
//
// Nguyên tắc:
// • Chỉ xếp hàng khi lỗi là MẤT KẾT NỐI (`ApiError.status === 0`). Lỗi nghiệp vụ
//   (409, 422...) thì trả về cho UI ngay, không giấu lỗi trong hàng đợi.
// • Khi gửi lại: lỗi mất mạng → giữ mục và dừng (thử sau); lỗi nghiệp vụ → bỏ mục
//   (dữ liệu đã cũ/không còn hợp lệ) và log, tránh hàng đợi kẹt vĩnh viễn.
// • Đăng xuất → xoá hàng đợi (mục thuộc về người dùng vừa đăng xuất).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { ApiError } from '../api/client';

export type OutboxKind = 'CHECK_IN' | 'SUBMIT_REVIEW';

export interface OutboxItem {
  /** Id cục bộ (không phải id BE) — dùng để xoá/khớp UI. */
  id: string;
  kind: OutboxKind;
  taskId: string;
  note: string;
  /** Ảnh minh chứng (URI cục bộ của máy) — chỉ dùng cho `SUBMIT_REVIEW`. */
  photoUris?: string[];
  /** Khoá chống trùng khi gửi lại đơn vào ca. */
  idempotencyKey?: string;
  createdAt: string;
}

const STORAGE_KEY = 'grotto:outbox-v1';
const RETRY_MS = 30_000;

let cache: OutboxItem[] | null = null;
let flushing: Promise<{ sent: number; remaining: number }> | null = null;
const listeners = new Set<(items: OutboxItem[]) => void>();

type Sender = (item: OutboxItem) => Promise<void>;
let sender: Sender | null = null;

/** Tầng API đăng ký hàm gửi thật (tránh import vòng giữa `lib` và `api`). */
export function setOutboxSender(next: Sender | null): void {
  sender = next;
}

function emit(): void {
  if (!cache) return;
  for (const listener of listeners) listener(cache);
}

function persist(items: OutboxItem[]): Promise<void> {
  cache = items;
  emit();
  return AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(items)).catch(() => {
    // Không ghi được (bộ nhớ đầy?) → vẫn giữ trong bộ nhớ cho phiên hiện tại.
  });
}

async function load(): Promise<OutboxItem[]> {
  if (cache) return cache;
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    cache = raw ? (JSON.parse(raw) as OutboxItem[]) : [];
  } catch {
    cache = [];
  }
  return cache;
}

export async function listOutbox(): Promise<OutboxItem[]> {
  return [...(await load())];
}

/** Theo dõi thay đổi hàng đợi — trả về hàm huỷ đăng ký. */
export function subscribeOutbox(listener: (items: OutboxItem[]) => void): () => void {
  listeners.add(listener);
  void load().then((items) => listener([...items]));
  return () => {
    listeners.delete(listener);
  };
}

export async function enqueueOutbox(input: {
  kind: OutboxKind;
  taskId: string;
  note: string;
  photoUris?: string[];
  idempotencyKey?: string;
}): Promise<OutboxItem> {
  const item: OutboxItem = {
    id: `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    kind: input.kind,
    taskId: input.taskId,
    note: input.note,
    ...(input.photoUris ? { photoUris: input.photoUris } : {}),
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
    createdAt: new Date().toISOString(),
  };
  const items = await load();
  await persist([item, ...items]);
  return item;
}

export async function clearOutbox(): Promise<void> {
  await persist([]);
}

/**
 * Gửi lại toàn bộ hàng đợi (theo thứ tự cũ → mới).
 * `sent` = số mục gửi được, `remaining` = số mục còn lại (mất mạng / đang gửi dở).
 */
export async function flushOutbox(): Promise<{ sent: number; remaining: number }> {
  if (flushing) return flushing;
  flushing = (async () => {
    const active = sender;
    let items = await load();
    if (!active || items.length === 0) return { sent: 0, remaining: items.length };

    let sent = 0;
    // Gửi từ mục cũ nhất để thứ tự thao tác không đảo (vào ca trước, gửi duyệt sau).
    for (const item of [...items].reverse()) {
      try {
        await active(item);
        sent += 1;
        items = items.filter((row) => row.id !== item.id);
        await persist(items);
      } catch (error) {
        if (error instanceof ApiError && (error.offline || error.status === 401)) {
          // Mất mạng hoặc phiên đăng nhập hết hạn → giữ nguyên phần còn lại, thử lại sau
          // (đăng nhập lại xong sẽ gửi được; bỏ đi thì mất công của TNV).
          break;
        }
        // Lỗi nghiệp vụ (hết hạn, đã huỷ, sai trạng thái...) → bỏ để không kẹt hàng đợi.
        items = items.filter((row) => row.id !== item.id);
        await persist(items);
        console.warn('[outbox] bỏ mục không gửi được:', item.kind, error);
      }
    }
    return { sent, remaining: items.length };
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

let stopSync: (() => void) | null = null;

/**
 * Bật tự động gửi lại: ngay khi app quay lại foreground + mỗi 30s khi đang mở.
 * Gọi 1 lần lúc app mount; trả về hàm tắt (dùng cho test).
 */
export function startOutboxSync(): () => void {
  if (stopSync) return stopSync;
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') void flushOutbox();
  });
  const timer = setInterval(() => {
    if (AppState.currentState === 'active') void flushOutbox();
  }, RETRY_MS);
  void flushOutbox();
  stopSync = () => {
    subscription.remove();
    clearInterval(timer);
    stopSync = null;
  };
  return stopSync;
}
