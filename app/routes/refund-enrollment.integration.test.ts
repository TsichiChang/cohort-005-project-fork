import { describe, expect, it, vi } from "vitest";
import { and, eq, isNull } from "drizzle-orm";
import { setupRouteTestHarness } from "~/test/harness";
import {
  RefundStatus,
  UserRole,
  enrollments,
  purchases,
  refunds,
  videoWatchEvents,
} from "~/db/schema";
import { loader as courseLoader } from "./courses.$slug";
import { loader as dashboardLoader } from "./dashboard";
import {
  action as lessonAction,
  loader as lessonLoader,
} from "./courses.$slug.lessons.$lessonId";
import { loader as moduleLoader } from "./courses.$slug.$moduleId";
import { action as refundAction } from "./courses.$slug.refund";
import { action as videoTrackingAction } from "./api.video-tracking";
import {
  action as purchaseAction,
  loader as purchaseLoader,
} from "./courses.$slug.purchase";
import { loader as instructorCourseLoader } from "./instructor.$courseId";

const h = setupRouteTestHarness();

function daysAgo(days: number) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString();
}

function createCourseFixture() {
  const instructor = h.createUser({ role: UserRole.Instructor });
  const learner = h.createUser({ role: UserRole.Student });
  const course = h.createPublishedCourse({
    instructorId: instructor.id,
    slug: `refund-course-${courseIdSuffix()}`,
    price: 10_000,
  });
  const module = h.createModule({ courseId: course.id });
  const lesson = h.createLesson({ moduleId: module.id, durationMinutes: 20 });
  return { instructor, learner, course, module, lesson };
}

let courseSequence = 0;
function courseIdSuffix() {
  courseSequence += 1;
  return courseSequence;
}

function recordApprovedRefund(purchaseId: number, amountRefunded: number) {
  return h.db
    .insert(refunds)
    .values({
      purchaseId,
      status: RefundStatus.Approved,
      reason: "The course was not the right fit for me.",
      amountRefunded,
      requestedAt: daysAgo(6),
      resolvedAt: daysAgo(5),
    })
    .returning()
    .get();
}

function recordRequestedRefund(purchaseId: number) {
  return h.db
    .insert(refunds)
    .values({
      purchaseId,
      status: RefundStatus.Requested,
      reason: "The course was not the right fit for me.",
      requestedAt: daysAgo(1),
    })
    .returning()
    .get();
}

