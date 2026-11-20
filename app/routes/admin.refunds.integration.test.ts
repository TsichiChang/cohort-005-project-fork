import { describe, expect, it, vi } from "vitest";
import { and, eq, isNull, sql } from "drizzle-orm";
import { setupRouteTestHarness } from "~/test/harness";
import {
  RefundStatus,
  UserRole,
  comments,
  courseRatings,
  courses,
  enrollments,
  lessonProgress,
  purchases,
  quizAttempts,
  quizzes,
  refunds,
  videoWatchEvents,
} from "~/db/schema";
import { loader as layoutLoader } from "./layout.app";
import {
  action as purchaseAction,
  loader as purchaseLoader,
} from "./courses.$slug.purchase";
import { loader as courseLoader } from "./courses.$slug";
import { loader as dashboardLoader } from "./dashboard";
import { loader as lessonLoader } from "./courses.$slug.lessons.$lessonId";
import { action as requestRefundAction } from "./courses.$slug.refund";
import { action as refundsAction, loader as refundsLoader } from "./admin.refunds";

const h = setupRouteTestHarness();

function daysAgo(days: number) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString();
}

function statusOf(result: unknown) {
  if (typeof result !== "object" || result === null) return null;
  if (
    "status" in result &&
    typeof (result as { status?: unknown }).status === "number"
  ) {
    return (result as { status: number }).status;
  }
  if (
    "init" in result &&
    typeof (result as { init?: unknown }).init === "object" &&
    (result as { init?: unknown }).init !== null &&
    "status" in (result as { init: { status?: unknown } }).init &&
    typeof (result as { init: { status?: unknown } }).init.status === "number"
  ) {
    return (result as { init: { status: number } }).init.status;
  }
  return null;
}

async function expectThrownStatus(work: Promise<unknown>, status: number) {
  let result: unknown;
  try {
    result = await work;
  } catch (error) {
    result = error;
  }

  expect(statusOf(result)).toBe(status);
  return result;
}

async function expectRedirect(work: Promise<unknown>) {
  let result: unknown;
  try {
    result = await work;
  } catch (error) {
    result = error;
  }

  if (result instanceof Response) {
    expect(result.status).toBeGreaterThanOrEqual(300);
    expect(result.status).toBeLessThan(400);
    return result;
  }

  throw new Error("Expected a redirect response.");
}

let suffix = 0;

function nextSlug() {
  suffix += 1;
  return `refundable-${suffix}`;
}

function createReviewFixture(input: { status?: RefundStatus } = {}) {
  const fixtureSlug = nextSlug();
  const admin = h.createUser({ role: UserRole.Admin, name: "Admin Reviewer" });
  const instructor = h.createUser({ role: UserRole.Instructor });
  const learner = h.createUser({
    role: UserRole.Student,
    name: "Learner One",
    email: `${fixtureSlug}@example.com`,
  });
  const course = h.createPublishedCourse({
    instructorId: instructor.id,
    title: "Refundable Course",
    slug: fixtureSlug,
    price: 20_000,
  });
  const module = h.createModule({ courseId: course.id });
  const firstLesson = h.createLesson({ moduleId: module.id, durationMinutes: 30 });
  const secondLesson = h.createLesson({ moduleId: module.id, durationMinutes: 30 });
  const purchase = h.createPurchase({
    userId: learner.id,
    courseId: course.id,
    amountPaid: 12_000,
    country: "IN",
    createdAt: daysAgo(4),
  });
  h.createEnrollment({
    userId: learner.id,
    courseId: course.id,
    enrolledAt: purchase.createdAt,
  });
  const status = input.status ?? RefundStatus.Requested;
  const refund = h.db
    .insert(refunds)
    .values({
      purchaseId: purchase.id,
      status,
      reason: "I expected more advanced material for this course.",
      amountRefunded: status === RefundStatus.Approved ? purchase.amountPaid : null,
      declineReason:
        status === RefundStatus.Declined
          ? "The course has already been substantially consumed."
          : null,
      requestedAt: daysAgo(3),
      resolvedAt: status === RefundStatus.Requested ? null : daysAgo(2),
      resolvedByUserId: status === RefundStatus.Requested ? null : admin.id,
    })
    .returning()
    .get();

  return { admin, instructor, learner, course, module, firstLesson, secondLesson, purchase, refund };
}

