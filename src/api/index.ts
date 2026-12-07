// Tầng API của app TNV — CHỈ gọi BE thật.
//
// Lịch sử: trước 10/11/2026 app có "chế độ offline" fallback sang mock DB
// (AsyncStorage + seed users/areas/tasks/timesheets/materials). BE nay đã có API
// cho toàn bộ domain TNV dùng trên app, nên toàn bộ mock/seed đã bị loại bỏ —
// không còn `withFallback`, `loadDb`, `logActivity`.
//
// Phần BE **chưa có** được xử lý minh bạch (không giả lập thành công):
//   - Huỷ đơn đăng ký của chính TNV → ném lỗi BE_UNSUPPORTED_CANCEL_APPLICATION.
//     (03/12/2026: đọc đơn đăng ký đã có BE `GET /users/me/applications` — không còn cache thiết bị.)
//   - Mô hình 3D của khu vực → scene mock riêng ở màn `TaskModelScreen`.
import { ApiError } from './client';
import type {
  AllocationDto,
  DesignAssetSummaryDto,
  EmergencyPurchaseReceiptDto,
  SubmitMaterialReportLine,
  TaskApplicationDto,
  TaskMaterialReportDto,
  TaskStartEligibilityDto,
} from './real';
import type { DesignSceneDto } from '../features/volunteer/designScene';
import {
  activeSeasonReal,
  addTaskProgressReal,
  applyForTaskReal,
  areaTasksReal,
  cancelAttendanceRequestReal,
  communitiesReal,
  contributionNeedsReal,
  currentUser,
  designAssetsReal,
  fileContentDataUrlReal,
  designSceneReal,
  fileDownloadUrlReal,
  listAreasReal,
  loginReal,
  markAllNotificationsReadReal,
  markNotificationReadReal,
  registerDeviceTokenReal,
  revokeDeviceTokenReal,
  materialsReal,
  myApplicationsReal,
  myAttendanceReal,
  myAttendanceRequestsReal,
  myContributionsReal,
  newIdempotencyKey,
  recordEmergencyPurchaseReal,
  myRecognitionReal,
  myTasksReal,
  notificationsReal,
  notificationPreferencesReal,
  offerLoanReal,
  openSessionReal,
  openTasksReal,
  pledgeMaterialReal,
  pledgeMoneyReal,
  publishedFinanceStatementReal,
  replaceAvailabilityReal,
  seasonsReal,
  replaceSkillsReal,
  requestAttendanceCorrectionReal,
  requestCheckInReal,
  requestCheckOutReal,
  respondAssignmentReal,
  skillsReal,
  submitTaskReviewReal,
  submitMaterialReportReal,
  supportRequestsReal,
  taskAllocationsReal,
  taskDetailReal,
  taskMaterialReportsReal,
  taskProgressReal,
  taskStartEligibilityReal,
  updateNotificationPreferencesReal,
  updateProfileReal,
  uploadFileToStorage,
} from './real';
import { enqueueOutbox, setOutboxSender, type OutboxItem } from '../lib/outbox';
import type {
  AttendanceRequestItem,
  AvailabilitySlot,
  CommunityOption,
  ContributionNeed,
  MyContribution,
  NotificationItem,
  Skill,
  SkillLevelName,
  Task,
  TaskAssignment,
  Timesheet,
  User,
  VolunteerReg,
  WorkArea,
} from '../types';
import { assignmentStatus } from '../types';

export { ApiError, API_BASE } from './client';
/** Đăng nhập/đăng xuất đổi giáo xứ → bỏ cache mùa đang làm việc của phiên trước. */
export { resetCurrentSeasonCache } from './real';

/**
 * App luôn chạy với BE thật (không còn chế độ offline). Giữ hàm để các màn
 * không phải đổi điều kiện hiển thị.
 */
export const isRealApiActive = () => true;

