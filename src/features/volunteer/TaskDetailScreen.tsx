// Chi tiết nhiệm vụ (TNV): info + tiêu chí hoàn thành + kỹ năng + vật tư,
// và hành động theo trạng thái phân công của chính TNV (nhận/từ chối/cập nhật tiến độ/gửi duyệt).
import { useState } from 'react';
import { Modal, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';
import { Screen } from '../../components/Screen';
import { AppText } from '../../components/AppText';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { PhotoGallery, PhotoPicker } from '../../components/PhotoPicker';
import { StatusTag } from '../../components/StatusTag';
import { useToast } from '../../components/Toast';
import { useAuth } from '../../auth/AuthContext';
import { isRealApiActive, myAssignmentStatus, ApiError } from '../../api';
import type { SubmitMaterialReportLine } from '../../api';
import {
  useAreas,
  useCancelAttendanceRequest,
  useCheckIn,
  useCheckOut,
  useMyAttendanceRequests,
  useMyTimesheets,
  useOutboxItems,
  useRespondAssignment,
  useSubmitMaterialReport,
  useSubmitProgress,
  useSubmitReview,
  useTask,
  useTaskAllocations,
  useTaskMaterialReports,
  useTaskMaterials,
  useTaskProgress,
  useTaskStartEligibility,
} from '../../api/hooks';
import { useRefreshControl } from '../../lib/useRefreshControl';
import { round1 } from '../../lib/format';
import { useSeason } from '../season/SeasonContext';
import { colors, radius, spacing } from '../../theme/tokens';
import type { TasksStackParamList } from '../../navigation/types';

type DetailRoute = RouteProp<TasksStackParamList, 'TaskDetail'>;
type DetailNav = NativeStackNavigationProp<TasksStackParamList, 'TaskDetail'>;

export function TaskDetailScreen() {
  const { t } = useTranslation();
  const toast = useToast();
  const { user } = useAuth();
  const { params } = useRoute<DetailRoute>();
  const navigation = useNavigation<DetailNav>();
  const volunteerId = user?.id ?? '';
  const { seasonId } = useSeason();

  const taskQuery = useTask(params.taskId);
  const { data: task, isPending, isError } = taskQuery;
  const areasQuery = useAreas(seasonId);
  const { data: areas = [] } = areasQuery;
  const { data: materials = [] } = useTaskMaterials();
  const timesheetsQuery = useMyTimesheets(volunteerId, seasonId);
  const { data: timesheets = [] } = timesheetsQuery;
  const requestsQuery = useMyAttendanceRequests(volunteerId);
  const { data: attendanceRequests = [] } = requestsQuery;
  const respond = useRespondAssignment(volunteerId);
  const submitReview = useSubmitReview(volunteerId, params.taskId);
  const submitProgress = useSubmitProgress(volunteerId, params.taskId);
  const checkIn = useCheckIn(volunteerId);
  const checkOut = useCheckOut(volunteerId);
  const cancelRequest = useCancelAttendanceRequest(volunteerId);
  const { data: progress = [] } = useTaskProgress(params.taskId);
  // Báo cáo vật tư sau khi việc xong (03/12/2026): BE nhận khi việc đã COMPLETED
  // (hoặc CANCELLED còn phiếu cấp phát), VÀ với việc THU DỌN thì nhận ngay khi đang chờ nghiệm thu
  // (SUBMITTED — `dismantleInReview` bên Resource) vì chính báo cáo đó là điều kiện để duyệt xong.
  // 06/12/2026 (BUG): trước đây chỉ bật cho COMPLETED/CANCELLED nên việc thu dọn đang SUBMITTED
  // không có chỗ nộp báo cáo → nút nghiệm thu bị khoá vĩnh viễn.
  const dismantleInReview = task?.taskType === 'DISMANTLE' && task?.backendStatus === 'SUBMITTED';
  const materialStepActive =
    task?.backendStatus === 'COMPLETED' || task?.backendStatus === 'CANCELLED' || dismantleInReview;
  const allocationsQuery = useTaskAllocations(params.taskId, Boolean(materialStepActive));
  const { data: taskAllocations = [] } = allocationsQuery;
  const reportsQuery = useTaskMaterialReports(params.taskId, Boolean(materialStepActive));
  const { data: materialReports = [] } = reportsQuery;
  const submitMaterialReport = useSubmitMaterialReport(volunteerId, params.taskId);
  // Thao tác bị kẹt vì mất mạng (đơn vào ca / bài nộp duyệt) → hiện nhắc "đang chờ gửi".
  const outbox = useOutboxItems().filter((item) => item.taskId === params.taskId);
  // Điều kiện bắt đầu việc: tới giờ bắt đầu / đủ thành viên / đã cấp đủ vật tư (12/11/2026).
  const {
    data: startEligibility,
    isPending: eligibilityPending,
    isError: eligibilityError,
    error: eligibilityFailure,
    refetch: refetchEligibility,
  } = useTaskStartEligibility(params.taskId);
  const refresh = useRefreshControl([
    taskQuery.refetch,
    areasQuery.refetch,
    timesheetsQuery.refetch,
    requestsQuery.refetch,
  ]);
  // BE không trả assignment trong TaskDto nhưng `/users/me/tasks` chỉ chứa task
  // TNV đã được phân công → ở chế độ thật coi trạng thái là ACCEPTED.
  // (Màn "task đang tuyển" dùng OpenTaskDetailScreen, không đi qua đây.)
  const realMode = isRealApiActive();

  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);
  const [photoError, setPhotoError] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // Cập nhật tiến độ từng phần (02/12/2026): % + ghi chú + ảnh tuỳ chọn.
  const [progressing, setProgressing] = useState(false);
  const [progressPercent, setProgressPercent] = useState(50);
  const [progressNote, setProgressNote] = useState('');
  const [progressPhotos, setProgressPhotos] = useState<string[]>([]);
  const [progressError, setProgressError] = useState<string | null>(null);
  // Báo cáo vật tư: mỗi dòng cấp phát khai số còn dư / hỏng / mất.
  const [reporting, setReporting] = useState(false);
  const [reportQuantities, setReportQuantities] = useState<
    Record<string, { remaining: string; damaged: string; lost: string }>
  >({});
  const [reportNote, setReportNote] = useState('');
  const [reportError, setReportError] = useState<string | null>(null);

  if (isPending) {
    return (
      <Screen>
        <View style={styles.center}>
          <AppText variant="sub">{t('common.loading')}</AppText>
        </View>
      </Screen>
    );
  }

  // BE trả 403/404 khi nhiệm vụ ngoài phạm vi của TNV → báo lỗi thay vì treo.
  if (isError || !task) {
    return (
      <Screen>
        <View style={styles.center}>
          <AppText variant="sub">{t('common.error')}</AppText>
        </View>
      </Screen>
    );
  }

  const area = areas.find((a) => a.id === task.areaId);
  const myStatus = myAssignmentStatus(task, volunteerId);
  // Việc ĐI MUA không có công trình để xem 3D, không cần vào ca/check-in và không nộp tiến độ:
  // việc tự COMPLETED khi trưởng ban vật tư xác nhận giao hàng (BE `task.purchase-task` reconcile).
  const isPurchase = task.taskType === 'PURCHASE';
  // Trưởng nhóm nhiệm vụ: BE trả `teamLeaderAssignmentId`; so với assignment của chính TNV.
  const hasTeamLeader = Boolean(task.teamLeaderAssignmentId);
  const isTeamLeader = Boolean(
    hasTeamLeader &&
      task.assignments?.some(
        (row) =>
          row.volunteerId === volunteerId &&
          row.assignmentId === task.teamLeaderAssignmentId,
      ),
  );
  const taskMaterials = materials.filter((m) => task.materialIds.includes(m.id));

  const onAccept = async () => {
    try {
      await respond.mutateAsync({ taskId: task.id, status: 'ACCEPTED' });
      toast(t('tasks.accepted', { name: task.title }));
    } catch (error) {
      toast(error instanceof ApiError ? error.message : t('common.error'), 'alert');
    }
  };

  const onDecline = async () => {
    if (!reason.trim()) return setReasonError(true);
    try {
      await respond.mutateAsync({ taskId: task.id, status: 'DECLINED', note: reason.trim() });
      setDeclining(false);
      setReason('');
      toast(t('tasks.declined', { name: task.title }));
    } catch (error) {
      toast(error instanceof ApiError ? error.message : t('common.error'), 'alert');
    }
  };

  const onSubmitReview = async () => {
    if (!note.trim()) return setNoteError(true);
    if (photos.length === 0) return setPhotoError(true);
    setSubmitError(null);
    try {
      const result = await submitReview.mutateAsync({ note: note.trim(), photoUris: photos });
      setReviewing(false);
      setNote('');
      setPhotos([]);
      // Mất mạng → đã lưu trên máy, outbox tự gửi lại khi có kết nối.
      toast(result.queued ? t('tasks.reviewQueued') : t('tasks.reviewSubmitted', { name: task.title }));
    } catch (error) {
      // Không im lặng: hiện lỗi ngay trong modal (toast có thể bị modal che).
      const raw = error instanceof ApiError ? error.message : '';
      const offline = error instanceof ApiError && error.status === 0;
      const friendly = offline
        ? t('tasks.submitUnsynced')
        : /EVIDENCE_UPLOAD|UPLOAD_SIZE/i.test(raw)
          ? t('tasks.evidenceUploadFailed')
          : raw || t('common.error');
      setSubmitError(friendly);
      toast(friendly, 'alert');
    }
  };

  const openReview = () => {
    setNoteError(false);
    setPhotoError(false);
    setSubmitError(null);
    setReviewing(true);
  };

  const openProgress = () => {
    const last = progress.find((entry) => !entry.isSubmission)?.percent ?? 0;
    const next = Math.min(90, Math.max(10, Math.round((last + 10) / 10) * 10));
    setProgressPercent(next);
    setProgressNote('');
    setProgressPhotos([]);
    setProgressError(null);
    setProgressing(true);
  };

  const onSubmitProgress = async () => {
    setProgressError(null);
    try {
      await submitProgress.mutateAsync({
        percent: progressPercent,
        note: progressNote.trim() || undefined,
        photoUris: progressPhotos,
      });
      setProgressing(false);
      toast(t('tasks.progressSubmitted', { percent: progressPercent }));
    } catch (error) {
      const raw = error instanceof ApiError ? error.message : '';
      const friendly = /TASK_PROGRESS_PERCENT_INVALID/i.test(raw)
        ? t('errors.TASK_PROGRESS_PERCENT_INVALID')
        : /EVIDENCE_UPLOAD|UPLOAD_SIZE/i.test(raw)
          ? t('tasks.evidenceUploadFailed')
          : raw || t('common.error');
      setProgressError(friendly);
    }
  };

  // Vào ca: BE tạo đơn PENDING chờ trưởng khu duyệt (việc chỉ IN_PROGRESS sau khi duyệt).
  const openSession = timesheets.find((ts) => ts.status === 'OPEN');
  const myAssignmentId = task.assignments?.find((row) => row.volunteerId === volunteerId)?.assignmentId;
  const pendingRequest = attendanceRequests.find(
    (row) => row.assignmentId === myAssignmentId,
  );
  const canStartWork =
    !isPurchase &&
    myStatus === 'ACCEPTED' &&
    (task.backendStatus === 'NOT_STARTED' || task.backendStatus === 'IN_PROGRESS');
  // Chưa đủ điều kiện (giờ bắt đầu / thành viên / vật tư) → không cho bấm vào ca.
  // 26/11/2026: khi việc ĐÃ IN_PROGRESS thì điều kiện bắt đầu không còn ý nghĩa (BE trả blocker
  // TASK_INVALID_STATE cho mọi task đã chạy) → bỏ qua, nếu không TNV không bao giờ vào ca được.
  const taskAlreadyRunning = task.backendStatus === 'IN_PROGRESS';
  const startBlockers = taskAlreadyRunning ? [] : (startEligibility?.blockers ?? []);
  // 403 = tài khoản này không được đọc điều kiện (BE chỉ cho trưởng khu / người có assignment).
  // Đây là thông tin tham khảo, KHÔNG được chặn vào ca.
  const eligibilityForbidden = eligibilityError && eligibilityFailure instanceof ApiError && eligibilityFailure.status === 403;
  // M-01: không tải được điều kiện (lỗi khác / đang tải) → KHÔNG tự mở khoá check-in.
  const eligibilityUnknown = !taskAlreadyRunning && !eligibilityForbidden && Boolean(eligibilityError) && !startEligibility;
  const eligibilityUnverified =
    !taskAlreadyRunning && !eligibilityForbidden && (eligibilityError || eligibilityPending) && !startEligibility;
  const startBlocked = startBlockers.length > 0 || eligibilityUnverified;

  const onCancelRequest = async () => {
    if (!pendingRequest) return;
    try {
      await cancelRequest.mutateAsync({
        requestId: pendingRequest.id,
        version: pendingRequest.version,
      });
      toast(t('tasks.checkInCancelled'));
    } catch (error) {
      toast(error instanceof ApiError ? error.message : t('common.error'), 'alert');
    }
  };

  const onCheckIn = async () => {
    try {
      const result = await checkIn.mutateAsync({ taskId: task.id });
      toast(
        result.queued
          ? t('tasks.checkInQueued')
          : result.pendingApproval
            ? t('tasks.checkInPending')
            : t('timesheets.checkedIn', { time: result.timesheet?.checkIn ?? '' }),
      );
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        // 409 ATTENDANCE_ALREADY_OPEN = đã có đơn chờ duyệt hoặc phiên đang mở.
        toast(t('tasks.checkInAlready'), 'alert');
        return;
      }
      toast(error instanceof ApiError ? error.message : t('common.error'), 'alert');
    }
  };

  const onCheckOut = async () => {
    try {
      const result = await checkOut.mutateAsync();
      toast(t('timesheets.checkedOut', { time: result.timesheet?.checkOut ?? '' }));
    } catch (error) {
      toast(error instanceof ApiError ? error.message : t('common.error'), 'alert');
    }
  };

  const canSubmitReview =
    !isPurchase &&
    myStatus === 'ACCEPTED' &&
    (task.status === 'DOING' || task.status === 'REVISE') &&
    (!hasTeamLeader || isTeamLeader);

  // Cập nhật tiến độ từng phần: chỉ khi việc đang chạy và TNV là người gửi tiến độ
  // (trưởng nhóm nếu có, ngược lại mọi thành viên đã nhận việc).
  const canReportProgress =
    !isPurchase &&
    myStatus === 'ACCEPTED' &&
    (task.status === 'DOING' || task.status === 'REVISE' || task.backendStatus === 'IN_PROGRESS') &&
    (!hasTeamLeader || isTeamLeader);
  const lastProgress = progress.find((entry) => !entry.isSubmission);

  // Báo cáo vật tư (sau khi việc COMPLETED/CANCELLED — hoặc việc thu dọn đang chờ nghiệm thu):
  // TNV của việc, ưu tiên trưởng nhóm.
  const latestMaterialReport = materialReports[0];
  const materialReportOpen =
    !latestMaterialReport || latestMaterialReport.status === 'REVISION_REQUIRED';
  const canReportMaterial =
    myStatus === 'ACCEPTED' &&
    (!hasTeamLeader || isTeamLeader) &&
    (task.backendStatus === 'COMPLETED' ||
      (task.backendStatus === 'CANCELLED' && taskAllocations.length > 0) ||
      dismantleInReview) &&
    materialReportOpen;
  const allocationLines = taskAllocations.flatMap((allocation) =>
    allocation.items.map((item) => ({ ...item, allocationId: allocation.id })),
  );
  // Việc thu dọn không được cấp vật tư vẫn phải gửi báo cáo rỗng (BE allowEmpty).
  const allowsEmptyReport = task.taskType === 'DISMANTLE';

  // 08/12/2026: trần báo cáo của mỗi dòng = số còn thực sự ở hiện trường (`reportableQuantity` do BE tính, đã trừ
  // phần dư mà nhiệm vụ xây dựng trả về kho). Dòng cũ/không có số này thì lấy số đã cấp.
  const reportableOf = (line: { allocatedQuantity: number; reportableQuantity?: number }) =>
    line.reportableQuantity ?? line.allocatedQuantity;

  const openMaterialReport = () => {
    const next: Record<string, { remaining: string; damaged: string; lost: string }> = {};
    for (const line of allocationLines) {
      next[line.id] = {
        // 08/12/2026: mặc định là số CÒN Ở HIỆN TRƯỜNG (`reportableQuantity`), không phải số đã cấp — việc xây dựng
        // đã trả dư thì bao nhiêu đó không còn trên công trình để thu dọn.
        remaining: String(round1(reportableOf(line))),
        damaged: '0',
        lost: '0',
      };
    }
    setReportQuantities(next);
    setReportNote('');
    setReportError(null);
    setReporting(true);
  };

  const onSubmitMaterialReport = async () => {
    setReportError(null);
    const items: SubmitMaterialReportLine[] = [];
    for (const line of allocationLines) {
      const draft = reportQuantities[line.id] ?? { remaining: '0', damaged: '0', lost: '0' };
      const remaining = Number(draft.remaining.replace(',', '.'));
      const damaged = Number(draft.damaged.replace(',', '.'));
      const lost = Number(draft.lost.replace(',', '.'));
      if ([remaining, damaged, lost].some((value) => !Number.isFinite(value) || value < 0)) {
        setReportError(t('tasks.materialReportQuantityInvalid'));
        return;
      }
      // 08/12/2026: dư + hỏng + mất không được vượt phần còn ở hiện trường (BE cũng chặn).
      if (remaining + damaged + lost > reportableOf(line)) {
        setReportError(t('tasks.materialReportQuantityTooLarge'));
        return;
      }
      items.push({
        materialAllocationItemId: line.id,
        remainingQuantity: remaining,
        damagedQuantity: damaged,
        lostQuantity: lost,
        note: null,
      });
    }
    try {
      await submitMaterialReport.mutateAsync({
        items,
        note: reportNote.trim() || null,
      });
      setReporting(false);
      toast(t('tasks.materialReportSubmitted'));
    } catch (error) {
      setReportError(error instanceof ApiError ? error.message : t('common.error'));
    }
  };

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl {...refresh} />}
      >
        <View style={styles.titleBlock}>
          <AppText variant="h1">{task.title}</AppText>
          <View style={styles.titleTags}>
            <StatusTag status={task.status} />
            {isTeamLeader ? (
              <View style={styles.leaderBadge}>
                <AppText variant="label" color={colors.pine}>
                  {t('tasks.teamLeaderBadge')}
                </AppText>
              </View>
            ) : null}
          </View>
        </View>

        <Card style={styles.card}>
          <AppText variant="sub">{task.description}</AppText>
        </Card>

        <Card style={styles.card}>
          <Field label={t('tasks.area')} value={area?.name ?? '—'} />
          <Field label={t('tasks.estimateHours')} value={`${task.estimateHours} ${t('tasks.hours')}`} />
          <Field label={t('tasks.volunteersNeeded')} value={String(task.volunteersNeeded)} />
          <Field
            label={t('tasks.startAt')}
            value={task.startAt ? task.startAt.slice(0, 10) : t('tasks.startAtNone')}
          />
          <Field label={t('tasks.dueDate')} value={task.dueDate} />
        </Card>

        {/* Mô hình 3D của khu vực — TNV xem mô hình + lớp thi công gắn với nhiệm vụ
            đã nhận. Mở MÀN HÌNH TRONG APP (không nhảy ra trình duyệt). Dữ liệu
            hiện là scene mock vì BE chưa có API mô hình 3D. */}
        {myStatus === 'ACCEPTED' && task.areaId && !isPurchase ? (
          <Card style={styles.card}>
            <AppText variant="label">{t('tasks.model3dTitle')}</AppText>
            <AppText variant="sub">{t('tasks.model3dHint')}</AppText>
            <Button
              label={t('tasks.model3dOpen')}
              onPress={() =>
                navigation.navigate('TaskModel', {
                  taskId: task.id,
                  areaId: task.areaId ?? '',
                  areaName: area?.name,
                  taskTitle: task.title,
                })
              }
            />
          </Card>
        ) : null}

        {/* Hướng dẫn làm (02/12/2026): cách làm từng bước — nhiệm vụ tạo từ lớp 3D mang theo
            hướng dẫn thi công của lớp đó. Khác khối "tiêu chí hoàn thành" bên dưới. */}
        {task.workInstructions ? (
          <Card style={styles.card}>
            <AppText variant="label">{t('tasks.workInstructions')}</AppText>
            <AppText variant="body" style={styles.body}>
              {task.workInstructions}
            </AppText>
          </Card>
        ) : null}

        {task.completionCriteria ? (
          <Card style={styles.card}>
            <AppText variant="label">{t('tasks.completionCriteria')}</AppText>
            <AppText variant="body" style={styles.body}>
              {task.completionCriteria}
            </AppText>
          </Card>
        ) : null}

        {task.skills.length > 0 && (
          <Card style={styles.card}>
            <AppText variant="label">{t('tasks.skills')}</AppText>
            <View style={styles.chips}>
              {task.skills.map((s) => (
                <View key={s} style={styles.tag}>
                  <AppText variant="sub">{s}</AppText>
                </View>
              ))}
            </View>
          </Card>
        )}

        {/* Vật tư cần cho nhiệm vụ (kèm số lượng nếu có). */}
        {taskMaterials.length > 0 && (
          <Card style={styles.card}>
            <AppText variant="label">{t('tasks.materials')}</AppText>
            <View style={styles.chips}>
              {taskMaterials.map((m) => {
                const qty = task.materialNeeds?.[m.id];
                return (
                  <View key={m.id} style={styles.tag}>
                    <AppText variant="sub">
                      {m.name}
                      {typeof qty === 'number' && qty > 0 ? ` ×${round1(qty)} ${m.unit}` : ''}
                    </AppText>
                  </View>
                );
              })}
            </View>
          </Card>
        )}

        {/* Hành động theo trạng thái phân công của TNV */}
        {myStatus === 'PENDING' && (
          <Card style={[styles.card, styles.inviteCard]}>
            <AppText variant="label">{t('tasks.inviteTitle')}</AppText>
            <AppText variant="sub">{t('tasks.inviteHint')}</AppText>
            <View style={styles.actions}>
              <Button
                label={t('tasks.accept')}
                onPress={onAccept}
                loading={respond.isPending}
                style={styles.flex1}
              />
              <Button
                label={t('tasks.decline')}
                variant="danger"
                onPress={() => setDeclining(true)}
                style={styles.flex1}
              />
            </View>
          </Card>
        )}
        {canStartWork && (
          <Card style={styles.card}>
            <AppText variant="label">{t('tasks.workTitle')}</AppText>
            <AppText variant="sub">
              {openSession
                ? t('tasks.workSessionOpen')
                : pendingRequest
                  ? t('tasks.workPendingApproval')
                  : task.backendStatus === 'IN_PROGRESS'
                    ? t('tasks.workInProgress')
                    : t('tasks.workNotStarted')}
            </AppText>
            {outbox.length > 0 ? (
              <AppText variant="sub" color={colors.dangerFg}>
                {t('tasks.outboxPending', { count: outbox.length })}
              </AppText>
            ) : null}
            {startBlocked ? (
              <View style={styles.blockers}>
                <AppText variant="label" color={colors.dangerFg}>
                  {t('tasks.startBlockedTitle')}
                </AppText>
                {eligibilityUnverified ? (
                  <>
                    <AppText variant="sub" style={styles.blockerItem}>
                      • {eligibilityUnknown ? t('tasks.startEligibilityUnknown') : t('tasks.startEligibilityChecking')}
                    </AppText>
                    <Button
                      label={t('common.retry')}
                      variant="outline"
                      size="sm"
                      onPress={() => void refetchEligibility()}
                      loading={eligibilityPending}
                    />
                  </>
                ) : null}
                {startBlockers.map((blocker) => (
                  <AppText key={blocker.code} variant="sub" style={styles.blockerItem}>
                    • {t(`errors.${blocker.code}`, { defaultValue: blocker.detail })}
                  </AppText>
                ))}
                {startEligibility && startEligibility.materialShortages.length > 0 ? (
                  <AppText variant="sub" style={styles.blockerItem}>
                    {t('tasks.startBlockedMaterials', {
                      count: startEligibility.materialShortages.length,
                    })}
                  </AppText>
                ) : null}
              </View>
            ) : openSession ? (
              <Button
                label={t('timesheets.checkOutAction')}
                variant="danger"
                onPress={onCheckOut}
                loading={checkOut.isPending}
              />
            ) : pendingRequest ? (
              <Button
                label={t('tasks.cancelCheckIn')}
                variant="outline"
                onPress={onCancelRequest}
                loading={cancelRequest.isPending}
              />
            ) : (
              <Button
                label={t('tasks.startWork')}
                onPress={onCheckIn}
                loading={checkIn.isPending}
              />
            )}
          </Card>
        )}
        {/* Mua khẩn cấp: chỉ khi việc ĐANG thực hiện mà thiếu vật tư (giá trị < 500.000đ).
            Thiếu vật tư số lượng lớn → MO gửi yêu cầu bổ sung cho Ban phụ trách. */}
        {!isPurchase && myStatus === 'ACCEPTED' && task.backendStatus === 'IN_PROGRESS' ? (
          <Card style={styles.card}>
            <AppText variant="label">{t('emergency.title')}</AppText>
            <AppText variant="sub">{t('emergency.hint')}</AppText>
            <Button
              label={t('emergency.open')}
              variant="outline"
              onPress={() =>
                navigation.navigate('EmergencyPurchase', {
                  taskId: task.id,
                  taskTitle: task.title,
                })
              }
            />
          </Card>
        ) : null}

        {canReportProgress && (
          <Card style={styles.card}>
            <AppText variant="label">{t('tasks.progressUpdateTitle')}</AppText>
            <AppText variant="sub">
              {lastProgress
                ? t('tasks.progressLast', { percent: lastProgress.percent })
                : t('tasks.progressUpdateHint')}
            </AppText>
            <Button
              label={t('tasks.progressUpdateAction')}
              variant="outline"
              onPress={openProgress}
            />
          </Card>
        )}

        {canSubmitReview && (
          <Button
            label={t('tasks.submitReview')}
            onPress={openReview}
            style={styles.card}
          />
        )}

        {/* Báo cáo vật tư sau khi việc xong — MO nghiệm thu mới nhập phần dư về kho. */} 
        {materialStepActive &&
        (latestMaterialReport || (canReportMaterial && (allocationLines.length > 0 || allowsEmptyReport))) ? (
          <Card style={styles.card}>
            <AppText variant="label">{t('tasks.materialReportTitle')}</AppText>
            {latestMaterialReport ? (
              <AppText variant="sub">
                {latestMaterialReport.status === 'VERIFIED'
                  ? t('tasks.materialReportStatusVerified')
                  : latestMaterialReport.status === 'REVISION_REQUIRED'
                    ? t('tasks.materialReportStatusRevision', {
                        reason: latestMaterialReport.revisionReason ?? '—',
                      })
                    : t('tasks.materialReportStatusSubmitted')}
              </AppText>
            ) : (
              <AppText variant="sub">
                {allocationLines.length === 0
                  ? t('tasks.materialReportEmptyHint')
                  : allowsEmptyReport
                    ? t('tasks.materialReportDismantleHint')
                    : t('tasks.materialReportHint')}
              </AppText>
            )}
            {latestMaterialReport?.items.length ? (
              <View style={styles.materialReportLines}>
                {latestMaterialReport.items.map((item) => (
                  <AppText key={item.id} variant="sub">
                    {item.materialName}: {round1(item.reportedRemainingQuantity)}{' '}
                    {item.unit ?? ''} dư · {round1(item.reportedDamagedQuantity)} hỏng ·{' '}
                    {round1(item.reportedLostQuantity)} mất
                  </AppText>
                ))}
              </View>
            ) : null}
            {canReportMaterial && (allocationLines.length > 0 || allowsEmptyReport) ? (
              <Button
                label={t('tasks.materialReportAction')}
                variant={latestMaterialReport ? 'outline' : 'primary'}
                onPress={openMaterialReport}
              />
            ) : null}
          </Card>
        ) : null}

        {/* Task đã có trưởng nhóm → TNV khác vẫn xem/ vào ca nhưng không nộp tiến độ. */}
        {hasTeamLeader && !isTeamLeader && myStatus === 'ACCEPTED' ? (
          <Card style={styles.card}>
            <AppText variant="label">{t('tasks.teamLeaderOnlyTitle')}</AppText>
            <AppText variant="sub">{t('tasks.teamLeaderOnlyHint')}</AppText>
          </Card>
        ) : null}

        {/* BE chưa trả assignmentId → chỉ nhận/từ chối phân công là chưa làm được
            trên app; ghi chú rõ thay vì giả lập thành công. */}
        {realMode && !myStatus && task.status !== 'DONE' ? (
          <Card style={styles.card}>
            <AppText variant="label">{t('tasks.bePendingTitle')}</AppText>
            <AppText variant="sub">{t('tasks.bePending')}</AppText>
          </Card>
        ) : null}

        {/* Lịch sử tiến độ / nghiệm thu (BE `GET /tasks/{id}/progress`). */}
        {progress.length > 0 ? (
          <Card style={styles.card}>
            <AppText variant="label">{t('tasks.progressTitle')}</AppText>
            {progress.map((entry) => (
              <View key={entry.id} style={styles.progressRow}>
                <AppText variant="sub">
                  {t('tasks.progressItem', {
                    percent: entry.percent,
                    photos: entry.evidenceCount,
                  })}
                </AppText>
                {entry.note ? <AppText variant="sub">{entry.note}</AppText> : null}
                {entry.approvedAt ? (
                  <AppText variant="sub" color={colors.pine}>
                    {t('tasks.progressApproved')}
                  </AppText>
                ) : null}
              </View>
            ))}
          </Card>
        ) : null}

        {/* Ảnh minh chứng đã nộp (cho trưởng khu xem để xác nhận hoàn thành). */}
        {task.submittedPhotoUris && task.submittedPhotoUris.length > 0 ? (
          <Card style={styles.card}>
            <AppText variant="label">
              {t('tasks.submittedPhotos', { n: task.submittedPhotoUris.length })}
            </AppText>
            <PhotoGallery photos={task.submittedPhotoUris} />
            {task.submittedNotes ? (
              <AppText variant="sub" style={styles.body}>
                {t('tasks.reviewNote')}: {task.submittedNotes}
              </AppText>
            ) : null}
          </Card>
        ) : null}

        {myStatus && myStatus !== 'PENDING' && (
          <View style={styles.statusRow}>
            <AppText variant="sub">{t('tasks.myAssignmentStatus')}</AppText>
            <StatusTag status={myStatus} />
          </View>
        )}
      </ScrollView>

      {/* Modal nhập lý do từ chối */}
      <Modal visible={declining} transparent animationType="fade">
        <Pressable style={styles.backdrop} onPress={() => setDeclining(false)}>
          <Pressable style={styles.modal} onPress={() => undefined}>
            <AppText variant="h2">{t('tasks.declineReason')}</AppText>
            <TextInput
              value={reason}
              onChangeText={(v) => {
                setReason(v);
                setReasonError(false);
              }}
              multiline
              placeholder={t('tasks.declineReasonPlaceholder')}
              placeholderTextColor={colors.faint}
              style={styles.textarea}
            />
            {reasonError ? (
              <AppText style={styles.errorText}>{t('tasks.declineReasonRequired')}</AppText>
            ) : null}
            <View style={styles.actions}>
              <Button
                label={t('common.cancel')}
                variant="outline"
                onPress={() => setDeclining(false)}
                style={styles.flex1}
              />
              <Button
                label={t('tasks.decline')}
                variant="danger"
                onPress={onDecline}
                loading={respond.isPending}
                style={styles.flex1}
              />
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Modal cập nhật tiến độ từng phần — % + ghi chú + ảnh tuỳ chọn. */}
      <Modal visible={progressing} transparent animationType="fade">
        <Pressable style={styles.backdrop} onPress={() => setProgressing(false)}>
          <Pressable style={[styles.modal, styles.reviewModal]} onPress={() => undefined}>
            <AppText variant="h2">{t('tasks.progressUpdateTitle')}</AppText>
            <ScrollView contentContainerStyle={styles.reviewScroll} keyboardShouldPersistTaps="handled">
              <View style={styles.percentRow}>
                <Button
                  label="−10"
                  variant="outline"
                  size="sm"
                  onPress={() => setProgressPercent((value) => Math.max(5, value - 10))}
                />
                <AppText variant="h1">{progressPercent}%</AppText>
                <Button
                  label="+10"
                  variant="outline"
                  size="sm"
                  onPress={() => setProgressPercent((value) => Math.min(95, value + 10))}
                />
              </View>
              <AppText variant="sub">{t('tasks.progressPercentHint')}</AppText>
              <TextInput
                value={progressNote}
                onChangeText={setProgressNote}
                multiline
                placeholder={t('tasks.progressNotePlaceholder')}
                placeholderTextColor={colors.faint}
                style={styles.textarea}
              />
              <PhotoPicker photos={progressPhotos} onChange={setProgressPhotos} />
              {progressError ? <AppText style={styles.errorText}>{progressError}</AppText> : null}
            </ScrollView>
            <View style={styles.actions}>
              <Button
                label={t('common.cancel')}
                variant="outline"
                onPress={() => setProgressing(false)}
                style={styles.flex1}
              />
              <Button
                label={t('tasks.progressSubmit')}
                onPress={onSubmitProgress}
                loading={submitProgress.isPending}
                style={styles.flex1}
              />
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Modal báo cáo vật tư — khai số còn dư / hỏng / mất cho từng dòng đã cấp. */}
      <Modal visible={reporting} transparent animationType="fade">
        <Pressable style={styles.backdrop} onPress={() => setReporting(false)}>
          <Pressable style={[styles.modal, styles.reviewModal]} onPress={() => undefined}>
            <AppText variant="h2">{t('tasks.materialReportTitle')}</AppText>
            <ScrollView contentContainerStyle={styles.reviewScroll} keyboardShouldPersistTaps="handled">
              {allocationLines.length === 0 ? (
                <AppText variant="sub">{t('tasks.materialReportEmptyHint')}</AppText>
              ) : (
                allocationLines.map((line) => {
                  const draft = reportQuantities[line.id] ?? {
                    remaining: '0',
                    damaged: '0',
                    lost: '0',
                  };
                  const update = (field: 'remaining' | 'damaged' | 'lost') =>
                    (value: string) =>
                      setReportQuantities((prev) => ({
                        ...prev,
                        [line.id]: { ...draft, [field]: value },
                      }));
                  return (
                    <View key={line.id} style={styles.materialReportRow}>
                      <AppText variant="label">{line.materialName}</AppText>
                      <AppText variant="sub">
                        {t('tasks.materialReportAllocated', {
                          qty: round1(line.allocatedQuantity),
                          unit: line.unit ?? '',
                        })}
                        {reportableOf(line) !== line.allocatedQuantity
                          ? ` · ${t('tasks.materialReportOnSite', {
                              qty: round1(reportableOf(line)),
                              unit: line.unit ?? '',
                            })}`
                          : ''}
                      </AppText>
                      <View style={styles.materialReportInputs}>
                        {(
                          [
                            ['remaining', t('tasks.materialReportRemaining')],
                            ['damaged', t('tasks.materialReportDamaged')],
                            ['lost', t('tasks.materialReportLost')],
                          ] as const
                        ).map(([field, label]) => (
                          <View key={field} style={styles.materialReportInputBox}>
                            <AppText variant="sub">{label}</AppText>
                            <TextInput
                              value={draft[field]}
                              onChangeText={update(field)}
                              keyboardType="decimal-pad"
                              placeholder="0"
                              placeholderTextColor={colors.faint}
                              style={styles.textInput}
                            />
                          </View>
                        ))}
                      </View>
                    </View>
                  );
                })
              )}
              <TextInput
                value={reportNote}
                onChangeText={setReportNote}
                multiline
                placeholder={t('tasks.materialReportNotePlaceholder')}
                placeholderTextColor={colors.faint}
                style={styles.textarea}
              />
              {reportError ? <AppText style={styles.errorText}>{reportError}</AppText> : null}
            </ScrollView>
            <View style={styles.actions}>
              <Button
                label={t('common.cancel')}
                variant="outline"
                onPress={() => setReporting(false)}
                style={styles.flex1}
              />
              <Button
                label={t('tasks.materialReportSubmit')}
                onPress={onSubmitMaterialReport}
                loading={submitMaterialReport.isPending}
                style={styles.flex1}
              />
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Modal gửi duyệt hoàn thành — bắt buộc kèm ảnh minh chứng. */}
      <Modal visible={reviewing} transparent animationType="fade">
        <Pressable style={styles.backdrop} onPress={() => setReviewing(false)}>
          <Pressable style={[styles.modal, styles.reviewModal]} onPress={() => undefined}>
            <AppText variant="h2">{t('tasks.reviewTitle')}</AppText>
            <ScrollView contentContainerStyle={styles.reviewScroll} keyboardShouldPersistTaps="handled">
              <TextInput
                value={note}
                onChangeText={(v) => {
                  setNote(v);
                  setNoteError(false);
                }}
                multiline
                placeholder={t('tasks.reviewNote')}
                placeholderTextColor={colors.faint}
                style={styles.textarea}
              />
              {noteError ? (
                <AppText style={styles.errorText}>{t('tasks.noteRequired')}</AppText>
              ) : null}
              <PhotoPicker
                photos={photos}
                onChange={(p) => {
                  setPhotos(p);
                  if (p.length > 0) setPhotoError(false);
                }}
                error={photoError}
              />
              {submitError ? (
                <AppText style={styles.errorText}>{submitError}</AppText>
              ) : null}
            </ScrollView>
            <View style={styles.actions}>
              <Button
                label={t('common.cancel')}
                variant="outline"
                onPress={() => setReviewing(false)}
                style={styles.flex1}
              />
              <Button
                label={t('tasks.submitReview')}
                onPress={onSubmitReview}
                loading={submitReview.isPending}
                style={styles.flex1}
              />
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.field}>
      <AppText variant="label">{label}</AppText>
      <AppText variant="h2">{value}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { padding: spacing.lg, gap: spacing.md },
  titleBlock: { gap: spacing.sm },
  titleTags: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  leaderBadge: {
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.gold,
    backgroundColor: colors.goldLight,
    paddingHorizontal: spacing.md,
    paddingVertical: 2,
  },
  card: { gap: spacing.sm },
  body: { marginTop: spacing.xs },
  field: { gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  tag: {
    borderWidth: 1,
    borderColor: colors.hairline,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    backgroundColor: colors.canvas,
  },
  inviteCard: { borderColor: colors.pendingFg },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  flex1: { flex: 1 },
  percentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  blockers: { gap: 4, marginTop: spacing.xs },
  blockerItem: { color: colors.dangerFg },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  progressRow: { gap: 2, paddingVertical: 2 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(43,45,66,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  modal: {
    width: '100%',
    backgroundColor: colors.panel,
    borderRadius: radius.lg,
    padding: spacing.xl,
    gap: spacing.md,
  },
  reviewModal: { maxHeight: '85%' },
  reviewScroll: { gap: spacing.md },
  textarea: {
    minHeight: 96,
    borderWidth: 1,
    borderColor: colors.hairline,
    borderRadius: radius.sm,
    padding: spacing.md,
    color: colors.ink,
    fontSize: 15,
    textAlignVertical: 'top',
  },
  errorText: { color: colors.dangerFg, fontWeight: '600' },
  // Báo cáo vật tư: danh sách dòng đã cấp + ô nhập số lượng.
  materialReportLines: { gap: 2 },
  materialReportRow: {
    gap: 4,
    paddingVertical: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  materialReportInputs: { flexDirection: 'row', gap: spacing.sm },
  materialReportInputBox: { flex: 1, gap: 2 },
  textInput: {
    borderWidth: 1,
    borderColor: colors.hairline,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    color: colors.ink,
    fontSize: 15,
  },
});