async function submitRefundRequest(learnerId: number, slug: string) {
  const request = await h.buildAuthenticatedRequest(learnerId, {
    url: `http://localhost/courses/${slug}/refund`,
    method: "POST",
    formData: { reason: "The course was not the right fit for me." },
  });

  return refundAction({
    params: { slug },
    request,
  } as Parameters<typeof refundAction>[0]);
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

type ThrownResponseData = {
  init?: { status?: number };
};

function isThrownResponseData(error: unknown): error is ThrownResponseData {
  return typeof error === "object" && error !== null && "init" in error;
}

async function expectThrownStatus(work: Promise<unknown>, status: number) {
  let thrown: unknown;
  try {
    await work;
  } catch (error) {
    thrown = error;
  }

  if (thrown instanceof Response) {
    expect(thrown.status).toBe(status);
    return;
  }

  if (isThrownResponseData(thrown)) {
    expect(thrown.init?.status).toBe(status);
    return;
  }

  throw new Error("Expected the route to throw a response-like value.");
}

describe("pending Refund Request Enrollment pause route integration", () => {
  it("pauses learner content access immediately after Refund Request submission while keeping the Dashboard card visible", async () => {
    const { learner, course, module, lesson } = createCourseFixture();
    const purchase = h.createPurchase({
      userId: learner.id,
      courseId: course.id,
      amountPaid: 10_000,
      country: "US",
      createdAt: daysAgo(1),
    });
    h.createEnrollment({
      userId: learner.id,
      courseId: course.id,
      enrolledAt: purchase.createdAt,
    });

    const emailLog = vi.spyOn(console, "log").mockImplementation(() => {});
    await expectRedirect(submitRefundRequest(learner.id, course.slug));
    emailLog.mockRestore();

    const courseRequest = await h.buildAuthenticatedRequest(learner, {
      url: `http://localhost/courses/${course.slug}`,
    });
    const coursePayload = await courseLoader({
      params: { slug: course.slug },
      request: courseRequest,
    } as Parameters<typeof courseLoader>[0]);
    expect(coursePayload.enrolled).toBe(true);
    expect(coursePayload.refundPending).toBe(true);
    expect(coursePayload.canViewContent).toBe(false);

    const moduleRequest = await h.buildAuthenticatedRequest(learner, {
      url: `http://localhost/courses/${course.slug}/${module.id}`,
    });
    const modulePayload = await moduleLoader({
      params: { slug: course.slug, moduleId: String(module.id) },
      request: moduleRequest,
    } as Parameters<typeof moduleLoader>[0]);
    expect(modulePayload.enrolled).toBe(true);
    expect(modulePayload.refundPending).toBe(true);
    expect(modulePayload.canViewContent).toBe(false);

    const lessonRequest = await h.buildAuthenticatedRequest(learner, {
      url: `http://localhost/courses/${course.slug}/lessons/${lesson.id}`,
    });
    const lessonPayload = await lessonLoader({
      params: { slug: course.slug, lessonId: String(lesson.id) },
      request: lessonRequest,
    } as Parameters<typeof lessonLoader>[0]);
    expect(lessonPayload.enrolled).toBe(true);
    expect(lessonPayload.refundPending).toBe(true);
    expect(lessonPayload.canViewContent).toBe(false);
    expect(lessonPayload.contentHtml).toBeNull();

    const commentRequest = await h.buildAuthenticatedRequest(learner, {
      url: `http://localhost/courses/${course.slug}/lessons/${lesson.id}`,
      method: "POST",
      formData: {
        intent: "create-comment",
        body: "This should not post while access is paused.",
      },
    });
    await expectThrownStatus(
      lessonAction({
        params: { slug: course.slug, lessonId: String(lesson.id) },
        request: commentRequest,
      } as Parameters<typeof lessonAction>[0]),
      403
    );

    const videoRequest = await h.buildAuthenticatedRequest(learner, {
      url: "http://localhost/api/video-tracking",
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        lessonId: lesson.id,
        eventType: "progress",
        positionSeconds: 120,
      }),
    });
    await expectThrownStatus(
      videoTrackingAction({
        params: {},
        request: videoRequest,
      } as Parameters<typeof videoTrackingAction>[0]),
      403
    );
    expect(h.db.select().from(videoWatchEvents).all()).toEqual([]);

    const dashboardRequest = await h.buildAuthenticatedRequest(learner, {
      url: "http://localhost/dashboard",
    });
    const dashboardPayload = await dashboardLoader({
      params: {},
      request: dashboardRequest,
    } as Parameters<typeof dashboardLoader>[0]);
    expect(dashboardPayload.inProgressCourses).toHaveLength(1);
    expect(dashboardPayload.inProgressCourses[0]?.courseId).toBe(course.id);
    expect(dashboardPayload.inProgressCourses[0]?.refundPending).toBe(true);
  });

  it("keeps Enrollment access paused when a newer team Purchase exists after a pending Refund Request", async () => {
    const { learner, course, lesson } = createCourseFixture();
    const personalPurchase = h.createPurchase({
      userId: learner.id,
      courseId: course.id,
      amountPaid: 10_000,
      country: "US",
      createdAt: daysAgo(2),
    });
    h.createEnrollment({
      userId: learner.id,
      courseId: course.id,
      enrolledAt: personalPurchase.createdAt,
    });
    recordRequestedRefund(personalPurchase.id);

    const teamPurchase = h.createPurchase({
      userId: learner.id,
      courseId: course.id,
      amountPaid: 20_000,
      country: "US",
      createdAt: new Date().toISOString(),
    });
    h.createTeamWithCoupons({
      adminUserId: learner.id,
      courseId: course.id,
      purchaseId: teamPurchase.id,
      quantity: 2,
    });

    const courseRequest = await h.buildAuthenticatedRequest(learner, {
      url: `http://localhost/courses/${course.slug}`,
    });
    const coursePayload = await courseLoader({
      params: { slug: course.slug },
      request: courseRequest,
    } as Parameters<typeof courseLoader>[0]);
    expect(coursePayload.enrolled).toBe(true);
    expect(coursePayload.refundPending).toBe(true);
    expect(coursePayload.canViewContent).toBe(false);

    const lessonRequest = await h.buildAuthenticatedRequest(learner, {
      url: `http://localhost/courses/${course.slug}/lessons/${lesson.id}`,
    });
    const lessonPayload = await lessonLoader({
      params: { slug: course.slug, lessonId: String(lesson.id) },
      request: lessonRequest,
    } as Parameters<typeof lessonLoader>[0]);
    expect(lessonPayload.enrolled).toBe(true);
    expect(lessonPayload.refundPending).toBe(true);
    expect(lessonPayload.canViewContent).toBe(false);
    expect(lessonPayload.contentHtml).toBeNull();

    const dashboardRequest = await h.buildAuthenticatedRequest(learner, {
      url: "http://localhost/dashboard",
    });
    const dashboardPayload = await dashboardLoader({
      params: {},
      request: dashboardRequest,
    } as Parameters<typeof dashboardLoader>[0]);
    expect(dashboardPayload.inProgressCourses).toHaveLength(1);
    expect(dashboardPayload.inProgressCourses[0]?.courseId).toBe(course.id);
    expect(dashboardPayload.inProgressCourses[0]?.refundPending).toBe(true);
  });

  it("keeps learner access open when no pending Refund Request exists", async () => {
    const { learner, course, lesson } = createCourseFixture();
    const purchase = h.createPurchase({
      userId: learner.id,
      courseId: course.id,
      amountPaid: 10_000,
      country: "US",
    });
    h.createEnrollment({
      userId: learner.id,
      courseId: course.id,
      enrolledAt: purchase.createdAt,
    });

    const courseRequest = await h.buildAuthenticatedRequest(learner, {
      url: `http://localhost/courses/${course.slug}`,
    });
    const coursePayload = await courseLoader({
      params: { slug: course.slug },
      request: courseRequest,
    } as Parameters<typeof courseLoader>[0]);
    expect(coursePayload.enrolled).toBe(true);
    expect(coursePayload.refundPending).toBe(false);
    expect(coursePayload.canViewContent).toBe(true);

    const lessonRequest = await h.buildAuthenticatedRequest(learner, {
      url: `http://localhost/courses/${course.slug}/lessons/${lesson.id}`,
    });
    const lessonPayload = await lessonLoader({
      params: { slug: course.slug, lessonId: String(lesson.id) },
      request: lessonRequest,
    } as Parameters<typeof lessonLoader>[0]);
    expect(lessonPayload.refundPending).toBe(false);
    expect(lessonPayload.canViewContent).toBe(true);
    expect(lessonPayload.contentHtml).toContain("Lesson content");
  });

  it("leaves Admins and owning Instructors unaffected by a learner's pending Refund Request", async () => {
    const { instructor, learner, course, lesson } = createCourseFixture();
    const admin = h.createUser({ role: UserRole.Admin });
    const purchase = h.createPurchase({
      userId: learner.id,
      courseId: course.id,
      amountPaid: 10_000,
    });
    h.createEnrollment({ userId: learner.id, courseId: course.id });
    recordRequestedRefund(purchase.id);

    for (const staffUser of [instructor, admin]) {
      const request = await h.buildAuthenticatedRequest(staffUser, {
        url: `http://localhost/courses/${course.slug}/lessons/${lesson.id}`,
      });
      const payload = await lessonLoader({
        params: { slug: course.slug, lessonId: String(lesson.id) },
        request,
      } as Parameters<typeof lessonLoader>[0]);

      expect(payload.canViewContent).toBe(true);
      expect(payload.refundPending).toBe(false);
      expect(payload.contentHtml).toContain("Lesson content");
    }
  });

  it("restores content access as soon as a Refund Request is declined", async () => {
    const { learner, course, lesson } = createCourseFixture();
    const purchase = h.createPurchase({
      userId: learner.id,
      courseId: course.id,
      amountPaid: 10_000,
    });
    h.createEnrollment({ userId: learner.id, courseId: course.id });
    const refund = recordRequestedRefund(purchase.id);

    h.db
      .update(refunds)
      .set({
        status: RefundStatus.Declined,
        declineReason: "The request does not meet the refund policy.",
        resolvedAt: new Date().toISOString(),
      })
      .where(eq(refunds.id, refund.id))
      .run();

    const request = await h.buildAuthenticatedRequest(learner, {
      url: `http://localhost/courses/${course.slug}/lessons/${lesson.id}`,
    });
    const payload = await lessonLoader({
      params: { slug: course.slug, lessonId: String(lesson.id) },
      request,
    } as Parameters<typeof lessonLoader>[0]);

    expect(payload.enrolled).toBe(true);
    expect(payload.refundPending).toBe(false);
    expect(payload.canViewContent).toBe(true);
    expect(payload.contentHtml).toContain("Lesson content");
  });
});