// Tài khoản seed của BE, gợi ý sẵn trên màn đăng nhập (`ACCOUNTS.md`).
// Đọc từ `.env` (EXPO_PUBLIC_*) — xem `.env.example`; fallback là seed mặc định.
export const DEMO_PASSWORD: string = process.env.EXPO_PUBLIC_DEMO_PASSWORD ?? '';
const DEMO_EMAIL_RAW: string =
  process.env.EXPO_PUBLIC_DEMO_EMAILS ??
  'tram.do@giaoxuthanhtam.org.vn,bao.huynh@giaoxuthanhtam.org.vn';
export const DEMO_EMAILS: string[] = DEMO_EMAIL_RAW.split(',')
  .map((email: string) => email.trim())
  .filter(Boolean);

export type SessionUser = User;

/**
 * Trạng thái phân công để hiển thị/lọc. Dữ liệu thật đã được overlay từ
 * `GET /users/me/assignments` trong `real.ts` nên dùng chung một logic.
 */
export function myAssignmentStatus(
  task: Task,
  volunteerId: string,
): TaskAssignment['status'] | undefined {
  return assignmentStatus(task, volunteerId);
}

/** Đăng nhập: `POST /api/v1/auth/login` + `GET /api/v1/users/me`. */
export async function login(email: string, password: string): Promise<SessionUser> {
  try {
    return await loginReal(email, password);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) throw new Error('INVALID_CREDENTIALS');
    throw err;
  }
}

/** Hồ sơ của chính mình: `GET /api/v1/users/me`. */
export async function getUser(_id: string): Promise<User> {
  return currentUser();
}

/** Trường hồ sơ TNV được sửa (khớp các endpoint Identity). */
export interface ProfilePatch {
  name?: string;
  phone?: string;
  introduction?: string;
  communityId?: string;
  /** Id kỹ năng trong danh mục BE (`GET /skills`) — chỉ dùng khi không có `declaredSkills`. */
  skillIds?: string[];
  /** 26/11/2026: kỹ năng + cấp bậc gửi BE (`{ skills: [...] }`). */
  declaredSkills?: { skillId: string; skillLevel: SkillLevelName }[];
  /** Tên kỹ năng để cập nhật state ngay, không gửi lên BE. */
  skills?: string[];
  /** Cấp bậc theo tên kỹ năng (state hiển thị, không gửi trực tiếp). */
  skillLevels?: Record<string, SkillLevelName>;
  availability?: AvailabilitySlot[];
}

/** Cộng đoàn thuộc giáo xứ của TNV (để khai báo hồ sơ). */
export async function listCommunities(): Promise<CommunityOption[]> {
  const me = await currentUser();
  return me.parishId ? communitiesReal(me.parishId) : [];
}

/** Cập nhật hồ sơ: PATCH /users/me + PUT /users/me/skills + PUT /users/me/availability. */
export async function updateUser(_id: string, patch: ProfilePatch): Promise<User> {
  const base = await updateProfileReal({
    ...(patch.name !== undefined ? { name: patch.name } : {}),
    ...(patch.phone !== undefined ? { phone: patch.phone } : {}),
    ...(patch.introduction !== undefined ? { introduction: patch.introduction } : {}),
    ...(patch.communityId !== undefined ? { communityId: patch.communityId } : {}),
  });
  if (patch.declaredSkills && patch.declaredSkills.length > 0) {
    await replaceSkillsReal(patch.declaredSkills);
  } else if (patch.skillIds && patch.skillIds.length > 0) {
    // Tương thích call site cũ: không có cấp bậc thì gửi BASIC (BE cũng mặc định BASIC).
    await replaceSkillsReal(patch.skillIds.map((skillId) => ({ skillId, skillLevel: 'BASIC' as const })));
  }
  if (patch.availability) await replaceAvailabilityReal(patch.availability);
  return {
    ...base,
    ...(patch.skills ? { skills: patch.skills } : {}),
    ...(patch.skillLevels ? { skillLevels: patch.skillLevels } : {}),
    ...(patch.availability ? { availability: patch.availability } : {}),
  };
}

