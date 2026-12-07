// React Query hooks cho mobile — đồng bộ pattern với webapp (queryKey + invalidate).
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cancelAttendanceRequest,
  cancelRegistration,
  areaTasks,
  checkIn,
  checkOut,
  getMyRecognition,
  getMyReg,
  getNotificationPreferences,
  getPublishedFinanceStatement,
  getTask,
  listAreas,
  listCommunities,
  listContributionNeeds,
  listMaterials,
  listMyAttendanceRequests,
  listMyContributions,
  listMyRegs,
  listMyTasks,
  listMyTimesheets,
  listNotifications,
  listOpenTasks,
  listSkills,
  listTaskProgress,
  markAllNotificationsRead,
  markNotificationRead,
  getTaskStartEligibility,
  listTaskAllocations,
  listTaskMaterialReports,
  submitMaterialReport,
  queueCheckIn,
  queueReviewSubmission,
  recordEmergencyPurchase,
  offerLoanItem,
  pledgeMaterial,
  pledgeMoney,
  listMaterialAppeals,
  registerForTask,
  requestCorrection,
  respondAssignment,
  submitProgress,
  submitReview,
  updateNotificationPreferences,
  updateUser,
} from '../api';
import type {
  EmergencyPurchaseInput,
  PledgeMaterialInput,
  ProfilePatch,
  SubmitMaterialReportLine,
} from '../api';
import { ApiError } from './client';
import { subscribeOutbox, type OutboxItem } from '../lib/outbox';
import type { Timesheet } from '../types';

export const keys = {
  tasks: (volunteerId: string, seasonId = '') => ['tasks', volunteerId, seasonId] as const,
  openTasks: (volunteerId: string, seasonId = '') => ['openTasks', volunteerId, seasonId] as const,
  task: (id: string) => ['task', id] as const,
  myRegs: (volunteerId: string) => ['myRegs', volunteerId] as const,
  myReg: (taskId: string, volunteerId: string) => ['myReg', taskId, volunteerId] as const,
  timesheets: (volunteerId: string, seasonId = '') => ['timesheets', volunteerId, seasonId] as const,
  attendanceRequests: (volunteerId: string) => ['attendanceRequests', volunteerId] as const,
  areas: ['areas'] as const,
  areaTasks: (areaId: string) => ['areaTasks', areaId] as const,
  materials: ['materials'] as const,
  skills: ['skills'] as const,
  notifications: ['notifications'] as const,
  notificationPreferences: ['notification-preferences'] as const,
  recognition: (volunteerId: string, seasonId = '') => ['recognition', volunteerId, seasonId] as const,
  contributions: (volunteerId: string, seasonId = '') => ['contributions', volunteerId, seasonId] as const,
  contributionNeeds: ['contributionNeeds'] as const,
  materialAppeals: ['materialAppeals'] as const,
  communities: ['communities'] as const,
  financeStatement: (seasonId = '') => ['finance-statement', seasonId] as const,
  taskAllocations: (taskId: string) => ['task-allocations', taskId] as const,
  taskMaterialReports: (taskId: string) => ['material-reports', taskId] as const,
};

export const useCommunities = () =>
  useQuery({ queryKey: keys.communities, queryFn: listCommunities });

/** Khu vực của mùa đã chọn (mặc định: mùa đang làm việc). */
export const useAreas = (seasonId = '') =>
  useQuery({
    queryKey: [...keys.areas, seasonId] as const,
    queryFn: () => listAreas(seasonId || undefined),
    enabled: Boolean(seasonId),
  });

export const useAreaTasks = (areaId: string) =>
  useQuery({
    queryKey: keys.areaTasks(areaId),
    queryFn: () => areaTasks(areaId),
    enabled: Boolean(areaId),
  });

export const useTaskMaterials = () =>
  useQuery({ queryKey: keys.materials, queryFn: listMaterials });

/** Danh mục kỹ năng BE (kèm id) — dùng cho màn chỉnh sửa hồ sơ. */
export const useSkills = () => useQuery({ queryKey: keys.skills, queryFn: listSkills });