describe("revoked Enrollment route integration", () => {
  it("treats a revoked Enrollment as unenrolled for lesson access, dashboard, and course detail", async () => {
    const { learner, course, lesson } = createCourseFixture();
    h.createPurchase({
      userId: learner.id,
      courseId: course.id,
      amountPaid: 10_000,
      country: "US",
    });
    h.createEnrollment({
      userId: learner.id,
      courseId: course.id,
      revokedAt: daysAgo(1),
    });
    h.createLessonProgress({ userId: learner.id, lessonId: lesson.id });

    const courseRequest = await h.buildAuthenticatedRequest(learner, {
      url: `http://localhost/courses/${course.slug}`,
    });
    const coursePayload = await courseLoader({
      params: { slug: course.slug },
      request: courseRequest,
    } as Parameters<typeof courseLoader>[0]);
    expect(coursePayload.enrolled).toBe(false);
    expect(coursePayload.refundOffer).toBeNull();

    const dashboardRequest = await h.buildAuthenticatedRequest(learner, {
      url: "http://localhost/dashboard",
    });
    const dashboardPayload = await dashboardLoader({
      params: {},
      request: dashboardRequest,
    } as Parameters<typeof dashboardLoader>[0]);
    expect(dashboardPayload.inProgressCourses).toEqual([]);
    expect(dashboardPayload.completedCourses).toEqual([]);

    const lessonRequest = await h.buildAuthenticatedRequest(learner, {
      url: `http://localhost/courses/${course.slug}/lessons/${lesson.id}`,
    });
    const lessonPayload = await lessonLoader({
      params: { slug: course.slug, lessonId: String(lesson.id) },
      request: lessonRequest,
    } as Parameters<typeof lessonLoader>[0]);
    expect(lessonPayload.enrolled).toBe(false);
    expect(lessonPayload.canViewContent).toBe(false);
  });

  it("excludes revoked Enrollments from instructor roster and enrollment counts", async () => {
    const { instructor, learner, course } = createCourseFixture();
    h.createEnrollment({
      userId: learner.id,
      courseId: course.id,
      revokedAt: daysAgo(1),
    });

    const request = await h.buildAuthenticatedRequest(instructor, {
      url: `http://localhost/instructor/${course.id}`,
    });
    const payload = await instructorCourseLoader({
      params: { courseId: String(course.id) },
      request,
    } as Parameters<typeof instructorCourseLoader>[0]);

    expect(payload.enrollmentCount).toBe(0);
    expect(payload.students).toEqual([]);
  });

  it("lets a learner re-purchase after revocation and keeps the revoked audit row", async () => {
    const { learner, course } = createCourseFixture();
    const oldPurchase = h.createPurchase({
      userId: learner.id,
      courseId: course.id,
      amountPaid: 5_000,
      country: "IN",
      createdAt: daysAgo(7),
    });
    recordApprovedRefund(oldPurchase.id, 5_000);
    h.createEnrollment({
      userId: learner.id,
      courseId: course.id,
      enrolledAt: daysAgo(7),
      revokedAt: daysAgo(5),
    });

    const loaderRequest = await h.buildAuthenticatedRequest(learner, {
      url: `http://localhost/courses/${course.slug}/purchase`,
      country: "US",
    });
    const loaderPayload = await purchaseLoader({
      params: { slug: course.slug },
      request: loaderRequest,
      url: new URL(loaderRequest.url),
    } as Parameters<typeof purchaseLoader>[0]);
    expect(loaderPayload.isEnrolled).toBe(false);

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
    expect(redirect.headers.get("Location")).toBe(
      `/courses/${course.slug}/welcome`
    );

    const purchaseRows = h.db
      .select()
      .from(purchases)
      .where(
        and(eq(purchases.userId, learner.id), eq(purchases.courseId, course.id))
      )
      .all();
    expect(purchaseRows).toHaveLength(2);

    const enrollmentRows = h.db
      .select()
      .from(enrollments)
      .where(
        and(
          eq(enrollments.userId, learner.id),
          eq(enrollments.courseId, course.id)
        )
      )
      .all();
    expect(enrollmentRows).toHaveLength(2);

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

  it("uses the latest non-refunded personal Purchase for PPP access", async () => {
    const { learner, course, lesson } = createCourseFixture();
    const refundedPppPurchase = h.createPurchase({
      userId: learner.id,
      courseId: course.id,
      amountPaid: 5_000,
      country: "IN",
      createdAt: daysAgo(10),
    });
    recordApprovedRefund(refundedPppPurchase.id, 5_000);
    h.createPurchase({
      userId: learner.id,
      courseId: course.id,
      amountPaid: 10_000,
      country: "US",
      createdAt: daysAgo(1),
    });
    h.createEnrollment({ userId: learner.id, courseId: course.id });

    const request = await h.buildAuthenticatedRequest(learner, {
      url: `http://localhost/courses/${course.slug}/lessons/${lesson.id}`,
      country: "DE",
    });
    const payload = await lessonLoader({
      params: { slug: course.slug, lessonId: String(lesson.id) },
      request,
    } as Parameters<typeof lessonLoader>[0]);

    expect(payload.enrolled).toBe(true);
    expect(payload.pppBlocked).toBe(false);
    expect(payload.pppPurchaseCountry).toBeNull();
    expect(payload.canViewContent).toBe(true);
  });
});