/** Danh mục kỹ năng: `GET /skills`. */
export async function listSkills(): Promise<Skill[]> {
  return skillsReal();
}

export type { SeasonOption } from './real';

/** Mọi mùa của giáo xứ (mới nhất trước) — nguồn cho bộ chọn mùa trên app. */
export async function listSeasons(): Promise<import('./real').SeasonOption[]> {
  return seasonsReal();
}

/** Khu vực công tác của mùa đã chọn (mặc định: mùa đang làm việc). */
export async function listAreas(seasonId?: string): Promise<WorkArea[]> {
  return listAreasReal(seasonId);
}

/** Nhiệm vụ của một khu vực — `GET /work-areas/{id}/tasks`. */
export async function areaTasks(workAreaId: string): Promise<Task[]> {
  return areaTasksReal(workAreaId);
}

/** Danh mục vật tư — `GET /materials`. */
export async function listMaterials() {
  return materialsReal();
}

/** Nhiệm vụ liên quan tới 1 TNV trong mùa đã chọn: `GET /api/v1/users/me/tasks`. */
export async function listMyTasks(_volunteerId: string, seasonId?: string): Promise<Task[]> {
  return myTasksReal(seasonId);
}

/** Chi tiết nhiệm vụ: `GET /api/v1/tasks/{id}`. */
export async function getTask(id: string): Promise<Task> {
  return taskDetailReal(id);
}

// ── Báo cáo vật tư sau khi làm xong (03/12/2026) ────────────────────────────
export type {
  AllocationDto,
  AllocationItemDto,
  SubmitMaterialReportLine,
  TaskMaterialReportDto,
  TaskMaterialReportItemDto,
} from './real';
/** Vật tư đã cấp cho việc — `GET /material-allocations?taskId=…`. */
export async function listTaskAllocations(taskId: string): Promise<AllocationDto[]> {
  return taskAllocationsReal(taskId);
}

/** Báo cáo vật tư đã nộp của việc — `GET /tasks/{taskId}/material-reports`. */
export async function listTaskMaterialReports(taskId: string): Promise<TaskMaterialReportDto[]> {
  return taskMaterialReportsReal(taskId);
}

/** Nộp báo cáo vật tư — `POST /tasks/{taskId}/material-reports`. */
export async function submitMaterialReport(
  taskId: string,
  items: SubmitMaterialReportLine[],
  note?: string | null,
): Promise<TaskMaterialReportDto> {
  return submitMaterialReportReal(taskId, items, note);
}

// ── Đăng ký tình nguyện ─────────────────────────────────────────────────────
// Task đang tuyển: BE trả `OPEN` theo từng khu vực và đã loại các task TNV có
// phân công/đơn đăng ký (`GET /users/me/assignments`).
export async function listOpenTasks(
  _volunteerId: string,
  communityId?: string,
  seasonId?: string,
): Promise<Task[]> {
  return openTasksReal(communityId, seasonId);
}

/** `TaskApplicationDto` của BE → `VolunteerReg` của app. */
function toVolunteerReg(dto: TaskApplicationDto): VolunteerReg {
  const status = (dto.status ?? '').toUpperCase();
  return {
    id: dto.id,
    taskId: dto.taskId,
    volunteerId: dto.volunteerId,
    status: status === 'APPROVED' ? 'APPROVED' : status === 'PENDING' ? 'PENDING' : 'REJECTED',
    at: dto.requestedAt ?? dto.reviewedAt ?? new Date().toISOString(),
    ...(dto.note ? { note: dto.note } : {}),
    ...(dto.reason ? { rejectReason: dto.reason } : {}),
  };
}

/**
 * 03/12/2026: đơn đăng ký của chính TNV — `GET /api/v1/users/me/applications`.
 * Bỏ cache cục bộ (`applicationsCache`): cache dùng chung theo thiết bị khiến tài khoản đăng
 * nhập sau thấy "đang đăng ký" dù chưa hề bấm.
 */
