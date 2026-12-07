// 07/12/2026: TNV xem QUYẾT TOÁN CHI THU ĐÃ CÔNG BỐ của giáo xứ.
// BE: `GET /seasons/{id}/finance-statement/public` — mọi role của giáo xứ đọc được bản đã công bố;
// mùa chưa công bố thì BE trả 404 `FINANCE_STATEMENT_NOT_FOUND` → app hiện trạng thái "chưa công bố".
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Screen } from '../../components/Screen';
import { AppText } from '../../components/AppText';
import { Card } from '../../components/Card';
import { ScreenHeader } from '../../components/ScreenHeader';
import { SeasonPicker } from '../../components/SeasonPicker';
import { EmptyState } from '../../components/EmptyState';
import { usePublishedFinanceStatement } from '../../api/hooks';
import { useRefreshControl } from '../../lib/useRefreshControl';
import { formatVnd, viDate } from '../../lib/format';
import { useSeason } from '../season/SeasonContext';
import { colors, spacing } from '../../theme/tokens';

export function FinanceStatementScreen() {
  const { t } = useTranslation();
  const { seasonId } = useSeason();
  const query = usePublishedFinanceStatement(seasonId);
  const { data: statement, isPending } = query;
  const refresh = useRefreshControl([query.refetch]);

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl {...refresh} />}
      >
        <ScreenHeader title={t('finance.title')} sub={t('finance.sub')} />

        <SeasonPicker />

        {isPending ? (
          <AppText variant="sub">{t('common.loading')}</AppText>
        ) : !statement ? (
          <EmptyState text={t('finance.notPublished')} />
        ) : (
          <>
            <Card style={styles.card}>
              <AppText variant="label" color={colors.pineLight}>
                {t('finance.moneyIn')}
              </AppText>
              <AppText style={styles.bigAmount} color={colors.gold}>
                {formatVnd(statement.moneyIn)}
              </AppText>
              <AppText variant="sub">{t('finance.netAmount', { value: formatVnd(statement.netAmount) })}</AppText>
            </Card>

            <Card style={styles.card}>
              <AppText variant="label">{t('finance.spending')}</AppText>
              <Row label={t('finance.parishPurchase')} value={formatVnd(statement.parishPurchaseCost)} />
              <Row label={t('finance.selfPurchase')} value={formatVnd(statement.selfPurchaseCost)} />
              {/* 07/12/2026: BE giữ `purchaseCost = 0` (yêu cầu bổ sung không gắn tiền) nên không hiện
                  "tổng chi mua vật tư" nữa — chỉ hiện 2 khoản chi thật, giống web. */}
            </Card>

            <Card style={styles.card}>
              <AppText variant="label">{t('finance.fund')}</AppText>
              <Row label={t('finance.fundIncome')} value={formatVnd(statement.fundIncome)} />
              <Row label={t('finance.fundExpense')} value={formatVnd(statement.fundExpense)} />
              <Row label={t('finance.fundBalance')} value={formatVnd(statement.fundBalance)} strong />
            </Card>

            {(statement.lines ?? []).length > 0 ? (
              <Card style={styles.card}>
                <AppText variant="label">{t('finance.lines')}</AppText>
                {(statement.lines ?? []).map((line) => (
                  <Row
                    key={line.key}
                    label={line.note?.trim() ? line.note : line.key}
                    value={formatVnd(line.amount)}
                  />
                ))}
              </Card>
            ) : null}

            <AppText variant="sub" style={styles.footer}>
              {statement.publishedAt
                ? t('finance.publishedAt', { date: viDate(statement.publishedAt.slice(0, 10)) })
                : t('finance.published')}
            </AppText>
            {statement.note ? (
              <AppText variant="sub" style={styles.footer}>
                {statement.note}
              </AppText>
            ) : null}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.row}>
      <AppText variant={strong ? 'body' : 'sub'} style={styles.flex1}>
        {label}
      </AppText>
      <AppText variant="body" style={strong ? styles.strongValue : undefined}>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: spacing.lg, gap: spacing.md },
  card: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  flex1: { flex: 1 },
  bigAmount: { fontSize: 28, fontWeight: '800' },
  strongValue: { fontWeight: '800' },
  footer: { color: colors.faint, textAlign: 'center' },
});
