// Định nghĩa route params cho toàn app — dùng cho typed navigation.
import type { NavigatorScreenParams } from '@react-navigation/native';

export type RootStackParamList = {
  Login: undefined;
  Main: NavigatorScreenParams<MainTabParamList> | undefined;
};

// 5 tab (02/12/2026): Trang chủ · Nhiệm vụ · Đóng góp · Thông báo · Hồ sơ.
// Trang chủ đứng đầu vì chứa lối tắt hành động; tab Đóng góp gộp giờ công + quyên góp/cho mượn.
export type MainTabParamList = {
  Home: undefined;
  Tasks: NavigatorScreenParams<TasksStackParamList>;
  Contributions: NavigatorScreenParams<ContributionsStackParamList>;
  Notifications: undefined;
  Profile: NavigatorScreenParams<ProfileStackParamList>;
};

// Stack lồng trong tab Nhiệm vụ: danh sách (2 sub-tab: việc của tôi / đang
// tuyển) → chi tiết việc của mình, hoặc chi tiết việc đang tuyển (để đăng ký).
export type TasksStackParamList = {
  TaskList: undefined;
  TaskDetail: { taskId: string };
  OpenDetail: { taskId: string };
  /** Mô hình 3D của khu vực (TNV xem lớp thi công gắn với nhiệm vụ đã nhận). */
  TaskModel: { taskId: string; areaId: string; areaName?: string; taskTitle?: string };
  /** Mua khẩn cấp khi đang làm việc mà thiếu vật tư (giá trị < 500.000đ). */
  EmergencyPurchase: { taskId: string; taskTitle?: string };
};

// Stack lồng trong tab Đóng góp: giờ công (màn gốc) → đóng góp của tôi / quyên góp / cho mượn /
// quyết toán mùa đã công bố.
export type ContributionsStackParamList = {
  Timesheet: undefined;
  MyContributions: undefined;
  Pledge: undefined;
  LoanOffer: undefined;
  /** Quyết toán chi thu ĐÃ CÔNG BỐ của giáo xứ (TNV đọc được). */
  FinanceStatement: undefined;
};

// Stack lồng trong tab Hồ sơ: xem → chỉnh sửa / cài đặt thông báo.
export type ProfileStackParamList = {
  ProfileView: undefined;
  ProfileEdit: undefined;
  NotificationSettings: undefined;
};

declare global {
  namespace ReactNavigation {
    // Interface rỗng là chủ ý: phải merge vào khai báo sẵn có của React Navigation.
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface RootParamList extends RootStackParamList {}
  }
}