export async function listMyRegs(_volunteerId: string): Promise<VolunteerReg[]> {
  return (await myApplicationsReal()).map(toVolunteerReg);
}

/** Đơn của TNV cho 1 task — `null` khi chưa gửi (React Query không nhận undefined). */
export async function getMyReg(taskId: string, volunteerId: string): Promise<VolunteerReg | null> {
  return (await listMyRegs(volunteerId)).find((r) => r.taskId === taskId) ?? null;
}

/** Mã lỗi nghiệp vụ BE trả trong `{ code }` của ProblemDetails. */
function problemCode(err: unknown): string | undefined {
  if (!(err instanceof ApiError) || !err.body || typeof err.body !== 'object') return undefined;
  const code = (err.body as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}

/**
 * Gửi đơn đăng ký: `POST /api/v1/tasks/{taskId}/applications`.
 * 03/12/2026: trạng thái được đọc lại từ BE (`GET /users/me/applications`) — không ghi cache thiết bị nữa.
 */
export async function registerForTask(
  taskId: string,
  _volunteerId: string,
  note?: string,
): Promise<VolunteerReg> {
  try {
    const reg = await applyForTaskReal(taskId, note);
    return reg;
  } catch (err) {
    // Dịch mã lỗi BE sang thông báo nghiệp vụ cho TNV.
    switch (problemCode(err)) {
      case 'TASK_CAPACITY_EXCEEDED':
        throw new Error('TASK_FULL');
      case 'TASK_SKILL_MISMATCH':
        throw new Error('SKILL_MISMATCH');
      case 'TASK_INVALID_STATE':
        throw new Error('TASK_NOT_OPEN');
      default:
        break;
    }
    if (err instanceof ApiError && err.status === 409) throw new Error('ALREADY_REGISTERED');
    throw err;
  }
}

/**
 * Huỷ đơn đăng ký: BE CHƯA có API cho TNV rút đơn
 * (`task-applications/{id}/reject` chỉ dành cho trưởng khu). Không giả lập
 * thành công — UI ẩn nút khi chạy với BE thật.
 */
export async function cancelRegistration(_regId: string): Promise<void> {
  throw new Error('BE_UNSUPPORTED_CANCEL_APPLICATION');
}

/**
 * TNV phản hồi phân công (accept/decline). BE cần `assignmentId` của chính TNV
 * → tra qua `GET /users/me/assignments` trong `real.ts`.
 */
export async function respondAssignment(
  taskId: string,
  _volunteerId: string,
  status: 'ACCEPTED' | 'DECLINED',
  note?: string,
): Promise<Task> {
  return respondAssignmentReal(taskId, status, note);
}

// TNV gửi duyệt hoàn thành kèm ≥1 ảnh minh chứng:
// upload ảnh → `POST /tasks/{id}/submit` (hoặc `/resubmit` khi trưởng khu yêu
// cầu sửa).
export async function submitReview(
  taskId: string,
  note: string,
  photoUris: string[],
): Promise<Task> {
  if (photoUris.length === 0) throw new Error('PHOTO_REQUIRED');
  const current = await taskDetailReal(taskId);
  return submitTaskReviewReal(taskId, {
    note,
    photoUris,
    resubmit: current.status === 'REVISE',
  });
}

export interface TaskProgressEntry {
  id: string;
  percent: number;
  note?: string;
  submittedAt: string;
  isSubmission: boolean;
  evidenceCount: number;
  approvedAt?: string;
}

/** Tiến độ / nghiệm thu của task — `GET /tasks/{taskId}/progress`. */
export async function listTaskProgress(taskId: string): Promise<TaskProgressEntry[]> {
  const rows = await taskProgressReal(taskId);
  return rows
    .map((row) => ({
      id: row.id,
      percent: row.percentComplete,
      ...(row.note ? { note: row.note } : {}),
      submittedAt: row.submittedAt,
      isSubmission: row.isSubmission,
      evidenceCount: row.evidence?.length ?? 0,
      ...(row.approvedAt ? { approvedAt: row.approvedAt } : {}),
    }))
    .sort((a, b) => (a.submittedAt < b.submittedAt ? 1 : -1));
}

/**
 * Cập nhật tiến độ từng phần (1–99 %): `POST /tasks/{taskId}/progress`.
 * Khác `submitReview` (nộp hoàn thành 100 % + bắt buộc ảnh): ở đây ảnh là tuỳ chọn và
 * trạng thái việc không đổi.
 */
export async function submitProgress(
  taskId: string,
  percent: number,
  note?: string,
  photoUris: string[] = [],
): Promise<void> {
  if (!Number.isInteger(percent) || percent < 1 || percent > 99) {
    throw new Error('TASK_PROGRESS_PERCENT_INVALID');
  }
  await addTaskProgressReal(taskId, { percent, note: note?.trim() || null, photoUris });
}

// ── Bản thiết kế 3D của khu vực ─────────────────────────────────────────────
/**
 * `GET /api/v1/work-areas/{areaId}/design-scene` — bản thiết kế 3D đã lưu.
 * Trả `null` khi khu vực chưa có bản thiết kế (BE 204).
 */
export async function getDesignScene(areaId: string): Promise<DesignSceneDto | null> {
  return designSceneReal(areaId);
}

/**
 * `GET /api/v1/design-assets` — kích thước thật của các mẫu 3D đã phát hành.
 * 03/12/2026: app TNV vẽ khối hộp theo `kích thước mẫu × scale` giống trình dựng web.
 */
export async function getDesignAssets(): Promise<DesignAssetSummaryDto[]> {
  return await designAssetsReal();
}

/** `GET /api/v1/files/{fileId}/download-url` — URL presigned của file (model `.glb`, ảnh…). */
export async function getFileDownloadUrl(fileId: string): Promise<string | null> {
  return await fileDownloadUrlReal(fileId);
}

/**
 * 03/12/2026: nội dung model `.glb` dạng `data:` URL (tải qua gateway) — WebView không cần CORS bucket.
 */
export async function getFileContentDataUrl(fileId: string): Promise<string | null> {
  return await fileContentDataUrlReal(fileId);
}

// ── Giờ đóng góp ─────────────────────────────────────────────────────────────
/** Lịch sử giờ đóng góp của mùa đã chọn: `GET /api/v1/users/me/attendance`. */
export async function listMyTimesheets(_volunteerId: string, seasonId?: string): Promise<Timesheet[]> {
  return myAttendanceReal(seasonId);
}

/**
 * Đơn vào ca của chính TNV: `GET /api/v1/users/me/attendance-requests`
 * (mặc định PENDING).
 */
export async function listMyAttendanceRequests(
  status?: AttendanceRequestItem['status'],
): Promise<AttendanceRequestItem[]> {
  const rows = await myAttendanceRequestsReal(status);
  return rows.map((row) => ({
    id: row.id,
    assignmentId: row.assignmentId,
    status: (row.status ?? 'PENDING').toUpperCase() as AttendanceRequestItem['status'],
    requestedAt: row.requestedAt ?? new Date().toISOString(),
    note: row.note ?? null,
    version: row.version,
  }));
}

/** Huỷ đơn vào ca đang chờ duyệt: `POST /api/v1/attendance-requests/{id}/cancel`. */
export async function cancelAttendanceRequest(requestId: string, version: number): Promise<void> {
  await cancelAttendanceRequestReal(requestId, version);
}

export interface CheckInResult {
  timesheet?: Timesheet;
  pendingApproval: boolean;
  /** Đã lưu vào hàng đợi vì mất mạng — sẽ tự gửi lại khi có kết nối. */
  queued?: boolean;
}

/**
 * Vào ca: `POST /task-assignments/{assignmentId}/attendance/check-in-requests`
 * (cần `taskId` để tra `assignmentId`). BE tạo đơn PENDING — phiên giờ công chỉ
 * có sau khi trưởng khu duyệt. `idempotencyKey` do hàng đợi giữ ổn định khi gửi lại.
 */
export async function checkIn(
  _volunteerId: string,
  taskId?: string,
  note?: string,
  idempotencyKey?: string,
): Promise<CheckInResult> {
  if (!taskId) throw new Error('TASK_REQUIRED');
  await requestCheckInReal(taskId, note, idempotencyKey);
  return { pendingApproval: true };
}

/**
 * Kết thúc ca: `POST /task-assignments/{assignmentId}/attendance/check-out`
 * (kèm `If-Match` version của phiên đang mở).
 */
export async function checkOut(volunteerId: string): Promise<CheckInResult> {
  const open = await openSessionReal();
  if (!open) throw new Error('NO_OPEN_SESSION');
  const dto = await requestCheckOutReal(open.assignmentId, open.version);
  const hhmm = (iso?: string | null) =>
    iso
      ? new Date(iso).toLocaleTimeString('vi-VN', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        })
      : undefined;
  return {
    timesheet: {
      id: dto.id,
      volunteerId,
      date: (dto.checkInAt ?? '').slice(0, 10),
      checkIn: hhmm(dto.checkInAt) ?? '--:--',
      ...(dto.checkOutAt ? { checkOut: hhmm(dto.checkOutAt) as string } : {}),
      hours: Math.round((dto.approvedMinutes / 60) * 10) / 10,
      status: dto.checkOutAt ? 'CLOSED' : 'OPEN',
      assignmentId: dto.assignmentId,
      version: dto.version,
    },
    pendingApproval: false,
  };
}