export const useNotifications = () =>
  useQuery({ queryKey: keys.notifications, queryFn: listNotifications });

/** Tuỳ chọn nhận thông báo (in-app / push / email) — BE `users/me/notification-preferences`. */
export const useNotificationPreferences = () =>
  useQuery({
    queryKey: keys.notificationPreferences,
    queryFn: getNotificationPreferences,
    staleTime: 0,
  });

export function useUpdateNotificationPreferences() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: updateNotificationPreferences,
    onSuccess: (next) => {
      qc.setQueryData(keys.notificationPreferences, next);
    },
  });
}

export const useMyRecognition = (volunteerId: string, seasonId = '') =>
  useQuery({
    queryKey: keys.recognition(volunteerId, seasonId),
    queryFn: () => getMyRecognition(seasonId || undefined),
    enabled: Boolean(volunteerId) && Boolean(seasonId),
  });

export const useMyContributions = (volunteerId: string, seasonId = '') =>
  useQuery({
    queryKey: keys.contributions(volunteerId, seasonId),
    queryFn: () => listMyContributions(seasonId || undefined),
    enabled: Boolean(volunteerId) && Boolean(seasonId),
  });

export const useContributionNeeds = (seasonId = '') =>
  useQuery({
    queryKey: [...keys.contributionNeeds, seasonId] as const,
    queryFn: () => listContributionNeeds(seasonId || undefined),
    enabled: Boolean(seasonId),
  });

/** Quyết toán mùa đã công bố (null = mùa chưa công bố) — mọi thành viên đọc được. */
export const usePublishedFinanceStatement = (seasonId = '') =>
  useQuery({
    queryKey: keys.financeStatement(seasonId),
    queryFn: () => getPublishedFinanceStatement(seasonId || undefined),
    enabled: Boolean(seasonId),
    retry: false,
  });

/**
 * Điều kiện bắt đầu việc (12/11/2026): tới giờ bắt đầu, đủ thành viên nhận việc, đã cấp đủ vật tư.
 * `staleTime: 0` vì trưởng khu / trưởng ban vật tư thay đổi dữ liệu liên tục trong lúc chuẩn bị.
 */
export const useTaskStartEligibility = (taskId?: string) =>
  useQuery({
    queryKey: ['tasks', 'start-eligibility', taskId ?? ''] as const,
    queryFn: () => getTaskStartEligibility(taskId ?? ''),
    enabled: Boolean(taskId),
    staleTime: 0,
  });

/** Ghi nhận mua khẩn cấp (chỉ khi đang làm nhiệm vụ, < 500.000đ) → làm mới chi tiết việc. */
export function useRecordEmergencyPurchase(taskId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: EmergencyPurchaseInput) => recordEmergencyPurchase(input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.task(taskId) });
      void qc.invalidateQueries({ queryKey: ['tasks'] });
    },
  });
}

export const useMyTasks = (volunteerId: string, seasonId = '') =>
  useQuery({
    queryKey: keys.tasks(volunteerId, seasonId),
    queryFn: () => listMyTasks(volunteerId, seasonId || undefined),
    enabled: Boolean(volunteerId) && Boolean(seasonId),
    // Trạng thái việc đổi từ phía leader (phát hành/duyệt check-in) → luôn làm mới
    // khi mở lại màn hình thay vì dùng cache 30s.
    staleTime: 0,
  });

export const useOpenTasks = (volunteerId: string, communityId?: string, seasonId = '') =>
  useQuery({
    queryKey: [...keys.openTasks(volunteerId, seasonId), communityId ?? ''] as const,
    queryFn: () => listOpenTasks(volunteerId, communityId, seasonId || undefined),
    enabled: Boolean(volunteerId) && Boolean(seasonId),
    staleTime: 0,
  });

export const useTask = (id: string) =>
  useQuery({
    queryKey: keys.task(id),
    queryFn: () => getTask(id),
    enabled: Boolean(id),
    staleTime: 0,
  });

