// GrottoWorks Mobile — app tình nguyện viên (Expo + React Navigation + TS).
import './src/lib/i18n'; // khởi tạo i18next trước khi render
import { useEffect } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import { AppState, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider } from './src/auth/AuthContext';
import { SeasonProvider } from './src/features/season/SeasonContext';
import { ToastProvider } from './src/components/Toast';
import { RootNavigator } from './src/navigation/RootNavigator';
import { flushPendingNavigation, navigationRef } from './src/navigation/navigationRef';
import { startOutboxSync } from './src/lib/outbox';
import { NotificationBridge } from './src/notifications/NotificationBridge';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000 } },
});

// React Native không có sự kiện `focus` của trình duyệt: nối AppState để React
// Query refetch khi app quay lại foreground (vd. leader vừa duyệt trên web).
if (Platform.OS !== 'web') {
  focusManager.setEventListener((handleFocus) => {
    const subscription = AppState.addEventListener('change', (state) => {
      handleFocus(state === 'active');
    });
    return () => subscription.remove();
  });
}
export default function App() {
  // Tự gửi lại các thao tác bị kẹt vì mất mạng (đơn vào ca, bài nộp duyệt).
  useEffect(() => startOutboxSync(), []);

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <SeasonProvider>
            <ToastProvider>
              {/* `ref` để chạm thông báo trên khay mở đúng nhiệm vụ (xem navigationRef.ts). */}
              <NavigationContainer
                ref={navigationRef}
                onReady={flushPendingNavigation}
                onStateChange={flushPendingNavigation}
              >
                <RootNavigator />
              </NavigationContainer>
              {/* Thông báo in-app → khay thông báo của điện thoại (khi đã đăng nhập). */}
              <NotificationBridge />
              <StatusBar style="dark" />
            </ToastProvider>
          </SeasonProvider>
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

