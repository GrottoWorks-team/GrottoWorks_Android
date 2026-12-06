// Màn "Mô hình 3D của khu vực" — TNV chỉ xem (các) LỚP THI CÔNG được gắn với
// nhiệm vụ mình đã nhận, không xem toàn bộ công trình. Nằm TRONG app (không mở
// trình duyệt), truy cập từ chi tiết nhiệm vụ.
//
// Dữ liệu: `GET /work-areas/{id}/design-scene` (02/12/2026) — bản thiết kế trưởng
// khu đã lưu trên server. Khu vực chưa có bản thiết kế → trạng thái rỗng, KHÔNG
// hiển thị dữ liệu giả.
// Renderer: WebView + canvas 2D phối cảnh (`sceneHtml.ts`) — kéo để xoay.
import { useCallback, useMemo, useRef, useState } from 'react';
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
import { getDesignAssets, getDesignScene, getFileContentDataUrl } from '../../api';
import { focusOnTask, layerIdsForTask, toRenderableScene, type AssetSizeLookup, type DesignSceneDto } from './designScene';
import { buildModelHtml, type ModelItemPayload } from './modelSceneHtml';
import type { MockScene } from './mockScene';
import { buildSceneHtml } from './sceneHtml';
import { colors, radius, spacing } from '../../theme/tokens';
import type { TasksStackParamList } from '../../navigation/types';

type ModelRoute = RouteProp<TasksStackParamList, 'TaskModel'>;

/** `number[]` của DTO → bộ ba số an toàn. */
const vec3 = (value?: number[] | null): [number, number, number] => [
  Number(value?.[0] ?? 0),
  Number(value?.[1] ?? 0),
  Number(value?.[2] ?? 0),
];

/** Chỉ cần đúng phần API dùng tới — tránh phụ thuộc kiểu generic của WebView. */
type WebViewHandle = { injectJavaScript: (code: string) => void };

/**
 * Dựng danh sách hạng mục cho renderer model thật. Chỉ trả về dữ liệu khi MỌI hạng mục của
 * (các) lớp gắn nhiệm vụ đều có mẫu `.glb` + nội dung tải được — thiểu một cái là trả `[]`
 * để màn hình rơi về renderer khối hộp (không trộn model thật với hộp demo).
 */
function buildModelItems(input: {
  dto: DesignSceneDto | null | undefined;
  urls: Map<string, string> | undefined;
  assetMeta: Map<string, { base: [number, number, number]; glbFileId: string }>;
  scene: MockScene | null;
  taskId: string;
}): ModelItemPayload[] {
  const { dto, urls, assetMeta, scene, taskId } = input;
  if (!dto || !urls || urls.size === 0 || !scene) return [];
  const layerIds = new Set(layerIdsForTask(scene, taskId));
  const items = (dto.scene?.items ?? []).filter((item) => layerIds.has(item.layerId));
  if (items.length === 0) return [];
  const payload: ModelItemPayload[] = [];
  for (const item of items) {
    const url = urls.get(item.assetId);
    const meta = assetMeta.get(item.assetId);
    if (!url || !meta) return [];
    payload.push({
      url,
      base: meta.base,
      position: vec3(item.position),
      rotation: vec3(item.rotation),
      scale: vec3(item.scale),
    });
  }
  return payload;
}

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
  // 03/12/2026: kích thước thật của mẫu 3D (catalog) — cùng công thức với trình dựng web.
  const assetsQuery = useQuery({
    queryKey: ['design-assets'],
    queryFn: getDesignAssets,
    staleTime: 60_000,
  });
  const assetMeta = useMemo(() => {
    const map = new Map<string, { base: [number, number, number]; glbFileId: string }>();
    for (const asset of assetsQuery.data ?? []) {
      map.set(asset.code, {
        base: [asset.realWidthM, asset.realHeightM, asset.realDepthM],
        glbFileId: asset.glbFileId,
      });
    }
    return map;
  }, [assetsQuery.data]);
  const assetSize = useMemo<AssetSizeLookup>(
    () => (assetId: string) => assetMeta.get(assetId)?.base,
    [assetMeta],
  );
  // 03/12/2026: nội dung `.glb` dạng `data:` URL — tải qua gateway rồi nhúng vào WebView.
  // (WebView ở origin `null` nên không tự tải được presigned URL của bucket R2 chưa bật CORS.)
  const assetDataUrlQuery = useQuery({
    queryKey: ['design-asset-data-urls', [...assetMeta.keys()].sort().join(',')],
    enabled: assetMeta.size > 0,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const urls = new Map<string, string>();
      await Promise.all(
        [...assetMeta.entries()].map(async ([code, meta]) => {
          const url = await getFileContentDataUrl(meta.glbFileId).catch(() => null);
          if (url) urls.set(code, url);
        }),
      );
      return urls;
    },
  });
  const scene = useMemo<MockScene | null>(
    () =>
      sceneQuery.data ? toRenderableScene(params.areaId, sceneQuery.data, assetSize) : null,
    [assetSize, params.areaId, sceneQuery.data],
  );

  // Chỉ giữ (các) lớp có `taskIds` chứa nhiệm vụ này.
  const focusScene = useMemo<MockScene | null>(
    () => (scene ? focusOnTask(scene, params.taskId) : null),
    [scene, params.taskId],
  );

  // Model thật: chỉ dùng khi MỌI hạng mục của lớp đều trỏ tới mẫu .glb đã phát hành + tải được nội dung.
  const modelItems = buildModelItems({
    dto: sceneQuery.data,
    urls: assetDataUrlQuery.data,
    assetMeta,
    scene,
    taskId: params.taskId,
  });

  // Model lỗi (mất mạng, WebGL…) → tự chuyển về renderer khối hộp. Trạng thái gắn với cặp
  // (khu vực, nhiệm vụ) nên đổi nhiệm vụ là tự reset, không cần effect.
  const modelKey = `${params.areaId}:${params.taskId}`;
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const modelFailed = failedKey === modelKey;

  const modelHtml = modelItems.length > 0 ? buildModelHtml(modelItems) : '';
  const boxHtml = useMemo(() => (focusScene ? buildSceneHtml(focusScene) : ''), [focusScene]);
  const useModel = modelHtml !== '' && !modelFailed;
  const html = useModel ? modelHtml : boxHtml;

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
                mixedContentMode="always"
                onMessage={(event) => {
                  try {
                    const message = JSON.parse(event.nativeEvent.data) as { type?: string };
                    if (message.type === 'fallback') setFailedKey(modelKey);
                  } catch {
                    // Bỏ qua message không phải JSON của renderer.
                  }
                }}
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
          {t(useModel ? 'tasks.model3dRealNote' : 'tasks.model3dDemoNote')}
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
