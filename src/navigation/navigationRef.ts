// Điều hướng từ ngoài cây màn hình (chạm thông báo trên khay / mở app từ push).
//
// `NavigationContainer` cần `ref` để code không nằm trong màn hình vẫn điều hướng
// được. Có 2 trường hợp ref chưa sẵn sàng: app vừa khởi động (chưa mount xong) và
// người dùng chưa đăng nhập (root stack chỉ có `Login`, chưa có `Main`). Cả hai
// đều được xếp vào `pending` rồi điều hướng khi `Main` xuất hiện.
import { createNavigationContainerRef } from '@react-navigation/native';
import type { RootStackParamList } from './types';

export const navigationRef = createNavigationContainerRef<RootStackParamList>();

/** Đích đến lấy từ `data` của thông báo (BE gửi kèm `referenceType/referenceId`). */
export interface NotificationTarget {
  type?: string;
  id?: string;
  /** Id thông báo trong hộp thư in-app (BE gửi kèm để đánh dấu đã đọc). */
  notificationId?: string;
}

let pending: NotificationTarget | null = null;

/** Root stack đã có `Main` chưa (tức là đã đăng nhập và mount xong). */
function canNavigate(): boolean {
  if (!navigationRef.isReady()) return false;
  const state = navigationRef.getRootState();
  return Boolean(state?.routeNames?.includes('Main'));
}

function go(target: NotificationTarget): void {
  // Thông báo gắn với một nhiệm vụ → mở chi tiết nhiệm vụ; các loại khác (khu vực,
  // vật tư, quỹ...) chưa có màn hình tương ứng trên app → mở tab Thông báo để
  // người dùng đọc nội dung, không để cú chạm rơi vào khoảng trống.
  // BE phát hành referenceType dạng HOA (`TASK`, `WORK_AREA`, `SEASON`...).
  if ((target.type ?? '').toUpperCase() === 'TASK' && target.id) {
    navigationRef.navigate('Main', {
      screen: 'Tasks',
      params: { screen: 'TaskDetail', params: { taskId: target.id } },
    });
    return;
  }
  navigationRef.navigate('Main', { screen: 'Notifications' });
}

/** Điều hướng tới đích của thông báo; chưa sẵn sàng thì chờ (xem `flushPendingNavigation`). */
export function openNotificationTarget(target: NotificationTarget): void {
  if (!canNavigate()) {
    pending = target;
    return;
  }
  pending = null;
  go(target);
}

/** Gọi khi container ready / state đổi (đăng nhập xong) để nhả đích đang chờ. */
export function flushPendingNavigation(): void {
  const target = pending;
  if (!target) return;
  if (!canNavigate()) return;
  pending = null;
  go(target);
}
