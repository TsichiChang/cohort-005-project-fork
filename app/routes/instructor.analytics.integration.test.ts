import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { eq } from "drizzle-orm";
import { setupRouteTestHarness } from "~/test/harness";
import {
  LessonProgressStatus,
  RefundStatus,
  UserRole,
  refunds,
} from "~/db/schema";
import { loader } from "./instructor.analytics";

const h = setupRouteTestHarness();

const NOW = new Date("2026-06-15T12:00:00.000Z");
const DAY = 86_400_000;

function isoDaysAgo(days: number, extraMs = 0) {
  return new Date(NOW.getTime() - days * DAY + extraMs).toISOString();
}

function createAnalyticsCourse(input: { title?: string; slug?: string } = {}) {
  const instructor = h.createUser({ role: UserRole.Instructor });
  const course = h.createPublishedCourse({
    instructorId: instructor.id,
    title: input.title,
    slug: input.slug,
    price: 10_000,
  });

  return { instructor, course };
}

function recordRefund(input: {
  purchaseId: number;
  status?: RefundStatus;
  amountRefunded?: number | null;
  requestedAt?: string;
  resolvedAt?: string | null;
}) {
  return h.db
    .insert(refunds)
    .values({
      purchaseId: input.purchaseId,
      status: input.status ?? RefundStatus.Approved,
      reason: "The course was not the right fit for me.",
      amountRefunded: input.amountRefunded ?? 1_000,
      requestedAt: input.requestedAt ?? isoDaysAgo(10),
      resolvedAt: input.resolvedAt ?? isoDaysAgo(1),
    })
    .returning()
    .get();
}

async function loadAnalytics(
  user: { id: number },
  path: string = "/instructor/analytics?range=7d"
) {
  const request = await h.buildAuthenticatedRequest(user.id, {
    url: `http://localhost${path}`,
  });
  return loader({
    params: {},
    request,
    url: new URL(request.url),
  } as Parameters<typeof loader>[0]);
}

