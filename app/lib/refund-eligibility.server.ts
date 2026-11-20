import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "~/db";
import {
  LessonProgressStatus,
  RefundStatus,
  coupons,
  lessonProgress,
  lessons,
  modules,
  purchases,
  refunds,
  videoWatchEvents,
} from "~/db/schema";

export const REFUND_WINDOW_DAYS = 14;
export const REFUND_COMPLETION_LIMIT_RATIO = 0.5;
export const REFUND_WATCH_LIMIT_SECONDS = 2 * 60 * 60;

type Purchase = typeof purchases.$inferSelect;

export type PersonalRefundEligibilityVerdicts = {
  hasPurchase: boolean;
  isPersonalPurchase: boolean;
  hasNoPriorRefundRequest: boolean;
  isWithinRefundWindow: boolean;
  isUnderLessonCompletionLimit: boolean;
  isUnderWatchLimit: boolean;
};

export type PersonalRefundIneligibilityReason =
  | "missing_purchase"
  | "team_purchase"
  | "prior_refund_request"
  | "outside_refund_window"
  | "lesson_completion_limit_reached"
  | "watch_limit_reached";

export type PersonalRefundEligibility = {
  eligible: boolean;
  reasons: PersonalRefundIneligibilityReason[];
  verdicts: PersonalRefundEligibilityVerdicts;
  purchase: Purchase | null;
  existingRefundStatus: RefundStatus | null;
  daysSincePurchase: number | null;
  purchasedDay: string | null;
  lastDayInWindow: string | null;
  completedLessonCount: number;
  totalLessonCount: number;
  completionRatio: number;
  totalWatchedSeconds: number;
  refundableAmount: number | null;
};

export type LearningSnapshot = {
  completedLessonCount: number;
  totalLessonCount: number;
  completionRatio: number;
  totalWatchedSeconds: number;
};

export function getLearningSnapshot(input: {
  userId: number;
  courseId: number;
}): LearningSnapshot {
  const lessonIds = getLessonIdsForCourse(input.courseId);
  const completedLessonCount = getCompletedLessonCount(input.userId, lessonIds);
  const totalLessonCount = lessonIds.length;
  const completionRatio =
    totalLessonCount === 0 ? 0 : completedLessonCount / totalLessonCount;
  const totalWatchedSeconds = getSecondsWatched(input.userId, lessonIds);

  return {
    completedLessonCount,
    totalLessonCount,
    completionRatio,
    totalWatchedSeconds,
  };
}

export function getPersonalRefundEligibility(input: {
  userId: number;
  courseId: number;
  now?: Date;
}): PersonalRefundEligibility {
  const now = input.now ?? new Date();
  const purchase = getLatestPurchase(input.userId, input.courseId);
  const snapshot = getLearningSnapshot(input);
  const {
    completedLessonCount,
    totalLessonCount,
    completionRatio,
    totalWatchedSeconds,
  } = snapshot;

  if (!purchase) {
    const verdicts: PersonalRefundEligibilityVerdicts = {
      hasPurchase: false,
      isPersonalPurchase: false,
      hasNoPriorRefundRequest: false,
      isWithinRefundWindow: false,
      isUnderLessonCompletionLimit:
        completionRatio < REFUND_COMPLETION_LIMIT_RATIO,
      isUnderWatchLimit: totalWatchedSeconds < REFUND_WATCH_LIMIT_SECONDS,
    };

    return {
      eligible: false,
      reasons: ["missing_purchase"],
      verdicts,
      purchase: null,
      existingRefundStatus: null,
      daysSincePurchase: null,
      purchasedDay: null,
      lastDayInWindow: null,
      completedLessonCount,
      totalLessonCount,
      completionRatio,
      totalWatchedSeconds,
      refundableAmount: null,
    };
  }

  const purchasedAt = new Date(purchase.createdAt);
  const purchasedDay = asDayString(purchasedAt);
  const todayDay = asDayString(now);
  const windowEnd = new Date(purchase.createdAt);
  windowEnd.setDate(windowEnd.getDate() + REFUND_WINDOW_DAYS);
  const lastDayInWindow = asDayString(windowEnd);
  const existingRefundStatus = getExistingRefundStatus(purchase.id);

  const verdicts: PersonalRefundEligibilityVerdicts = {
    hasPurchase: true,
    isPersonalPurchase: !isTeamPurchase(purchase.id),
    hasNoPriorRefundRequest: existingRefundStatus === null,
    isWithinRefundWindow: todayDay >= purchasedDay && todayDay <= lastDayInWindow,
    isUnderLessonCompletionLimit:
      completionRatio < REFUND_COMPLETION_LIMIT_RATIO,
    isUnderWatchLimit: totalWatchedSeconds < REFUND_WATCH_LIMIT_SECONDS,
  };

  const reasons: PersonalRefundIneligibilityReason[] = [];
  if (!verdicts.isPersonalPurchase) reasons.push("team_purchase");
  if (!verdicts.hasNoPriorRefundRequest) {
    reasons.push("prior_refund_request");
  }
  if (!verdicts.isWithinRefundWindow) reasons.push("outside_refund_window");
  if (!verdicts.isUnderLessonCompletionLimit) {
    reasons.push("lesson_completion_limit_reached");
  }
  if (!verdicts.isUnderWatchLimit) reasons.push("watch_limit_reached");

  return {
    eligible: reasons.length === 0,
    reasons,
    verdicts,
    purchase,
    existingRefundStatus,
    daysSincePurchase: calendarDaysBetween(purchasedAt, now),
    purchasedDay,
    lastDayInWindow,
    completedLessonCount,
    totalLessonCount,
    completionRatio,
    totalWatchedSeconds,
    refundableAmount: purchase.amountPaid,
  };
}