/** Lịch sử tiến độ/nghiệm thu của task (BE `GET /tasks/{id}/progress`). */
export const useTaskProgress = (id: string) =>
  useQuery({
    queryKey: [...keys.task(id), 'progress'] as const,
    queryFn: () => listTaskProgress(id),
    enabled: Boolean(id),
  });

export const useMyRegs = (volunteerId: string) =>
  useQuery({
    queryKey: keys.myRegs(volunteerId),
    queryFn: () => listMyRegs(volunteerId),
    enabled: Boolean(volunteerId),
  });

export const useMyReg = (taskId: string, volunteerId: string) =>
  useQuery({
    queryKey: keys.myReg(taskId, volunteerId),
    queryFn: () => getMyReg(taskId, volunteerId),
    enabled: Boolean(taskId) && Boolean(volunteerId),
  });

export const useMyTimesheets = (volunteerId: string, seasonId = '') => useQuery({
    queryKey: keys.timesheets(volunteerId, seasonId),
    queryFn: () => listMyTimesheets(volunteerId, seasonId || undefined),
    enabled: Boolean(volunteerId) && Boolean(seasonId),
    staleTime: 0,
  });

/**
 * Đơn vào ca đang chờ duyệt của chính TNV (`GET /users/me/attendance-requests`).
 * Dùng để nhiệm vụ hiển thị "chờ trưởng khu duyệt" thay vì mãi là "Chưa bắt đầu".
 */
export const useMyAttendanceRequests = (volunteerId: string) =>
  useQuery({
    queryKey: keys.attendanceRequests(volunteerId),
    queryFn: () => listMyAttendanceRequests('PENDING'),
    enabled: Boolean(volunteerId),
    staleTime: 0,
  });

/**
 * F-21: lịch sử đơn vào ca của chính TNV (mọi trạng thái) — để hiện rõ
 * "chờ duyệt / đã duyệt (số phút) / bị từ chối (lý do)".
 */
export const useMyAttendanceHistory = (volunteerId: string) =>
  useQuery({
    queryKey: [...keys.attendanceRequests(volunteerId), 'history'] as const,
    queryFn: () => listMyAttendanceRequests(),
    enabled: Boolean(volunteerId),
    staleTime: 0,
  });

// Sau mọi mutation phân công/nộp duyệt: làm mới nhiệm vụ + thông báo.
function invalidateTaskData(qc: ReturnType<typeof useQueryClient>, volunteerId: string) {
  void qc.invalidateQueries({ queryKey: keys.tasks(volunteerId) });
  void qc.invalidateQueries({ queryKey: keys.openTasks(volunteerId) });
  void qc.invalidateQueries({ queryKey: keys.myRegs(volunteerId) });
}

export interface RespondArgs {
  taskId: string;
  status: 'ACCEPTED' | 'DECLINED';
  note?: string;
}

export function useRespondAssignment(volunteerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ taskId, status, note }: RespondArgs) =>
      respondAssignment(taskId, volunteerId, status, note),
    onSuccess: (_data, vars) => {
      invalidateTaskData(qc, volunteerId);
      void qc.invalidateQueries({ queryKey: keys.task(vars.taskId) });
    },
  });
}

// ── Đăng ký tình nguyện ─────────────────────────────────────────────────────
export interface RegisterArgs {
  taskId: string;
  note?: string;
}

export function useRegisterForTask(volunteerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ taskId, note }: RegisterArgs) => registerForTask(taskId, volunteerId, note),
    onSuccess: (_data, vars) => {
      invalidateTaskData(qc, volunteerId);
      void qc.invalidateQueries({ queryKey: keys.myReg(vars.taskId, volunteerId) });
      void qc.invalidateQueries({ queryKey: keys.task(vars.taskId) });
    },
  });
}

export function useCancelRegistration(volunteerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (regId: string) => cancelRegistration(regId),
    onSuccess: () => invalidateTaskData(qc, volunteerId),
  });
}