/**
 * Yêu cầu chỉnh giờ công: `POST /attendance/{id}/correction-requests`
 * (BE cần giờ vào/ra đầy đủ + version + lý do).
 */
export async function requestCorrection(ts: Timesheet, note: string): Promise<Timesheet> {
  if (!ts.checkInAt || !ts.checkOutAt || ts.version == null) {
    throw new Error('CORRECTION_DETAILS_MISSING');
  }
  await requestAttendanceCorrectionReal({
    attendanceId: ts.id,
    checkInAt: ts.checkInAt,
    checkOutAt: ts.checkOutAt,
    reason: note,
    version: ts.version,
  });
  return { ...ts, status: 'PENDING_FIX', correctionRequest: note };
}

// ── Thông báo ────────────────────────────────────────────────────────────────
/** Thông báo in-app: `GET /notifications`. */
export async function listNotifications(): Promise<NotificationItem[]> {
  return notificationsReal();
}

export async function markNotificationRead(id: string): Promise<void> {
  await markNotificationReadReal(id);
}

/** P2-6: đăng ký/huỷ token push của điện thoại với NotificationAudit. */
export async function registerDeviceToken(
  token: string,
  platform: 'IOS' | 'ANDROID' | 'WEB',
): Promise<void> {
  await registerDeviceTokenReal(token, platform);
}

