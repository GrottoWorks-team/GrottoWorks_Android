// Đăng ký token push của điện thoại với BE (P2-6, 02/12/2026).
//
// Luồng: app mở & đã đăng nhập → xin quyền + lấy Expo push token → POST
// `/api/v1/notifications/devices` để server đẩy thông báo ngay (không phải chờ
// vòng poll 60s). Đăng xuất / tắt "push" trong tuỳ chọn → DELETE token.
//
// Token được lưu ở AsyncStorage để lần sau (hoặc khi đăng xuất) biết chính xác
// token nào cần huỷ, kể cả khi lấy token mới thất bại (mạng yếu).
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { registerDeviceToken, revokeDeviceToken } from '../api';
import { ensureNotificationPermission } from '../lib/notificationTray';

const TOKEN_KEY = 'grotto:push-token';

const platformName = (): 'IOS' | 'ANDROID' | 'WEB' =>
  Platform.OS === 'ios' ? 'IOS' : Platform.OS === 'android' ? 'ANDROID' : 'WEB';

/** Project id của EAS — Expo bắt buộc khi lấy push token từ SDK 49 trở lên. */
function projectId(): string | undefined {
  const extra = (Constants.expoConfig?.extra ?? {}) as {
    eas?: { projectId?: string };
  };
  return extra.eas?.projectId ?? Constants.easConfig?.projectId ?? undefined;
}

/**
 * Lấy token và gửi BE. Trả về token đang dùng (hoặc null khi không lấy được:
 * Expo Go/máy ảo không có push, người dùng từ chối quyền, mạng lỗi).
 * Không bao giờ ném lỗi — thông báo trong app vẫn hoạt động khi push tắt.
 */
export async function registerPushToken(): Promise<string | null> {
  try {
    const granted = await ensureNotificationPermission();
    if (!granted) return null;

    const id = projectId();
    const result = await Notifications.getExpoPushTokenAsync(id ? { projectId: id } : undefined);
    const token = result.data;
    if (!token) return null;

    await AsyncStorage.setItem(TOKEN_KEY, token);
    await registerDeviceToken(token, platformName());
    return token;
  } catch (error) {
    // Expo Go trên Android/iOS không cấp push token — chỉ log, không chặn app.
    console.warn('[push] không đăng ký được token:', error);
    return null;
  }
}

/** Huỷ token đã lưu (đăng xuất hoặc người dùng tắt push). */
export async function unregisterPushToken(): Promise<void> {
  try {
    const token = await AsyncStorage.getItem(TOKEN_KEY);
    if (!token) return;
    await revokeDeviceToken(token);
    await AsyncStorage.removeItem(TOKEN_KEY);
  } catch (error) {
    console.warn('[push] không huỷ được token:', error);
  }
}

/**
 * Chạm vào thông báo trên khay khi app đang mở/đang chạy nền: trả về
 * `referenceType/referenceId` (để mở đúng nhiệm vụ) và `notificationId` (để đánh
 * dấu đã đọc, khỏi phải mở tab Thông báo).
 */
export interface PushTarget {
  type?: string;
  id?: string;
  notificationId?: string;
}

const asTarget = (
  data: { referenceType?: string | null; referenceId?: string | null; notificationId?: string | null } | undefined,
): PushTarget => ({
  ...(data?.referenceType ? { type: data.referenceType } : {}),
  ...(data?.referenceId ? { id: data.referenceId } : {}),
  ...(data?.notificationId ? { notificationId: data.notificationId } : {}),
});

export function onPushTapped(handler: (target: PushTarget) => void): () => void {
  const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
    handler(asTarget(response.notification.request.content.data as Parameters<typeof asTarget>[0]));
  });
  return () => subscription.remove();
}

/**
 * App bị kill rồi mở lên bằng cách chạm thông báo: đọc "response cuối" một lần rồi
 * xoá đi để lần mở app sau không điều hướng lặp lại.
 */
export async function consumeInitialPushTarget(): Promise<PushTarget | null> {
  try {
    const response = await Notifications.getLastNotificationResponseAsync();
    if (!response) return null;
    await Notifications.clearLastNotificationResponseAsync();
    return asTarget(response.notification.request.content.data as Parameters<typeof asTarget>[0]);
  } catch (error) {
    console.warn('[push] không đọc được thông báo mở app:', error);
    return null;
  }
}