describe("instructor analytics refund reconciliation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("attributes approved Refunds to the inclusive resolution-date range and ignores unresolved outcomes", async () => {
    const { instructor, course } = createAnalyticsCourse({
      title: "Resolution Dates",
      slug: "resolution-dates",
    });
    const buyer = h.createUser();

    h.createPurchase({
      userId: buyer.id,
      courseId: course.id,
      amountPaid: 5_000,
      country: "US",
      createdAt: isoDaysAgo(1),
    });

    const yesterdayRefundPurchase = h.createPurchase({
      userId: buyer.id,
      courseId: course.id,
      amountPaid: 4_000,
      country: "US",
      createdAt: isoDaysAgo(20),
    });
    recordRefund({
      purchaseId: yesterdayRefundPurchase.id,
      amountRefunded: 4_000,
      resolvedAt: isoDaysAgo(1),
    });

    const boundaryRefundPurchase = h.createPurchase({
      userId: buyer.id,
      courseId: course.id,
      amountPaid: 1_000,
      country: "US",
      createdAt: isoDaysAgo(30),
    });
    recordRefund({
      purchaseId: boundaryRefundPurchase.id,
      amountRefunded: 1_000,
      resolvedAt: isoDaysAgo(7),
    });

    const beforeBoundaryRefundPurchase = h.createPurchase({
      userId: buyer.id,
      courseId: course.id,
      amountPaid: 2_000,
      country: "US",
      createdAt: isoDaysAgo(30),
    });
    recordRefund({
      purchaseId: beforeBoundaryRefundPurchase.id,
      amountRefunded: 2_000,
      resolvedAt: isoDaysAgo(7, -1),
    });

    const requestedPurchase = h.createPurchase({
      userId: buyer.id,
      courseId: course.id,
      amountPaid: 9_000,
      country: "US",
      createdAt: isoDaysAgo(20),
    });
    recordRefund({
      purchaseId: requestedPurchase.id,
      status: RefundStatus.Requested,
      amountRefunded: null,
      resolvedAt: null,
    });

    const declinedPurchase = h.createPurchase({
      userId: buyer.id,
      courseId: course.id,
      amountPaid: 9_000,
      country: "US",
      createdAt: isoDaysAgo(20),
    });
    recordRefund({
      purchaseId: declinedPurchase.id,
      status: RefundStatus.Declined,
      amountRefunded: null,
      resolvedAt: isoDaysAgo(1),
    });

    const payload = await loadAnalytics(instructor);

    expect(payload.summary).toEqual({
      grossCents: 0,
      feeCents: 0,
      netCents: 0,
      purchaseCount: 1,
    });
    expect(payload.refunds).toEqual({
      refundedCents: 5_000,
      refundCount: 2,
      refundRate: "200%",
    });
  });

  it("returns per-course new sales, Refunds, Refund Rate, fee, and net including refund-only courses", async () => {
    const instructor = h.createUser({ role: UserRole.Instructor });
    const buyer = h.createUser();
    const mainCourse = h.createPublishedCourse({
      instructorId: instructor.id,
      title: "Main Course",
      slug: "main-course",
    });
    const refundOnlyCourse = h.createPublishedCourse({
      instructorId: instructor.id,
      title: "Refund Only",
      slug: "refund-only",
    });

    h.createPurchase({
      userId: buyer.id,
      courseId: mainCourse.id,
      amountPaid: 10_000,
      createdAt: isoDaysAgo(1),
    });
    h.createPurchase({
      userId: buyer.id,
      courseId: mainCourse.id,
      amountPaid: 5_000,
      createdAt: isoDaysAgo(2),
    });

    const mainRefundPurchase = h.createPurchase({
      userId: buyer.id,
      courseId: mainCourse.id,
      amountPaid: 5_000,
      createdAt: isoDaysAgo(30),
    });
    recordRefund({
      purchaseId: mainRefundPurchase.id,
      amountRefunded: 5_000,
      resolvedAt: isoDaysAgo(1),
    });

    const refundOnlyPurchase = h.createPurchase({
      userId: buyer.id,
      courseId: refundOnlyCourse.id,
      amountPaid: 7_000,
      createdAt: isoDaysAgo(30),
    });
    recordRefund({
      purchaseId: refundOnlyPurchase.id,
      amountRefunded: 7_000,
      resolvedAt: isoDaysAgo(1),
    });

    const ignoredDeclined = h.createPurchase({
      userId: buyer.id,
      courseId: mainCourse.id,
      amountPaid: 8_000,
      createdAt: isoDaysAgo(30),
    });
    recordRefund({
      purchaseId: ignoredDeclined.id,
      status: RefundStatus.Declined,
      amountRefunded: null,
      resolvedAt: isoDaysAgo(1),
    });

    const payload = await loadAnalytics(instructor);
    const main = payload.courses.find((course) => course.courseId === mainCourse.id);
    const refundOnly = payload.courses.find(
      (course) => course.courseId === refundOnlyCourse.id
    );

    expect(payload.refunds).toEqual({
      refundedCents: 12_000,
      refundCount: 2,
      refundRate: "100%",
    });
    expect(payload.summary).toEqual({
      grossCents: 3_000,
      feeCents: 600,
      netCents: 2_400,
      purchaseCount: 2,
    });
    expect(main).toMatchObject({
      courseId: mainCourse.id,
      title: "Main Course",
      purchaseCount: 2,
      salesGrossCents: 15_000,
      refundCount: 1,
      refundedCents: 5_000,
      refundRate: "50%",
      grossCents: 10_000,
      feeCents: 2_000,
      netCents: 8_000,
    });
    expect(refundOnly).toMatchObject({
      courseId: refundOnlyCourse.id,
      title: "Refund Only",
      purchaseCount: 0,
      salesGrossCents: 0,
      refundCount: 1,
      refundedCents: 7_000,
      refundRate: "—",
      grossCents: -7_000,
      feeCents: -1_400,
      netCents: -5_600,
    });
  });

  it("deducts approved Refunds from the time series, country breakdown, and top buyers", async () => {
    const { instructor, course } = createAnalyticsCourse({
      title: "Panels Course",
      slug: "panels-course",
    });
    const usBuyer = h.createUser({ name: "US Buyer", email: "us@example.com" });
    const refundedBuyer = h.createUser({
      name: "Refunded Buyer",
      email: "refunded@example.com",
    });

    h.createPurchase({
      userId: usBuyer.id,
      courseId: course.id,
      amountPaid: 10_000,
      country: "US",
      createdAt: isoDaysAgo(1),
    });
    const refundedPurchase = h.createPurchase({
      userId: refundedBuyer.id,
      courseId: course.id,
      amountPaid: 3_000,
      country: "IN",
      createdAt: isoDaysAgo(20),
    });
    recordRefund({
      purchaseId: refundedPurchase.id,
      amountRefunded: 3_000,
      resolvedAt: isoDaysAgo(2),
    });

    const payload = await loadAnalytics(
      instructor,
      `/instructor/analytics?range=7d&course=${course.id}`
    );

    expect(
      payload.series.points.find((point) => point.bucket === isoDaysAgo(1).slice(0, 10))
    ).toMatchObject({ grossCents: 10_000, netCents: 8_000 });
    expect(
      payload.series.points.find((point) => point.bucket === isoDaysAgo(2).slice(0, 10))
    ).toMatchObject({ grossCents: -3_000, netCents: -2_400 });

    expect(payload.countries?.rows).toEqual([
      expect.objectContaining({
        country: "US",
        purchaseCount: 1,
        salesGrossCents: 10_000,
        refundCount: 0,
        refundedCents: 0,
        grossCents: 10_000,
        netCents: 8_000,
      }),
      expect.objectContaining({
        country: "IN",
        purchaseCount: 0,
        salesGrossCents: 0,
        refundCount: 1,
        refundedCents: 3_000,
        grossCents: -3_000,
        netCents: -2_400,
      }),
    ]);

    expect(payload.buyers).toEqual([
      expect.objectContaining({
        userId: usBuyer.id,
        spendCents: 10_000,
        purchaseCount: 1,
      }),
      expect.objectContaining({
        userId: refundedBuyer.id,
        spendCents: -3_000,
        purchaseCount: 0,
      }),
    ]);
  });

  it("excludes revoked Enrollments from active audience, course progress, and drop-off funnels", async () => {
    const { instructor, course } = createAnalyticsCourse({
      title: "Active Enrollment Course",
      slug: "active-enrollment-course",
    });
    const module = h.createModule({ courseId: course.id });
    const firstLesson = h.createLesson({ moduleId: module.id, position: 1 });
    const secondLesson = h.createLesson({ moduleId: module.id, position: 2 });
    const activeStarted = h.createUser();
    const activeIdle = h.createUser();
    const revoked = h.createUser();

    h.createEnrollment({
      userId: activeStarted.id,
      courseId: course.id,
      enrolledAt: isoDaysAgo(1),
    });
    h.createEnrollment({
      userId: activeIdle.id,
      courseId: course.id,
      enrolledAt: isoDaysAgo(1),
    });
    h.createEnrollment({
      userId: revoked.id,
      courseId: course.id,
      enrolledAt: isoDaysAgo(1),
      revokedAt: isoDaysAgo(1),
    });
    h.createLessonProgress({
      userId: activeStarted.id,
      lessonId: firstLesson.id,
      status: LessonProgressStatus.Completed,
    });
    h.createLessonProgress({
      userId: revoked.id,
      lessonId: firstLesson.id,
      status: LessonProgressStatus.Completed,
    });
    h.createLessonProgress({
      userId: revoked.id,
      lessonId: secondLesson.id,
      status: LessonProgressStatus.Completed,
    });

    const payload = await loadAnalytics(
      instructor,
      `/instructor/analytics?range=7d&course=${course.id}`
    );

    expect(payload.audience.studentCount).toBe(2);
    expect(payload.progress).toEqual({
      enrolledCount: 2,
      totalLessons: 2,
      averageProgressPercent: 25,
      finishedCount: 0,
    });
    expect(payload.funnel?.enrolledCount).toBe(2);
    expect(payload.funnel?.modules[0]?.lessons).toEqual([
      expect.objectContaining({ lessonId: firstLesson.id, reachedCount: 1 }),
      expect.objectContaining({ lessonId: secondLesson.id, reachedCount: 0 }),
    ]);

    expect(
      h.db.select().from(refunds).where(eq(refunds.status, RefundStatus.Approved)).all()
    ).toEqual([]);
  });
});
