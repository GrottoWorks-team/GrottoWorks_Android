// Auth context: giữ phiên đăng nhập TNV, persist vào AsyncStorage.
// Đồng bộ pattern với webapp (session lưu user), nhưng đơn giản hoá cho mobile.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { User } from '../types';
import { login as apiLogin, resetCurrentSeasonCache } from '../api';
import { clearTokens, setUnauthorizedHandler } from '../api/client';
import { clearOutbox } from '../lib/outbox';

const SESSION_KEY = 'grotto-mobile-session-v1';

interface AuthValue {
  user: User | null;
  /** true trong lúc khôi phục phiên từ AsyncStorage lần đầu. */
  restoring: boolean;
  signingIn: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  setUser: (user: User) => void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [signingIn, setSigningIn] = useState(false);

  // Khôi phục phiên khi app khởi động. App chỉ dành cho TNV → bỏ phiên khác vai.
  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(SESSION_KEY);
        if (raw) {
          const saved = JSON.parse(raw) as User;
          if (saved?.role === 'VOLUNTEER') setUserState(saved);
          else await AsyncStorage.removeItem(SESSION_KEY);
        }
      } catch {
        // phiên hỏng → bắt đầu lại
      } finally {
        setRestoring(false);
      }
    })();
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    setSigningIn(true);
    try {
      // Tài khoản mới có thể thuộc giáo xứ khác → bỏ cache mùa của phiên trước.
      resetCurrentSeasonCache();
      const u = await apiLogin(email, password);
      // Nghiệp vụ §4.6: app mobile chỉ dành cho tình nguyện viên.
      if (u.role !== 'VOLUNTEER') {
        await clearTokens();
        throw new Error('NOT_VOLUNTEER');
      }
      setUserState(u);
      await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(u));
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    setUserState(null);
    resetCurrentSeasonCache();
    // Xoá cả token BE → lần đăng nhập sau bắt đầu lại từ đầu.
    await clearTokens();
    await AsyncStorage.removeItem(SESSION_KEY);
    // Hàng đợi gửi lại thuộc về người dùng vừa đăng xuất → không gửi bằng phiên mới.
    await clearOutbox();
  }, []);

  const setUser = useCallback((u: User) => {
    setUserState(u);
    void AsyncStorage.setItem(SESSION_KEY, JSON.stringify(u));
  }, []);

  // M-04: client.ts gọi handler này khi 401 và refresh cũng hỏng → xoá phiên,
  // RootNavigator tự chuyển về màn đăng nhập (không đứng ở màn trống).
  useEffect(() => {
    setUnauthorizedHandler(() => {
      void signOut();
    });
    return () => setUnauthorizedHandler(null);
  }, [signOut]);

  const value = useMemo(
    () => ({ user, restoring, signingIn, signIn, signOut, setUser }),
    [user, restoring, signingIn, signIn, signOut, setUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth phải dùng trong <AuthProvider>');
  return ctx;
}
