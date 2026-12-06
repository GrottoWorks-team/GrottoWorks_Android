// 02/12/2026: scene 3D THẬT của khu vực lấy từ server.
//
// Trước đây màn "Mô hình 3D" dùng scene mock vì BE chưa có
// `GET /work-areas/{id}/design-scene`. Nay trưởng khu lưu bản thiết kế lên server
// (work_area_scene) nên app đọc đúng bản đó và **chỉ hiển thị các lớp gắn với
// nhiệm vụ mình đã nhận** — không lộ toàn bộ công trình cho TNV khác lớp.
//
// Model `.glb` không tải trong app: scene chỉ có `assetId` + transform, nên mỗi
// hạng mục được vẽ thành khối hộp có **kích thước mẫu × scale** — cùng công thức
// với trình dựng web (xem `GrottoWorks_FE/src/features/builder/components/BuilderCanvas.tsx`),
// nhờ vậy TNV thấy đúng hình khối mà trưởng khu đã dựng.
import type { MockScene, SceneBox, SceneLayer } from './mockScene';

export interface DesignSceneLayerDto {
  id: string;
  name: string;
  order: number;
  visible: boolean;
  locked: boolean;
  taskIds?: string[] | null;
}

export interface DesignSceneItemDto {
  id: string;
  assetId: string;
  layerId: string;
  position: number[];
  rotation: number[];
  scale: number[];
}

export interface DesignSceneDocumentDto {
  schemaVersion: number;
  layers: DesignSceneLayerDto[];
  items: DesignSceneItemDto[];
}

export interface DesignSceneDto {
  workAreaId: string;
  revision: number;
  schemaVersion: number;
  contentHash: string;
  scene: DesignSceneDocumentDto;
  updatedAt: string;
}

/** Bảng màu ổn định theo `assetId` để cùng một loại hạng mục luôn cùng màu (dự phòng). */
const PALETTE = ['#8A6A4F', '#B08968', '#7E8B76', '#A65A44', '#5F6F63', '#C48B5E'];

/**
 * Màu gốc của các mẫu primitive trong trình dựng web
 * (`GrottoWorks_FE/src/features/builder/assets.ts` → `primitive.color`).
 * 03/12/2026: TNV phải thấy đúng màu trưởng khu đã dựng, không phải màu hash riêng của app.
 */
const PRIMITIVE_COLORS: Record<string, string> = {
  'demo-block': '#8d99ae',
  'demo-pillar': '#b08968',
  'demo-beam': '#6c757d',
  'demo-roof': '#c1121f',
  'demo-plank': '#a47148',
  'demo-lamp': '#ffd166',
};

function colorFor(assetId: string): string {
  // Mẫu demo: dùng đúng màu bên builder. Mẫu .glb thật: tạm dùng bảng màu ổn định
  // (màu vật liệu nằm trong file model, app không tải .glb).
  if (PRIMITIVE_COLORS[assetId]) return PRIMITIVE_COLORS[assetId];
  let hash = 0;
  for (let i = 0; i < assetId.length; i += 1) hash = (hash * 31 + assetId.charCodeAt(i)) % 360;
  return PALETTE[hash % PALETTE.length];
}

const vec3 = (value: number[] | undefined, fallback: [number, number, number]) => [
  Number(value?.[0] ?? fallback[0]),
  Number(value?.[1] ?? fallback[1]),
  Number(value?.[2] ?? fallback[2]),
] as [number, number, number];

/**
 * Kích thước gốc (mét) của các mẫu primitive trong trình dựng web
 * (`GrottoWorks_FE/src/features/builder/assets.ts`). Giữ đồng bộ khi web thêm mẫu mới.
 */
const PRIMITIVE_SIZES: Record<string, [number, number, number]> = {
  'demo-block': [2, 1, 2],
  'demo-pillar': [0.6, 3, 0.6],
  'demo-beam': [4, 0.3, 0.3],
  'demo-roof': [3, 2, 3],
  'demo-plank': [3, 0.15, 1.2],
  'demo-lamp': [0.5, 0.5, 0.5],
};

const DEFAULT_SIZE: [number, number, number] = [1, 1, 1];

/** Kích thước mẫu theo `assetId` (mẫu `.glb` trong catalog → primitive → 1×1×1). */
export type AssetSizeLookup = (assetId: string) => [number, number, number] | undefined;

/**
 * DTO → dữ liệu render của `sceneHtml`. Tên lớp lấy từ bản thiết kế (không phải i18n key),
 * nên `SceneLayer.nameKey` để trống và UI dùng `name`.
 * `assetSize` (tùy chọn): kích thước thật của mẫu từ `GET /design-assets`.
 */
export function toRenderableScene(
  areaId: string,
  dto: DesignSceneDto,
  assetSize?: AssetSizeLookup,
): MockScene {
  const layers: SceneLayer[] = (dto.scene?.layers ?? [])
    .map((layer) => ({
      id: layer.id,
      name: layer.name,
      order: layer.order,
      visible: layer.visible,
      locked: layer.locked,
      taskIds: layer.taskIds ?? [],
    }))
    .sort((a, b) => a.order - b.order);

  const items: SceneBox[] = (dto.scene?.items ?? []).map((item) => {
    const scale = vec3(item.scale, [1, 1, 1]);
    const base = assetSize?.(item.assetId) ?? PRIMITIVE_SIZES[item.assetId] ?? DEFAULT_SIZE;
    return {
      id: item.id,
      layerId: item.layerId,
      // Kích thước mẫu × scale — cùng công thức với trình dựng web.
      size: [
        Math.max(0.05, base[0] * scale[0]),
        Math.max(0.05, base[1] * scale[1]),
        Math.max(0.05, base[2] * scale[2]),
      ],
      position: vec3(item.position, [0, 0, 0]),
      color: colorFor(item.assetId),
    };
  });

  return { areaId, layers, items };
}

/** Các lớp có `taskIds` chứa nhiệm vụ này (chỉ hiện phần việc của TNV). */
export function layerIdsForTask(scene: MockScene, taskId: string): string[] {
  return scene.layers.filter((layer) => layer.taskIds.includes(taskId)).map((layer) => layer.id);
}

/** Chỉ giữ các lớp của nhiệm vụ; trả null khi không lớp nào khớp. */
export function focusOnTask(scene: MockScene, taskId: string): MockScene | null {
  const layerIds = layerIdsForTask(scene, taskId);
  if (layerIds.length === 0) return null;
  return {
    areaId: scene.areaId,
    layers: scene.layers.filter((layer) => layerIds.includes(layer.id)),
    items: scene.items.filter((item) => layerIds.includes(item.layerId)),
  };
}
