// Cam kết quyên góp (pledge): vật tư theo ĐỢT KÊU GỌI ĐÃ PHÁT HÀNH của MO, hoặc tiền.
// BE: POST /material-pledges (bắt buộc supportRequestId) | POST /monetary-pledges (role VOLUNTEER).
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { Screen } from '../../../components/Screen';
import { AppText } from '../../../components/AppText';
import { Card } from '../../../components/Card';
import { Button } from '../../../components/Button';
import { ScreenHeader } from '../../../components/ScreenHeader';
import { SeasonPicker } from '../../../components/SeasonPicker';
import { EmptyState } from '../../../components/EmptyState';
import { useToast } from '../../../components/Toast';
import { useAuth } from '../../../auth/AuthContext';
import { ApiError } from '../../../api';
import { formatVnd, parseMoneyDigits, round1 } from '../../../lib/format';
import { useSeason } from '../../season/SeasonContext';
import {
  useAreas,
  useMaterialAppeals,
  usePledgeMaterial,
  usePledgeMoney,
  useTaskMaterials,
} from '../../../api/hooks';
import { colors, radius, spacing } from '../../../theme/tokens';

type Mode = 'material' | 'money';

export function PledgeScreen() {
  const { t } = useTranslation();
  const toast = useToast();
  const navigation = useNavigation();
  const { user } = useAuth();
  const volunteerId = user?.id ?? '';
  const { seasonId } = useSeason();

  const [mode, setMode] = useState<Mode>('material');
  const [appealId, setAppealId] = useState<string | null>(null);
  const [materialId, setMaterialId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const { data: appeals = [], isPending } = useMaterialAppeals(seasonId);
  const { data: areas = [] } = useAreas(seasonId);
  const { data: materials = [] } = useTaskMaterials();
  const pledgeMaterial = usePledgeMaterial(volunteerId);
  const pledgeMoney = usePledgeMoney(volunteerId);

  const appeal = appeals.find((a) => a.id === appealId);
  const line = appeal?.materials.find((m) => m.materialId === materialId);
  const materialName = (id: string) => materials.find((m) => m.id === id)?.name ?? id;
  const materialUnit = (id: string) => materials.find((m) => m.id === id)?.unit ?? '';
  const areaName = (id: string) => areas.find((a) => a.id === id)?.name ?? '';

  const submit = async () => {
    setError(null);
    try {
      if (mode === 'material') {
        if (!appeal) return setError(t('pledge.pickAppeal'));
        if (!line) return setError(t('pledge.pickMaterial'));
        const qty = Number(quantity.replace(',', '.'));
        if (!Number.isFinite(qty) || qty <= 0) return setError(t('pledge.qtyInvalid'));
        if (qty > line.requiredQuantity) return setError(t('pledge.qtyExceedsAppeal'));
        await pledgeMaterial.mutateAsync({
          workAreaId: appeal.workAreaId,
          supportRequestId: appeal.id,
          items: [{ materialId: line.materialId, pledgedQuantity: qty }],
          ...(note.trim() ? { note: note.trim() } : {}),
        });
      } else {
        // Tiền cam kết: chỉ chữ số, > 0 (10.5 / -5 / chữ → lỗi, không tự đổi thành 105/5).
        const value = parseMoneyDigits(amount);
        if (value == null || value <= 0) return setError(t('pledge.qtyInvalid'));
        await pledgeMoney.mutateAsync({
          amount: value,
          seasonId,
          ...(note.trim() ? { note: note.trim() } : {}),
        });
      }
      toast(t('pledge.success'));
      navigation.goBack();
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        return setError(t('pledge.endpointUnavailable'));
      }
      // BE trả mã nghiệp vụ (PLEDGE_APPEAL_*) đã được dịch ở client — hiển thị nguyên văn cho TNV.
      if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
        return setError(err.message);
      }
      setError(t('common.error'));
    }
  };

  const pending = pledgeMaterial.isPending || pledgeMoney.isPending;

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll}>
        <ScreenHeader title={t('pledge.title')} sub={t('pledge.sub')} />

        <SeasonPicker />

        <View style={styles.tabs}>
          <TabButton
            label={t('pledge.materialTab')}
            active={mode === 'material'}
            onPress={() => setMode('material')}
          />
          <TabButton
            label={t('pledge.moneyTab')}
            active={mode === 'money'}
            onPress={() => setMode('money')}
          />
        </View>

        {mode === 'material' ? (
          <Card style={styles.card}>
            <AppText variant="label">{t('pledge.appealTitle')}</AppText>
            <AppText variant="sub">{t('pledge.appealHint')}</AppText>
            {isPending ? (
              <AppText variant="sub">{t('common.loading')}</AppText>
            ) : appeals.length === 0 ? (
              <EmptyState text={t('pledge.noAppeals')} />
            ) : (
              appeals.map((a) => {
                const on = a.id === appealId;
                return (
                  <Pressable
                    key={a.id}
                    onPress={() => {
                      setAppealId(a.id);
                      setMaterialId(null);
                      setQuantity('');
                      setError(null);
                    }}
                    style={[styles.needRow, on ? styles.needRowOn : null]}
                  >
                    <AppText variant="h2">
                      {a.description || t('pledge.appealFallback')} · {areaName(a.workAreaId)}
                    </AppText>
                    <AppText variant="sub">
                      {t('pledge.appealLines', { count: a.materials.length })}
                    </AppText>
                  </Pressable>
                );
              })
            )}

            {appeal ? (
              <>
                <AppText variant="label">{t('pledge.materialLabel')}</AppText>
                {appeal.materials.map((m) => {
                  const on = m.materialId === materialId;
                  return (
                    <Pressable
                      key={m.materialId}
                      onPress={() => {
                        setMaterialId(m.materialId);
                        setQuantity(String(round1(m.requiredQuantity)));
                        setError(null);
                      }}
                      style={[styles.needRow, on ? styles.needRowOn : null]}
                    >
                      <AppText variant="h2">{materialName(m.materialId)}</AppText>
                      <AppText variant="sub">
                        {t('pledge.appealNeed', {
                          qty: round1(m.requiredQuantity),
                          unit: materialUnit(m.materialId),
                        })}
                      </AppText>
                    </Pressable>
                  );
                })}
              </>
            ) : null}

            <AppText variant="label">{t('pledge.qty')}</AppText>
            <TextInput
              value={quantity}
              onChangeText={setQuantity}
              keyboardType="decimal-pad"
              placeholder="1"
              placeholderTextColor={colors.faint}
              style={styles.input}
            />
            {line && appeal ? (
              <AppText variant="sub">
                {t('pledge.unitOf', {
                  unit: materialUnit(line.materialId),
                  area: areaName(appeal.workAreaId),
                })}
              </AppText>
            ) : null}
          </Card>
        ) : (
          <Card style={styles.card}>
            <AppText variant="label">{t('pledge.amount')}</AppText>
            <TextInput
              value={amount}
              onChangeText={setAmount}
              keyboardType="number-pad"
              placeholder="500000"
              placeholderTextColor={colors.faint}
              style={styles.input}
            />
            {parseMoneyDigits(amount) != null ? (
              <AppText variant="sub">{`= ${formatVnd(Number(amount))}`}</AppText>
            ) : null}
            <AppText variant="sub">{t('pledge.amountHint')}</AppText>
          </Card>
        )}

        <Card style={styles.card}>
          <AppText variant="label">{t('pledge.note')}</AppText>
          <TextInput
            value={note}
            onChangeText={setNote}
            multiline
            placeholder={t('pledge.notePlaceholder')}
            placeholderTextColor={colors.faint}
            style={[styles.input, styles.textarea]}
          />
        </Card>

        {error ? <AppText style={styles.errorText}>{error}</AppText> : null}

        <Button label={t('pledge.submit')} onPress={submit} loading={pending} />
      </ScrollView>
    </Screen>
  );
}

function TabButton({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.tab, active ? styles.tabOn : null]}>
      <AppText variant="sub" color={active ? '#FFFFFF' : colors.ink}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: spacing.lg, gap: spacing.md },
  tabs: { flexDirection: 'row', gap: spacing.sm },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.panel,
  },
  tabOn: { backgroundColor: colors.pine, borderColor: colors.pine },
  card: { gap: spacing.sm },
  needRow: {
    borderWidth: 1,
    borderColor: colors.hairline,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: 2,
    marginTop: spacing.xs,
  },
  needRowOn: { borderColor: colors.pine, backgroundColor: colors.canvas },
  input: {
    borderWidth: 1,
    borderColor: colors.hairline,
    borderRadius: radius.sm,
    padding: spacing.md,
    color: colors.ink,
    fontSize: 15,
    backgroundColor: colors.panel,
  },
  textarea: { minHeight: 80, textAlignVertical: 'top' },
  errorText: { color: colors.dangerFg, fontWeight: '600' },
});