export interface SubmitReviewArgs {
  note: string;
  photoUris: string[];
}

export interface SubmitReviewResult {
  /** Đã lưu vào hàng đợi vì mất mạng — sẽ tự gửi lại khi có kết nối. */
  queued: boolean;
}

export function useSubmitReview(volunteerId: string, taskId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ note, photoUris }: SubmitReviewArgs): Promise<SubmitReviewResult> => {
      try {
        await submitReview(taskId, note, photoUris);
        return { queued: false };
      } catch (error) {
        // Mất kết nối → giữ bài nộp lại, gửi khi có mạng (ảnh là URI cục bộ nên vẫn đọc được).
        if (!(error instanceof ApiError) || !error.offline) throw error;
        await queueReviewSubmission(taskId, note, photoUris);
        return { queued: true };
      }
    },
    onSuccess: (result) => {
      if (result.queued) return;
      void qc.invalidateQueries({ queryKey: keys.task(taskId) });
      invalidateTaskData(qc, volunteerId);
    },
  });
}

export interface SubmitProgressArgs {
  /** 1–99 %: cập nhật từng phần, không đổi trạng thái việc. */
  percent: number;
  note?: string;
  photoUris?: string[];
}

/** Cập nhật tiến độ từng phần — `POST /tasks/{taskId}/progress` (02/12/2026). */
export function useSubmitProgress(volunteerId: string, taskId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ percent, note, photoUris }: SubmitProgressArgs) =>
      submitProgress(taskId, percent, note, photoUris ?? []),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [...keys.task(taskId), 'progress'] });
      void qc.invalidateQueries({ queryKey: keys.task(taskId) });
    },
  });
}

// ── Báo cáo vật tư sau khi làm xong (03/12/2026) ────────────────────────────
/** Vật tư đã cấp cho việc — dựng form báo cáo dư/hỏng/mất. */
export const useTaskAllocations = (taskId: string, enabled = true) =>
  useQuery({
    queryKey: keys.taskAllocations(taskId),
    queryFn: () => listTaskAllocations(taskId),
    enabled: Boolean(taskId) && enabled,
  });

/** Báo cáo vật tư đã nộp của việc (mới nhất trước). */
export const useTaskMaterialReports = (taskId: string, enabled = true) =>
  useQuery({
    queryKey: keys.taskMaterialReports(taskId),
    queryFn: () => listTaskMaterialReports(taskId),
    enabled: Boolean(taskId) && enabled,
  });

export interface SubmitMaterialReportArgs {
  items: SubmitMaterialReportLine[];
  note?: string | null;
}

/** Nộp báo cáo vật tư — `POST /tasks/{taskId}/material-reports`. */
export function useSubmitMaterialReport(volunteerId: string, taskId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ items, note }: SubmitMaterialReportArgs) =>
      submitMaterialReport(taskId, items, note),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.taskMaterialReports(taskId) });
      void qc.invalidateQueries({ queryKey: keys.taskAllocations(taskId) });
      void qc.invalidateQueries({ queryKey: keys.task(taskId) });
      invalidateTaskData(qc, volunteerId);
    },
  });
}

export interface CheckInArgs {
  /** Việc muốn vào ca — BE cần để tra `assignmentId` (`GET /users/me/assignments`). */
  taskId?: string;
  note?: string;
}

export function useCancelAttendanceRequest(volunteerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ requestId, version }: { requestId: string; version: number }) =>
      cancelAttendanceRequest(requestId, version),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.attendanceRequests(volunteerId) });
      void qc.invalidateQueries({ queryKey: keys.timesheets(volunteerId) });
      invalidateTaskData(qc, volunteerId);
    },
  });
}

