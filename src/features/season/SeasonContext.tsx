// Mùa đang xem của app (06/12/2026): TNV được CHỌN mùa (lưu AsyncStorage) thay vì
// chỉ xem mùa gần nhất. Mọi màn dữ liệu (việc, giờ công, đóng góp, điểm, khu vực,
// đợt kêu gọi) đều lọc theo `seasonId` này.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../auth/AuthContext';
import { listSeasons, type SeasonOption } from '../../api';

const SEASON_KEY = 'grotto-mobile-season-v1';

interface SeasonValue {
  seasons: SeasonOption[];
  /** Mùa đang xem; rỗng trong lúc tải danh sách mùa. */
  seasonId: string;
  season?: SeasonOption;
  loading: boolean;
  selectSeason: (seasonId: string) => void;
}

const SeasonContext = createContext<SeasonValue | null>(null);

/** Mùa mặc định: ACTIVE đang diễn ra → ACTIVE mới nhất → COMPLETED gần nhất. */
function defaultSeasonId(seasons: SeasonOption[]): string {
  const now = Date.now();
  const active = seasons.filter((season) => season.status === 'ACTIVE');
  const running = active.find(
    (season) =>
      new Date(season.startDate).getTime() <= now && now <= new Date(season.endDate).getTime(),
  );
  return (
    running?.id ??
    active[0]?.id ??
    seasons.find((season) => season.status === 'COMPLETED')?.id ??
    seasons[0]?.id ??
    ''
  );
}

export function SeasonProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [storedId, setStoredId] = useState('');
  const [hydrated, setHydrated] = useState(false);

  // Khôi phục mùa đã chọn trên máy.
  useEffect(() => {
    AsyncStorage.getItem(SEASON_KEY)
      .then((value) => {
        if (value) setStoredId(value);
      })
      .catch(() => undefined)
      .finally(() => setHydrated(true));
  }, []);

  // Danh sách mùa của giáo xứ — cache 5 phút, chỉ gọi khi đã đăng nhập.
  const { data: seasons = [], isPending } = useQuery({
    queryKey: ['seasons', user?.id ?? ''],
    queryFn: listSeasons,
    enabled: Boolean(user),
    staleTime: 5 * 60_000,
  });

  const seasonId = useMemo(() => {
    if (seasons.length === 0) return '';
    if (storedId && seasons.some((season) => season.id === storedId)) return storedId;
    return defaultSeasonId(seasons);
  }, [seasons, storedId]);

  // Mùa đã lưu không còn trong danh sách (đổi giáo xứ / mùa bị xoá) → ghi lại mùa đang dùng.
  useEffect(() => {
    if (!hydrated || !seasonId || seasonId === storedId) return;
    void AsyncStorage.setItem(SEASON_KEY, seasonId);
  }, [hydrated, seasonId, storedId]);

  const selectSeason = useCallback((id: string) => {
    setStoredId(id);
    void AsyncStorage.setItem(SEASON_KEY, id);
  }, []);

  const season = useMemo(
    () => seasons.find((item) => item.id === seasonId),
    [seasons, seasonId],
  );

  const value = useMemo<SeasonValue>(
    () => ({
      seasons,
      seasonId,
      season,
      loading: !hydrated || (Boolean(user) && isPending),
      selectSeason,
    }),
    [seasons, seasonId, season, hydrated, user, isPending, selectSeason],
  );

  return <SeasonContext.Provider value={value}>{children}</SeasonContext.Provider>;
}

export function useSeason(): SeasonValue {
  const ctx = useContext(SeasonContext);
  if (!ctx) throw new Error('useSeason phải dùng trong <SeasonProvider>');
  return ctx;
}
