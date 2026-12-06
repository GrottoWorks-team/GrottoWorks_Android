// Nút chọn mùa dùng chung (06/12/2026): hiển thị mùa đang xem và mở danh sách mùa
// để TNV chuyển sang mùa khác. Đặt dưới tiêu đề các màn có dữ liệu theo mùa.
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from './AppText';
import { useSeason } from '../features/season/SeasonContext';
import { colors, radius, spacing } from '../theme/tokens';

export function SeasonPicker() {
  const { t } = useTranslation();
  const { seasons, season, selectSeason } = useSeason();
  const [open, setOpen] = useState(false);

  // Chưa tải được danh sách mùa → không chiếm chỗ trên màn hình.
  if (seasons.length === 0) return null;

  const statusLabel = (status: string) =>
    t(`status.${status}`, { defaultValue: status });

  return (
    <>
      <Pressable
        accessibilityRole="button"
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.trigger, pressed && styles.triggerPressed]}
      >
        <Ionicons name="calendar-outline" size={16} color={colors.pine} />
        <AppText variant="sub" color={colors.pine}>
          {season ? t('season.option', { year: season.year }) : t('season.pick')}
        </AppText>
        {season ? (
          <AppText variant="sub" color={colors.faint}>
            · {statusLabel(season.status)}
          </AppText>
        ) : null}
        <Ionicons name="chevron-down" size={14} color={colors.pine} />
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => undefined}>
            <AppText variant="h2">{t('season.title')}</AppText>
            <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
              {seasons.map((item) => {
                const current = item.id === season?.id;
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    onPress={() => {
                      selectSeason(item.id);
                      setOpen(false);
                    }}
                    style={[styles.row, current ? styles.rowActive : null]}
                  >
                    <View style={styles.rowMain}>
                      <AppText variant="h2">{t('season.option', { year: item.year })}</AppText>
                      <AppText variant="sub" numberOfLines={1}>
                        {item.name}
                      </AppText>
                    </View>
                    {current ? (
                      <Ionicons name="checkmark-circle" size={20} color={colors.pine} />
                    ) : (
                      <AppText variant="sub" color={colors.faint}>
                        {statusLabel(item.status)}
                      </AppText>
                    )}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.panel,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  triggerPressed: { opacity: 0.7 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  sheet: {
    backgroundColor: colors.panel,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.md,
    maxHeight: '70%',
  },
  list: { flexGrow: 0 },
  listContent: { gap: spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  rowActive: { borderColor: colors.pine, backgroundColor: colors.pineLight },
  rowMain: { flex: 1, gap: 2 },
});