export function useCheckIn(volunteerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (args: CheckInArgs = {}) => {
      try {
        return await checkIn(volunteerId, args.taskId, args.note);
      } catch (error) {
        // Mất kết nối (công trình sóng yếu) → xếp hàng thay vì bắt TNV bấm lại.
        if (!(error instanceof ApiError) || !error.offline || !args.taskId) throw error;
        await queueCheckIn(args.taskId, args.note);
        return { pendingApproval: true, queued: true };
      }
    },
    onSuccess: (_result, vars) => {
      void qc.invalidateQueries({ queryKey: keys.timesheets(volunteerId) });
      void qc.invalidateQueries({ queryKey: keys.attendanceRequests(volunteerId) });
      // Việc có thể chuyển IN_PROGRESS sau khi trưởng khu duyệt → làm mới danh sách.
      invalidateTaskData(qc, volunteerId);
      if (vars?.taskId) void qc.invalidateQueries({ queryKey: keys.task(vars.taskId) });
    },
  });
}

export function useCheckOut(volunteerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => checkOut(volunteerId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.timesheets(volunteerId) });
      void qc.invalidateQueries({ queryKey: keys.attendanceRequests(volunteerId) });
      invalidateTaskData(qc, volunteerId);
    },
  });
}

export function useRequestCorrection(volunteerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ timesheet, note }: { timesheet: Timesheet; note: string }) =>
      requestCorrection(timesheet, note),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.timesheets(volunteerId) });
    },
  });
}

export function useUpdateProfile(volunteerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: ProfilePatch) => updateUser(volunteerId, patch),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.skills });
      void qc.invalidateQueries({ queryKey: keys.recognition(volunteerId) });
    },
  });
}

// ── Thông báo ───────────────────────────────────────────────────────────────
export function useMarkNotificationRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => markNotificationRead(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.notifications }),
  });
}

export function useMarkAllNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => markAllNotificationsRead(),
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.notifications }),
  });
}

// ── Hàng đợi gửi lại (mất mạng) ─────────────────────────────────────────────
/**
 * Danh sách thao tác đang chờ gửi lại (đơn vào ca, bài nộp duyệt). Màn chi tiết
 * nhiệm vụ dùng để báo "đang chờ gửi" thay vì im lặng như đã xong.
 */
export function useOutboxItems(): OutboxItem[] {
  const [items, setItems] = useState<OutboxItem[]>([]);
  useEffect(() => subscribeOutbox(setItems), []);
  return items;
}

// ── Quyên góp / cho mượn ────────────────────────────────────────────────────
export interface PledgeMaterialArgs {
  workAreaId: string;
  /** Đợt kêu gọi vật tư đã phát hành của MO — BE bắt buộc (luật 03/12/2026). */
  supportRequestId: string;
  items: PledgeMaterialInput[];
  note?: string;
}

/** Đợt kêu gọi vật tư đã phát hành để TNV chọn khi cam kết (theo mùa đã chọn). */
export const useMaterialAppeals = (seasonId = '') =>
  useQuery({
    queryKey: [...keys.materialAppeals, seasonId] as const,
    queryFn: () => listMaterialAppeals(seasonId || undefined),
    enabled: Boolean(seasonId),
  });

export function usePledgeMaterial(volunteerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ workAreaId, supportRequestId, items, note }: PledgeMaterialArgs) =>
      pledgeMaterial(workAreaId, supportRequestId, items, note),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.contributions(volunteerId) });
      void qc.invalidateQueries({ queryKey: keys.contributionNeeds });
      void qc.invalidateQueries({ queryKey: keys.materialAppeals });
      void qc.invalidateQueries({ queryKey: keys.recognition(volunteerId) });
    },
  });
}

export interface PledgeMoneyArgs {
  amount: number;
  note?: string;
  workAreaId?: string;
  seasonId?: string;
}

export function usePledgeMoney(volunteerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ amount, note, workAreaId, seasonId }: PledgeMoneyArgs) =>
      pledgeMoney(amount, note, workAreaId, seasonId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.contributions(volunteerId) });
      void qc.invalidateQueries({ queryKey: keys.recognition(volunteerId) });
    },
  });
}

export function useOfferLoan() {
  return useMutation({ mutationFn: offerLoanItem });
}