export async function revokeDeviceToken(token: string): Promise<void> {
  await revokeDeviceTokenReal(token);
}

export async function markAllNotificationsRead(): Promise<void> {
  await markAllNotificationsReadReal();
}

/** Tuỳ chọn nhận thông báo: `GET/PUT /api/v1/users/me/notification-preferences`. */
export interface NotificationPreferences {
  inAppEnabled: boolean;
  pushEnabled: boolean;
  emailEnabled: boolean;
}

export async function getNotificationPreferences(): Promise<NotificationPreferences> {
  return notificationPreferencesReal();
}

export async function updateNotificationPreferences(
  payload: NotificationPreferences,
): Promise<NotificationPreferences> {
  return updateNotificationPreferencesReal(payload);
}

// ── Điểm ghi nhận ────────────────────────────────────────────────────────────
export interface Recognition {
  totalPoints: number;
  contributions: number;
}

/** Điểm & số đóng góp của mùa đã chọn: `GET /users/me/recognition`. */
export async function getMyRecognition(seasonId?: string): Promise<Recognition> {
  const summary = await myRecognitionReal(seasonId);
  return { totalPoints: summary.totalPoints, contributions: summary.contributions };
}

// ── Đóng góp / quyên góp ─────────────────────────────────────────────────────
/** Các pledge của chính mình trong mùa đã chọn: `GET /users/me/contributions`. */
export async function listMyContributions(seasonId?: string): Promise<MyContribution[]> {
  return myContributionsReal(seasonId);
}