function countRows(table: typeof lessonProgress | typeof videoWatchEvents | typeof quizAttempts | typeof comments | typeof courseRatings) {
  const result = h.db.select({ count: sql<number>`count(*)` }).from(table).get();
  return result?.count ?? 0;
}

describe("Admin Refund Requests route", () => {
  it("rejects signed-out, student, and instructor loader/action requests", async () => {
    const { refund } = createReviewFixture();

    await expectThrownStatus(
      refundsLoader({
        params: {},
        request: new Request("http://localhost/admin/refunds"),
      } as Parameters<typeof refundsLoader>[0]),
      401
    );
    await expectThrownStatus(
      refundsAction({
        params: {},
        request: new Request("http://localhost/admin/refunds", {
          method: "POST",
          body: new URLSearchParams({ intent: "approve", refundId: String(refund.id) }),
        }),
      } as Parameters<typeof refundsAction>[0]),
      401
    );

    for (const role of [UserRole.Student, UserRole.Instructor]) {
      const user = h.createUser({ role });
      const loaderRequest = await h.buildAuthenticatedRequest(user, {
        url: "http://localhost/admin/refunds",
      });
      await expectThrownStatus(
        refundsLoader({ params: {}, request: loaderRequest } as Parameters<
          typeof refundsLoader
        >[0]),
        403
      );

      const actionRequest = await h.buildAuthenticatedRequest(user, {
        url: "http://localhost/admin/refunds",
        method: "POST",
        formData: { intent: "approve", refundId: refund.id },
      });
      await expectThrownStatus(
        refundsAction({ params: {}, request: actionRequest } as Parameters<
          typeof refundsAction
        >[0]),
        403
      );
    }
  });

  it("returns the live pending Refund Request count for the Admin sidebar badge", async () => {
    const { admin } = createReviewFixture();
    createReviewFixture();
    createReviewFixture({ status: RefundStatus.Approved });

    const request = await h.buildAuthenticatedRequest(admin, {
      url: "http://localhost/dashboard",
    });
    const payload = await layoutLoader({
      params: {},
      request,
    } as Parameters<typeof layoutLoader>[0]);

    expect(payload.pendingRefundCount).toBe(2);
  });

  it("filters Refund Requests by URL status tabs and defaults to Pending", async () => {
    const { admin, refund: pendingRefund } = createReviewFixture();
    const { refund: approvedRefund } = createReviewFixture({ status: RefundStatus.Approved });
    const { refund: declinedRefund } = createReviewFixture({ status: RefundStatus.Declined });

    const defaultRequest = await h.buildAuthenticatedRequest(admin, {
      url: "http://localhost/admin/refunds",
    });
    const defaultPayload = await refundsLoader({
      params: {},
      request: defaultRequest,
    } as Parameters<typeof refundsLoader>[0]);
    expect(defaultPayload.statusFilter).toBe("pending");
    expect(defaultPayload.requests.map((request) => request.id)).toEqual([
      pendingRefund.id,
    ]);

    const approvedRequest = await h.buildAuthenticatedRequest(admin, {
      url: "http://localhost/admin/refunds?status=approved",
    });
    const approvedPayload = await refundsLoader({
      params: {},
      request: approvedRequest,
    } as Parameters<typeof refundsLoader>[0]);
    expect(approvedPayload.requests.map((request) => request.id)).toEqual([
      approvedRefund.id,
    ]);

    const declinedRequest = await h.buildAuthenticatedRequest(admin, {
      url: "http://localhost/admin/refunds?status=declined",
    });
    const declinedPayload = await refundsLoader({
      params: {},
      request: declinedRequest,
    } as Parameters<typeof refundsLoader>[0]);
    expect(declinedPayload.requests.map((request) => request.id)).toEqual([
      declinedRefund.id,
    ]);

    const allRequest = await h.buildAuthenticatedRequest(admin, {
      url: "http://localhost/admin/refunds?status=all",
    });
    const allPayload = await refundsLoader({
      params: {},
      request: allRequest,
    } as Parameters<typeof refundsLoader>[0]);
    expect(allPayload.requests.map((request) => request.id).sort()).toEqual(
      [pendingRefund.id, approvedRefund.id, declinedRefund.id].sort()
    );
  });

  it("shows the PPP badge signal for discounted-country Purchases", async () => {
    const { admin, refund } = createReviewFixture();

    const request = await h.buildAuthenticatedRequest(admin, {
      url: "http://localhost/admin/refunds",
    });
    const payload = await refundsLoader({
      params: {},
      request,
    } as Parameters<typeof refundsLoader>[0]);

    const row = payload.requests.find((request) => request.id === refund.id);
    expect(row?.purchase.pppCountry).toBe("IN");
  });

  it("does not show the PPP badge signal for full-price tier-1 Purchases", async () => {
    const { admin, purchase, refund } = createReviewFixture();
    h.db
      .update(purchases)
      .set({ amountPaid: 20_000, country: "US" })
      .where(eq(purchases.id, purchase.id))
      .run();

    const request = await h.buildAuthenticatedRequest(admin, {
      url: "http://localhost/admin/refunds",
    });
    const payload = await refundsLoader({
      params: {},
      request,
    } as Parameters<typeof refundsLoader>[0]);

    const row = payload.requests.find((request) => request.id === refund.id);
    expect(row?.purchase.pppCountry).toBeNull();
  });

  it("does not add the PPP badge signal to a full-price tier-1 Purchase after the Course price rises", async () => {
    const { admin, course, purchase, refund } = createReviewFixture();
    h.db
      .update(purchases)
      .set({ amountPaid: 20_000, country: "US" })
      .where(eq(purchases.id, purchase.id))
      .run();
    h.db
      .update(courses)
      .set({ price: 30_000 })
      .where(eq(courses.id, course.id))
      .run();

    const request = await h.buildAuthenticatedRequest(admin, {
      url: "http://localhost/admin/refunds",
    });
    const payload = await refundsLoader({
      params: {},
      request,
    } as Parameters<typeof refundsLoader>[0]);

    const row = payload.requests.find((request) => request.id === refund.id);
    expect(row?.purchase.pppCountry).toBeNull();
  });

  it("counts duplicate lesson completion rows once in the Admin learning snapshot", async () => {
    const { admin, learner, firstLesson, refund } = createReviewFixture();
    h.createLessonProgress({ userId: learner.id, lessonId: firstLesson.id });
    h.createLessonProgress({ userId: learner.id, lessonId: firstLesson.id });

    const request = await h.buildAuthenticatedRequest(admin, {
      url: "http://localhost/admin/refunds",
    });
    const payload = await refundsLoader({
      params: {},
      request,
    } as Parameters<typeof refundsLoader>[0]);

    const row = payload.requests.find((request) => request.id === refund.id);
    expect(row?.snapshot.completedLessons).toBe(1);
    expect(row?.snapshot.totalLessons).toBe(2);
    expect(row?.snapshot.completionRatio).toBe(50);
  });

  it("approves atomically, revokes the active Enrollment, preserves learning history, and logs email", async () => {
    const { admin, learner, course, firstLesson, secondLesson, purchase, refund } =
      createReviewFixture();
    h.createLessonProgress({ userId: learner.id, lessonId: firstLesson.id });
    h.createLessonProgress({ userId: learner.id, lessonId: secondLesson.id });
    h.createVideoWatchEvent({
      userId: learner.id,
      lessonId: firstLesson.id,
      positionSeconds: 450,
    });
    const quiz = h.db
      .insert(quizzes)
      .values({ lessonId: firstLesson.id, title: "Quiz", passingScore: 0.8 })
      .returning()
      .get();
    h.db.insert(quizAttempts).values({
      userId: learner.id,
      quizId: quiz.id,
      score: 1,
      passed: true,
    }).run();
    h.db.insert(comments).values({
      lessonId: firstLesson.id,
      userId: learner.id,
      body: "This comment should remain.",
    }).run();
    h.db.insert(courseRatings).values({
      userId: learner.id,
      courseId: course.id,
      rating: 5,
    }).run();
    const countsBefore = {
      progress: countRows(lessonProgress),
      watchEvents: countRows(videoWatchEvents),
      quizAttempts: countRows(quizAttempts),
      comments: countRows(comments),
      ratings: countRows(courseRatings),
    };
    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    const request = await h.buildAuthenticatedRequest(admin, {
      url: "http://localhost/admin/refunds",
      method: "POST",
      formData: { intent: "approve", refundId: refund.id },
    });
    await refundsAction({ params: {}, request } as Parameters<
      typeof refundsAction
    >[0]);

    const updatedRefund = h.db
      .select()
      .from(refunds)
      .where(eq(refunds.id, refund.id))
      .get();
    expect(updatedRefund?.status).toBe(RefundStatus.Approved);
    expect(updatedRefund?.amountRefunded).toBe(purchase.amountPaid);
    expect(updatedRefund?.resolvedByUserId).toBe(admin.id);
    expect(updatedRefund?.resolvedAt).not.toBeNull();

    const activeEnrollment = h.db
      .select()
      .from(enrollments)
      .where(
        and(
          eq(enrollments.userId, learner.id),
          eq(enrollments.courseId, course.id),
          isNull(enrollments.revokedAt)
        )
      )
      .get();
    expect(activeEnrollment).toBeUndefined();
    const revokedEnrollment = h.db
      .select()
      .from(enrollments)
      .where(
        and(eq(enrollments.userId, learner.id), eq(enrollments.courseId, course.id))
      )
      .get();
    expect(revokedEnrollment?.revokedAt).toBe(updatedRefund?.resolvedAt);

    expect(countRows(lessonProgress)).toBe(countsBefore.progress);
    expect(countRows(videoWatchEvents)).toBe(countsBefore.watchEvents);
    expect(countRows(quizAttempts)).toBe(countsBefore.quizAttempts);
    expect(countRows(comments)).toBe(countsBefore.comments);
    expect(countRows(courseRatings)).toBe(countsBefore.ratings);
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining(`[email] to=${learner.email} subject=Refund approved — Refundable Course`)
    );
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("$120.00"));
    consoleSpy.mockRestore();
  });

  it.each([
    { label: "blank", declineReason: "     " },
    { label: "under-10", declineReason: "Too short" },
    { label: "over-1000", declineReason: "A".repeat(1001) },
  ])(
    "rejects $label decline reasons without changing the Refund Request",
    async ({ declineReason }) => {
      const { admin, refund } = createReviewFixture();
      const before = h.db.select().from(refunds).where(eq(refunds.id, refund.id)).get();
      const request = await h.buildAuthenticatedRequest(admin, {
        url: "http://localhost/admin/refunds",
        method: "POST",
        formData: { intent: "decline", refundId: refund.id, declineReason },
      });

      const result = await refundsAction({ params: {}, request } as Parameters<
        typeof refundsAction
      >[0]);

      expect(statusOf(result)).toBe(400);
      expect(result).toMatchObject({ data: { errors: { declineReason: expect.any(String) } } });
      const after = h.db.select().from(refunds).where(eq(refunds.id, refund.id)).get();
      expect(after).toEqual(before);
    }
  );

  it("declines atomically, keeps amountRefunded null, restores access, and logs the exact reason", async () => {
    const { admin, learner, course, firstLesson, refund } = createReviewFixture();
    const declineReason =
      "Course materials or repositories already accessed; refund policy no longer applies.";
    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    try {
      const request = await h.buildAuthenticatedRequest(admin, {
        url: "http://localhost/admin/refunds",
        method: "POST",
        formData: {
          intent: "decline",
          refundId: refund.id,
          declineReason: `  ${declineReason}  `,
        },
      });
      await refundsAction({ params: {}, request } as Parameters<
        typeof refundsAction
      >[0]);

      const updatedRefund = h.db
        .select()
        .from(refunds)
        .where(eq(refunds.id, refund.id))
        .get();
      expect(updatedRefund?.status).toBe(RefundStatus.Declined);
      expect(updatedRefund?.declineReason).toBe(declineReason);
      expect(updatedRefund?.amountRefunded).toBeNull();
      expect(updatedRefund?.resolvedByUserId).toBe(admin.id);
      expect(updatedRefund?.resolvedAt).not.toBeNull();

      const activeEnrollment = h.db
        .select()
        .from(enrollments)
        .where(
          and(
            eq(enrollments.userId, learner.id),
            eq(enrollments.courseId, course.id),
            isNull(enrollments.revokedAt)
          )
        )
        .get();
      expect(activeEnrollment).toBeDefined();

      const courseRequest = await h.buildAuthenticatedRequest(learner, {
        url: `http://localhost/courses/${course.slug}`,
      });
      const coursePayload = await courseLoader({
        params: { slug: course.slug },
        request: courseRequest,
      } as Parameters<typeof courseLoader>[0]);
      expect(coursePayload.enrolled).toBe(true);

      const lessonRequest = await h.buildAuthenticatedRequest(learner, {
        url: `http://localhost/courses/${course.slug}/lessons/${firstLesson.id}`,
      });
      const lessonPayload = await lessonLoader({
        params: { slug: course.slug, lessonId: String(firstLesson.id) },
        request: lessonRequest,
      } as Parameters<typeof lessonLoader>[0]);
      expect(lessonPayload.enrolled).toBe(true);
      expect(lessonPayload.canViewContent).toBe(true);

      const dashboardRequest = await h.buildAuthenticatedRequest(learner, {
        url: "http://localhost/dashboard",
      });
      const dashboardPayload = await dashboardLoader({
        params: {},
        request: dashboardRequest,
      } as Parameters<typeof dashboardLoader>[0]);
      expect(dashboardPayload.inProgressCourses.map((entry) => entry.courseId)).toContain(
        course.id
      );
      expect(JSON.stringify(dashboardPayload)).not.toContain("Refund Pending");

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          `[email] to=${learner.email} subject=Refund declined — Refundable Course`
        )
      );
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining(declineReason));
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it("keeps a declined Purchase ineligible for another Refund Request", async () => {
    const { admin, learner, course, refund } = createReviewFixture();
    const declineRequest = await h.buildAuthenticatedRequest(admin, {
      url: "http://localhost/admin/refunds",
      method: "POST",
      formData: {
        intent: "decline",
        refundId: refund.id,
        declineReason: "Insufficient or invalid refund reason for this Purchase.",
      },
    });
    await refundsAction({ params: {}, request: declineRequest } as Parameters<
      typeof refundsAction
    >[0]);

    const learnerRequest = await h.buildAuthenticatedRequest(learner, {
      url: `http://localhost/courses/${course.slug}/refund`,
      method: "POST",
      formData: { reason: "I would like to try requesting another Refund." },
    });

    await expectThrownStatus(
      requestRefundAction({
        params: { slug: course.slug },
        request: learnerRequest,
      } as Parameters<typeof requestRefundAction>[0]),
      409
    );

    const refundRows = h.db
      .select()
      .from(refunds)
      .where(eq(refunds.purchaseId, refund.purchaseId))
      .all();
    expect(refundRows).toHaveLength(1);
    expect(refundRows[0]?.status).toBe(RefundStatus.Declined);
  });

  it("lets the learner re-purchase after Admin approval", async () => {
    const { admin, learner, course, refund } = createReviewFixture();
    const approveRequest = await h.buildAuthenticatedRequest(admin, {
      url: "http://localhost/admin/refunds",
      method: "POST",
      formData: { intent: "approve", refundId: refund.id },
    });
    await refundsAction({ params: {}, request: approveRequest } as Parameters<
      typeof refundsAction
    >[0]);

    const loaderRequest = await h.buildAuthenticatedRequest(learner, {
      url: `http://localhost/courses/${course.slug}/purchase`,
      country: "US",
    });
    const purchasePayload = await purchaseLoader({
      params: { slug: course.slug },
      request: loaderRequest,
      url: new URL(loaderRequest.url),
    } as Parameters<typeof purchaseLoader>[0]);
    expect(purchasePayload.isEnrolled).toBe(false);

    const actionRequest = await h.buildAuthenticatedRequest(learner, {
      url: `http://localhost/courses/${course.slug}/purchase`,
      method: "POST",
      country: "US",
      formData: { intent: "confirm-purchase" },
    });
    const redirect = await expectRedirect(
      purchaseAction({
        params: { slug: course.slug },
        request: actionRequest,
      } as Parameters<typeof purchaseAction>[0])
    );
    expect(redirect.headers.get("Location")).toBe(`/courses/${course.slug}/welcome`);

    const purchaseRows = h.db
      .select()
      .from(purchases)
      .where(and(eq(purchases.userId, learner.id), eq(purchases.courseId, course.id)))
      .all();
    expect(purchaseRows).toHaveLength(2);

    const activeRows = h.db
      .select()
      .from(enrollments)
      .where(
        and(
          eq(enrollments.userId, learner.id),
          eq(enrollments.courseId, course.id),
          isNull(enrollments.revokedAt)
        )
      )
      .all();
    expect(activeRows).toHaveLength(1);
  });

  it.each([RefundStatus.Approved, RefundStatus.Declined])(
    "returns 409 without modifying %s Refund Requests when approving",
    async (status) => {
      const { admin, learner, course, refund } = createReviewFixture({ status });
      const before = h.db.select().from(refunds).where(eq(refunds.id, refund.id)).get();
      const request = await h.buildAuthenticatedRequest(admin, {
        url: "http://localhost/admin/refunds",
        method: "POST",
        formData: { intent: "approve", refundId: refund.id },
      });

      await expectThrownStatus(
        refundsAction({ params: {}, request } as Parameters<typeof refundsAction>[0]),
        409
      );

      const after = h.db.select().from(refunds).where(eq(refunds.id, refund.id)).get();
      expect(after).toEqual(before);
      const enrollment = h.db
        .select()
        .from(enrollments)
        .where(
          and(eq(enrollments.userId, learner.id), eq(enrollments.courseId, course.id))
        )
        .get();
      expect(enrollment?.revokedAt).toBeNull();
    }
  );

  it.each([RefundStatus.Approved, RefundStatus.Declined])(
    "returns 409 without modifying %s Refund Requests when declining",
    async (status) => {
      const { admin, learner, course, refund } = createReviewFixture({ status });
      const before = h.db.select().from(refunds).where(eq(refunds.id, refund.id)).get();
      const request = await h.buildAuthenticatedRequest(admin, {
        url: "http://localhost/admin/refunds",
        method: "POST",
        formData: {
          intent: "decline",
          refundId: refund.id,
          declineReason: "This resolved Refund Request should not be changed.",
        },
      });

      await expectThrownStatus(
        refundsAction({ params: {}, request } as Parameters<typeof refundsAction>[0]),
        409
      );

      const after = h.db.select().from(refunds).where(eq(refunds.id, refund.id)).get();
      expect(after).toEqual(before);
      const enrollment = h.db
        .select()
        .from(enrollments)
        .where(
          and(eq(enrollments.userId, learner.id), eq(enrollments.courseId, course.id))
        )
        .get();
      expect(enrollment?.revokedAt).toBeNull();
    }
  );
});
