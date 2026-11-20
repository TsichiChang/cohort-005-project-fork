import { describe, expect, it } from "vitest";
import { and, eq, isNull } from "drizzle-orm";
import { setupRouteTestHarness } from "~/test/harness";
import {
  RefundStatus,
  UserRole,
  enrollments,
  purchases,
  refunds,
} from "~/db/schema";
import { loader as courseLoader } from "./courses.$slug";
import { loader as dashboardLoader } from "./dashboard";
import { loader as lessonLoader } from "./courses.$slug.lessons.$lessonId";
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