/** Vật tư còn thiếu của mùa đã chọn (gợi ý khi cam kết quyên góp). */
export async function listContributionNeeds(seasonId?: string): Promise<ContributionNeed[]> {
  const id = seasonId ?? (await activeSeasonReal())?.id;
  return id ? contributionNeedsReal(id) : [];
}

/** Một đợt kêu gọi quyên góp vật tư đã phát hành (BE `support-requests` type MATERIAL_DONATION). */
export interface MaterialAppeal {
  id: string;
  workAreaId: string;
  description?: string | null;
  materials: { materialId: string; requiredQuantity: number }[];
}

/**
 * Đợt kêu gọi vật tư ĐÃ PHÁT HÀNH của giáo xứ (03/12/2026): TNV chỉ được cam kết vật tư theo các đợt này,
 * không còn tự chọn "vật tư còn thiếu" — luật BE `PLEDGE_APPEAL_*`.
 */
export async function listMaterialAppeals(seasonId?: string): Promise<MaterialAppeal[]> {
  const rows = await supportRequestsReal(seasonId);
  return rows
    .filter((row) => (row.supportType ?? '').toUpperCase() === 'MATERIAL_DONATION')
    .filter((row) => ['PUBLISHED', 'PARTIALLY_FULFILLED'].includes((row.status ?? '').toUpperCase()))
    .map((row) => ({
      id: row.id,
      workAreaId: row.workAreaId,
      description: row.description ?? null,
      materials: (row.materials ?? [])
        .filter((line) => line.requiredQuantity > 0)
        .map((line) => ({ materialId: line.materialId, requiredQuantity: line.requiredQuantity })),
    }))
    .filter((appeal) => appeal.materials.length > 0);
}

export interface PledgeMaterialInput {
  materialId: string;
  pledgedQuantity: number;
  note?: string;
}

/** Cam kết quyên góp vật tư: `POST /donations/material-pledges` (bắt buộc `supportRequestId`). */
export async function pledgeMaterial(
  workAreaId: string,
  supportRequestId: string,
  items: PledgeMaterialInput[],
  note?: string,
): Promise<MyContribution> {
  return pledgeMaterialReal(workAreaId, supportRequestId, items, note);
}

/** Cam kết quyên góp tiền: `POST /donations/monetary-pledges`. */
export async function pledgeMoney(
  amount: number,
  note?: string,
  workAreaId?: string,
  seasonId?: string,
): Promise<MyContribution> {
  const id = seasonId ?? (await activeSeasonReal())?.id;
  if (!id) throw new Error('NOT_FOUND');
  return pledgeMoneyReal(id, amount, workAreaId, note);
}

export type { FinanceStatementDto, FinanceStatementLineDto } from './real';

/**
 * Quyết toán chi thu ĐÃ CÔNG BỐ của mùa (07/12/2026): TNV đọc được bản giáo xứ công bố.
 * Mùa chưa công bố → `null` (không phải lỗi) để màn hình hiện trạng thái "chưa công bố".
 */
export async function getPublishedFinanceStatement(
  seasonId?: string,
): Promise<import('./real').FinanceStatementDto | null> {
  const id = seasonId ?? (await activeSeasonReal())?.id;
  if (!id) return null;
  return publishedFinanceStatementReal(id);
}

