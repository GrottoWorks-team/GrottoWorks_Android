// Màn "Mô hình 3D của khu vực" — TNV chỉ xem (các) LỚP THI CÔNG được gắn với
// nhiệm vụ mình đã nhận, không xem toàn bộ công trình. Nằm TRONG app (không mở
// trình duyệt), truy cập từ chi tiết nhiệm vụ.
//
// Dữ liệu: `GET /work-areas/{id}/design-scene` (02/12/2026) — bản thiết kế trưởng
// khu đã lưu trên server. Khu vực chưa có bản thiết kế → trạng thái rỗng, KHÔNG
// hiển thị dữ liệu giả.
// Renderer: WebView + canvas 2D phối cảnh (`sceneHtml.ts`) — kéo để xoay.
import { useCallback, useMemo, useRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import { Screen } from '../../components/Screen';
import { AppText } from '../../components/AppText';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { EmptyState } from '../../components/EmptyState';
import { getDesignScene } from '../../api';
import { focusOnTask, toRenderableScene } from './designScene';
import type { MockScene } from './mockScene';
import { buildSceneHtml } from './sceneHtml';
import { colors, radius, spacing } from '../../theme/tokens';
import type { TasksStackParamList } from '../../navigation/types';

type ModelRoute = RouteProp<TasksStackParamList, 'TaskModel'>;

/** Chỉ cần đúng phần API dùng tới — tránh phụ thuộc kiểu generic của WebView. */
type WebViewHandle = { injectJavaScript: (code: string) => void };

export function TaskModelScreen() {
  const { t } = useTranslation();
  const { params } = useRoute<ModelRoute>();
  const webRef = useRef<WebViewHandle | null>(null);

  const setWebRef = useCallback((node: { injectJavaScript: (code: string) => void } | null) => {
    webRef.current = node
      ? { injectJavaScript: (code: string) => node.injectJavaScript(code) }
      : null;
  }, []);

  const sceneQuery = useQuery({
    queryKey: ['design-scene', params.areaId],
    queryFn: () => getDesignScene(params.areaId),
  });
  const scene = useMemo<MockScene | null>(
    () => (sceneQuery.data ? toRenderableScene(params.areaId, sceneQuery.data) : null),
    [params.areaId, sceneQuery.data],
  );

  // Chỉ giữ (các) lớp có `taskIds` chứa nhiệm vụ này.
  const focusScene = useMemo<MockScene | null>(
    () => (scene ? focusOnTask(scene, params.taskId) : null),
    [scene, params.taskId],
  );

  const html = useMemo(() => (focusScene ? buildSceneHtml(focusScene) : ''), [focusScene]);

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.titleBlock}>
          <AppText variant="h1">{params.taskTitle ?? t('tasks.model3dTitle')}</AppText>
          <AppText variant="sub">{params.areaName ?? t('tasks.area')}</AppText>
        </View>

        {sceneQuery.isPending ? (
          <EmptyState text={t('common.loading')} />
        ) : sceneQuery.isError ? (
          <EmptyState
            text={t('tasks.modelLoadError')}
            actionLabel={t('common.retry')}
            onAction={() => void sceneQuery.refetch()}
          />
        ) : !focusScene ? (
          <EmptyState text={t('tasks.modelNoLayer')} />
        ) : (
          <Card style={styles.card}>
            <View style={styles.canvasWrap}>
              <WebView
                ref={setWebRef}
                source={{ html }}
                originWhitelist={['*']}
                javaScriptEnabled
                scrollEnabled={false}
                style={styles.webview}
              />
            </View>
            <AppText variant="sub">{t('tasks.model3dRotateHint')}</AppText>
            <Button
              label={t('tasks.model3dReset')}
              variant="outline"
              size="sm"
              onPress={() => webRef.current?.injectJavaScript('window.__resetView(); true;')}
            />
          </Card>
        )}

        {focusScene && (
          <Card style={styles.card}>
            <AppText variant="label">{t('tasks.modelLinkedLayersTitle')}</AppText>
            {focusScene.layers.map((layer) => {
              const count = focusScene.items.filter((i) => i.layerId === layer.id).length;
              return (
                <View key={layer.id} style={styles.layerRow}>
                  <AppText variant="body">
                    {layer.name ?? t(layer.nameKey ?? '', { defaultValue: layer.id })}
                  </AppText>
                  <AppText variant="sub">{t('tasks.modelLayerItems', { n: count })}</AppText>
                </View>
              );
            })}
          </Card>
        )}

        <AppText variant="sub" style={styles.note}>
          {t('tasks.model3dDemoNote')}
        </AppText>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing['3xl'] },
  titleBlock: { gap: spacing.xs },
  card: { gap: spacing.sm },
  canvasWrap: {
    height: 320,
    borderRadius: radius.card,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.canvas,
  },
  webview: { flex: 1, backgroundColor: 'transparent' },
  layerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.gold,
    backgroundColor: colors.goldLight,
  },
  note: { marginTop: spacing.sm },
});