function getLatestPurchase(userId: number, courseId: number) {
  return db
    .select()
    .from(purchases)
    .where(and(eq(purchases.userId, userId), eq(purchases.courseId, courseId)))
    .orderBy(sql`${purchases.createdAt} desc`, sql`${purchases.id} desc`)
    .get();
}

function getExistingRefundStatus(purchaseId: number): RefundStatus | null {
  const row = db
    .select({ status: refunds.status })
    .from(refunds)
    .where(eq(refunds.purchaseId, purchaseId))
    .get();

  return row?.status ?? null;
}

function isTeamPurchase(purchaseId: number) {
  const row = db
    .select({ id: coupons.id })
    .from(coupons)
    .where(eq(coupons.purchaseId, purchaseId))
    .get();

  return row !== undefined;
}

function getLessonIdsForCourse(courseId: number): number[] {
  const rows = db
    .select({ id: lessons.id })
    .from(lessons)
    .innerJoin(modules, eq(lessons.moduleId, modules.id))
    .where(eq(modules.courseId, courseId))
    .all();

  return rows.map((row) => row.id);
}

function getCompletedLessonCount(userId: number, lessonIds: number[]) {
  if (lessonIds.length === 0) return 0;

  const result = db
    .select({ count: sql<number>`count(distinct ${lessonProgress.lessonId})` })
    .from(lessonProgress)
    .where(
      and(
        eq(lessonProgress.userId, userId),
        eq(lessonProgress.status, LessonProgressStatus.Completed),
        inArray(lessonProgress.lessonId, lessonIds)
      )
    )
    .get();

  return result?.count ?? 0;
}

function getSecondsWatched(userId: number, lessonIds: number[]) {
  if (lessonIds.length === 0) return 0;

  const furthestPerLesson = db
    .select({
      furthest: sql<number | null>`max(${videoWatchEvents.positionSeconds})`,
    })
    .from(videoWatchEvents)
    .where(
      and(
        eq(videoWatchEvents.userId, userId),
        inArray(videoWatchEvents.lessonId, lessonIds)
      )
    )
    .groupBy(videoWatchEvents.lessonId)
    .all();

  return furthestPerLesson.reduce(
    (total, row) => total + (row.furthest ?? 0),
    0
  );
}

// Compare whole calendar days, not rolling 24-hour periods.
function asDayString(when: Date) {
  const year = when.getFullYear();
  const month = String(when.getMonth() + 1).padStart(2, "0");
  const day = String(when.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function calendarDaysBetween(start: Date, end: Date) {
  const startMidnight = new Date(
    start.getFullYear(),
    start.getMonth(),
    start.getDate()
  );
  const endMidnight = new Date(
    end.getFullYear(),
    end.getMonth(),
    end.getDate()
  );

  return Math.round(
    (endMidnight.getTime() - startMidnight.getTime()) / 86_400_000
  );
}