/** Đăng ký cho mượn dụng cụ: `POST /loan-offers`. */export async function offerLoanItem(input: {
  ownerName: string;
  ownerPhone?: string;
  ownerAddress?: string;
  itemName: string;
  quantity: number;
  expectedReturnDate: string;
  description?: string;
  initialCondition?: string;
  workAreaId?: string;
  seasonId?: string;
}): Promise<void> {
  const id = input.seasonId ?? (await activeSeasonReal())?.id;
  if (!id) throw new Error('NOT_FOUND');
  const { seasonId: _ignored, ...rest } = input;
  await offerLoanReal({ ...rest, seasonId: id });
}

// ── Mua khẩn cấp khi đang làm việc (Resource) ──────────────────────────────
// TNV không còn "việc đi mua": thiếu số lượng lớn → MO gửi yêu cầu bổ sung cho
// Ban phụ trách. Chỉ khi đang thực hiện nhiệm vụ mà thiếu vật tư khẩn cấp, TNV mới
// tự mua — bắt buộc có hoá đơn và tổng tiền < 500.000đ (BE chặn `EMERGENCY_PURCHASE_LIMIT`).
export type { EmergencyPurchaseReceiptDto, TaskStartEligibilityDto };

/** Ngưỡng mua khẩn cấp của TNV (đồng). Phải khớp `SelfPurchaseReceipt.EmergencyPurchaseLimit`. */
export const EMERGENCY_PURCHASE_LIMIT = 500_000;

/** Điều kiện bắt đầu việc: `GET /tasks/{taskId}/start-eligibility`. */
export async function getTaskStartEligibility(taskId: string): Promise<TaskStartEligibilityDto> {
  return taskStartEligibilityReal(taskId);
}

export interface EmergencyPurchaseInput {
  taskId: string;
  buyerName: string;
  supplierName?: string;
  purchaseDate?: string;
  items: { materialId: string; quantity: number; unitPrice: number }[];
  /** File hoá đơn đã upload bằng `uploadEmergencyReceipt` (BE: `invoices: [{id}]`). */
  receiptFileIds: string[];
  note?: string;
}

/** Ghi nhận mua khẩn cấp: `POST /tasks/{taskId}/emergency-purchases`. */
export async function recordEmergencyPurchase(
  input: EmergencyPurchaseInput,
): Promise<EmergencyPurchaseReceiptDto> {
  return recordEmergencyPurchaseReal(input);
}

/** Upload 1 ảnh hoá đơn mua khẩn cấp (purpose `PURCHASE_RECEIPT`) → `fileId`. */
export async function uploadEmergencyReceipt(uri: string): Promise<string> {
  return uploadFileToStorage(uri, 'PurchaseReceipt');
}

// ── Hàng đợi gửi lại khi mất mạng (outbox) ──────────────────────────────────
// Hooks gọi 2 hàm dưới khi request lỗi `status === 0` (không kết nối được BE).

/** Lưu đơn vào ca vào hàng đợi (kèm Idempotency-Key cố định để gửi lại không trùng). */
export async function queueCheckIn(taskId: string, note?: string): Promise<void> {
  await enqueueOutbox({
    kind: 'CHECK_IN',
    taskId,
    note: note ?? '',
    idempotencyKey: newIdempotencyKey(),
  });
}

/** Lưu bài gửi duyệt (ghi chú + URI ảnh cục bộ) vào hàng đợi. */
export async function queueReviewSubmission(
  taskId: string,
  note: string,
  photoUris: string[],
): Promise<void> {
  await enqueueOutbox({ kind: 'SUBMIT_REVIEW', taskId, note, photoUris });
}

/** Gửi lại một mục trong hàng đợi (dùng bởi `flushOutbox`) — ném lỗi để outbox quyết định giữ/bỏ. */
async function sendOutboxItem(item: OutboxItem): Promise<void> {
  if (item.kind === 'CHECK_IN') {
    await checkIn('', item.taskId, item.note || undefined, item.idempotencyKey);
    return;
  }
  await submitReview(item.taskId, item.note, item.photoUris ?? []);
}

setOutboxSender(sendOutboxItem);
