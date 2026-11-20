import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { setupRouteTestHarness } from "~/test/harness";
import {
  LessonProgressStatus,
  RefundStatus,
  UserRole,
  courses,
  enrollments,
  refunds,
} from "~/db/schema";
import { MemoryRouter } from "react-router";
import { loader as courseLoader } from "./courses.$slug";
import { action as refundAction } from "./courses.$slug.refund";
import Team from "./team";

const h = setupRouteTestHarness();

let courseSequence = 0;

function nextSlug() {
  courseSequence += 1;
  return `refund-eligibility-${courseSequence}`;
}

function daysAgo(days: number) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString();
}

function createRefundFixture(
  input: {
    lessonCount?: number;
    purchaseCreatedAt?: string;
    amountPaid?: number;
    country?: string | null;
    coursePrice?: number;
  } = {}
) {
  const instructor = h.createUser({ role: UserRole.Instructor });
  const learner = h.createUser({ role: UserRole.Student });
  const course = h.createPublishedCourse({
    instructorId: instructor.id,
    slug: nextSlug(),
    price: input.coursePrice ?? 10_000,
  });
  const module = h.createModule({ courseId: course.id });
  const lessonCount = input.lessonCount ?? 4;
  const lessons = Array.from({ length: lessonCount }, (_, index) =>
    h.createLesson({
      moduleId: module.id,
      title: `Lesson ${index + 1}`,
      position: index + 1,
      durationMinutes: 30,
    })
  );
  const purchase = h.createPurchase({
    userId: learner.id,
    courseId: course.id,
    amountPaid: input.amountPaid ?? 10_000,
    country: input.country ?? null,
    createdAt: input.purchaseCreatedAt ?? daysAgo(1),
  });
  const enrollment = h.createEnrollment({
    userId: learner.id,
    courseId: course.id,
    enrolledAt: purchase.createdAt,
  });

  return { instructor, learner, course, module, lessons, purchase, enrollment };
}

async function loadCourseForLearner(
  learner: { id: number },
  course: { slug: string }
) {
  const request = await h.buildAuthenticatedRequest(learner.id, {
    url: `http://localhost/courses/${course.slug}`,
  });
  return courseLoader({
    params: { slug: course.slug },
    request,
  } as Parameters<typeof courseLoader>[0]);
}

async function submitRefundForLearner(
  learner: { id: number },
  course: { slug: string }
) {
  const request = await h.buildAuthenticatedRequest(learner.id, {
    url: `http://localhost/courses/${course.slug}/refund`,
    method: "POST",
    formData: { reason: "The course was not the right fit for me." },
  });
  return refundAction({
    params: { slug: course.slug },
    request,
  } as Parameters<typeof refundAction>[0]);
}

type ThrownResponseData = {
  init?: { status?: number };
  data?: unknown;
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

async function expectRedirect(work: Promise<unknown>, location: string) {
  const result = await work;
  if (!(result instanceof Response)) {
    throw new Error("Expected a redirect Response.");
  }

  expect(result.status).toBeGreaterThanOrEqual(300);
  expect(result.status).toBeLessThan(400);
  expect(result.headers.get("Location")).toBe(location);
}

function insertRefund(purchaseId: number, status: RefundStatus) {
  return h.db
    .insert(refunds)
    .values({
      purchaseId,
      status,
      reason: "The course was not the right fit for me.",
      amountRefunded: status === RefundStatus.Approved ? 10_000 : null,
      resolvedAt:
        status === RefundStatus.Requested ? null : new Date().toISOString(),
      declineReason:
        status === RefundStatus.Declined
          ? "The request does not meet the refund policy."
          : null,
    })
    .returning()
    .get();
}

describe("personal Refund Request eligibility route integration", () => {
  it("keeps read and write eligibility open through the fourteenth calendar day and closed after it", async () => {
    const within = createRefundFixture({ purchaseCreatedAt: daysAgo(14) });
    const withinPayload = await loadCourseForLearner(
      within.learner,
      within.course
    );
    expect(withinPayload.refundOffer?.amount).toBe(within.purchase.amountPaid);

    const emailLog = vi.spyOn(console, "log").mockImplementation(() => {});
    await expectRedirect(
      submitRefundForLearner(within.learner, within.course),
      "/settings"
    );
    emailLog.mockRestore();

    const outside = createRefundFixture({ purchaseCreatedAt: daysAgo(15) });
    const outsidePayload = await loadCourseForLearner(
      outside.learner,
      outside.course
    );
    expect(outsidePayload.refundOffer).toBeNull();
    await expectThrownStatus(
      submitRefundForLearner(outside.learner, outside.course),
      403
    );
  });

  it("requires lesson completion to stay strictly below 50% on both loader and action", async () => {
    const below = createRefundFixture({ lessonCount: 3 });
    h.createLessonProgress({
      userId: below.learner.id,
      lessonId: below.lessons[0].id,
      status: LessonProgressStatus.Completed,
    });
    const belowPayload = await loadCourseForLearner(below.learner, below.course);
    expect(belowPayload.refundOffer?.amount).toBe(below.purchase.amountPaid);

    const emailLog = vi.spyOn(console, "log").mockImplementation(() => {});
    await expectRedirect(
      submitRefundForLearner(below.learner, below.course),
      "/settings"
    );
    emailLog.mockRestore();

    const atLimit = createRefundFixture({ lessonCount: 2 });
    h.createLessonProgress({
      userId: atLimit.learner.id,
      lessonId: atLimit.lessons[0].id,
      status: LessonProgressStatus.Completed,
    });
    const atLimitPayload = await loadCourseForLearner(
      atLimit.learner,
      atLimit.course
    );
    expect(atLimitPayload.refundOffer).toBeNull();
    await expectThrownStatus(
      submitRefundForLearner(atLimit.learner, atLimit.course),
      403
    );
  });

  it("counts duplicate lesson completion rows once when enforcing the completion threshold", async () => {
    const fixture = createRefundFixture({ lessonCount: 3 });
    h.createLessonProgress({
      userId: fixture.learner.id,
      lessonId: fixture.lessons[0].id,
      status: LessonProgressStatus.Completed,
    });
    h.createLessonProgress({
      userId: fixture.learner.id,
      lessonId: fixture.lessons[0].id,
      status: LessonProgressStatus.Completed,
    });

    const payload = await loadCourseForLearner(fixture.learner, fixture.course);
    expect(payload.refundOffer?.amount).toBe(fixture.purchase.amountPaid);

    const emailLog = vi.spyOn(console, "log").mockImplementation(() => {});
    await expectRedirect(
      submitRefundForLearner(fixture.learner, fixture.course),
      "/settings"
    );
    emailLog.mockRestore();
  });

  it("requires total watch time to stay strictly below two hours using furthest position per lesson", async () => {
    const below = createRefundFixture({ lessonCount: 1 });
    h.createVideoWatchEvent({
      userId: below.learner.id,
      lessonId: below.lessons[0].id,
      positionSeconds: 3_600,
    });
    h.createVideoWatchEvent({
      userId: below.learner.id,
      lessonId: below.lessons[0].id,
      positionSeconds: 7_199,
    });
    const belowPayload = await loadCourseForLearner(below.learner, below.course);
    expect(belowPayload.refundOffer?.amount).toBe(below.purchase.amountPaid);

    const emailLog = vi.spyOn(console, "log").mockImplementation(() => {});
    await expectRedirect(
      submitRefundForLearner(below.learner, below.course),
      "/settings"
    );
    emailLog.mockRestore();

    const atLimit = createRefundFixture({ lessonCount: 2 });
    h.createVideoWatchEvent({
      userId: atLimit.learner.id,
      lessonId: atLimit.lessons[0].id,
      positionSeconds: 3_600,
    });
    h.createVideoWatchEvent({
      userId: atLimit.learner.id,
      lessonId: atLimit.lessons[1].id,
      positionSeconds: 3_600,
    });
    const atLimitPayload = await loadCourseForLearner(
      atLimit.learner,
      atLimit.course
    );
    expect(atLimitPayload.refundOffer).toBeNull();
    await expectThrownStatus(
      submitRefundForLearner(atLimit.learner, atLimit.course),
      403
    );
  });

  it("uses the Purchase amountPaid for loader offers and the confirmation email after price changes", async () => {
    const personal = createRefundFixture({ amountPaid: 7_500, coursePrice: 10_000 });
    h.db
      .update(courses)
      .set({ price: 20_000 })
      .where(eq(courses.id, personal.course.id))
      .run();

    const personalPayload = await loadCourseForLearner(
      personal.learner,
      personal.course
    );
    expect(personalPayload.refundOffer?.amount).toBe(7_500);

    const emailLog = vi.spyOn(console, "log").mockImplementation(() => {});
    await expectRedirect(
      submitRefundForLearner(personal.learner, personal.course),
      "/settings"
    );
    expect(emailLog).toHaveBeenCalledWith(
      expect.stringContaining("The requested refund is for $75.00")
    );
    emailLog.mockRestore();

    const ppp = createRefundFixture({
      amountPaid: 5_000,
      country: "IN",
      coursePrice: 10_000,
    });
    h.db
      .update(courses)
      .set({ price: 20_000 })
      .where(eq(courses.id, ppp.course.id))
      .run();
    const pppPayload = await loadCourseForLearner(ppp.learner, ppp.course);
    expect(pppPayload.refundOffer?.amount).toBe(5_000);
  });

  it("excludes claimed and unclaimed team Purchases from self-service refunds on loader and action", async () => {
    const unclaimed = createRefundFixture();
    h.createTeamWithCoupons({
      adminUserId: unclaimed.learner.id,
      courseId: unclaimed.course.id,
      purchaseId: unclaimed.purchase.id,
      quantity: 1,
      redeemedByUserId: null,
    });
    const unclaimedPayload = await loadCourseForLearner(
      unclaimed.learner,
      unclaimed.course
    );
    expect(unclaimedPayload.refundOffer).toBeNull();
    await expectThrownStatus(
      submitRefundForLearner(unclaimed.learner, unclaimed.course),
      403
    );

    const claimed = createRefundFixture();
    h.createTeamWithCoupons({
      adminUserId: claimed.learner.id,
      courseId: claimed.course.id,
      purchaseId: claimed.purchase.id,
      quantity: 1,
      redeemedByUserId: claimed.learner.id,
    });
    const claimedPayload = await loadCourseForLearner(
      claimed.learner,
      claimed.course
    );
    expect(claimedPayload.refundOffer).toBeNull();
    await expectThrownStatus(
      submitRefundForLearner(claimed.learner, claimed.course),
      403
    );
  });

  it("blocks duplicate Refund Requests of any status on both loader and action", async () => {
    for (const status of [
      RefundStatus.Requested,
      RefundStatus.Approved,
      RefundStatus.Declined,
    ]) {
      const fixture = createRefundFixture();
      insertRefund(fixture.purchase.id, status);

      const payload = await loadCourseForLearner(fixture.learner, fixture.course);
      expect(payload.refundOffer).toBeNull();
      await expectThrownStatus(
        submitRefundForLearner(fixture.learner, fixture.course),
        409
      );
    }
  });

  it("counts retained cumulative progress against a later re-purchase", async () => {
    const fixture = createRefundFixture({ lessonCount: 2, purchaseCreatedAt: daysAgo(10) });
    insertRefund(fixture.purchase.id, RefundStatus.Approved);
    h.db
      .update(enrollments)
      .set({ revokedAt: daysAgo(5) })
      .where(eq(enrollments.id, fixture.enrollment.id))
      .run();
    h.createLessonProgress({
      userId: fixture.learner.id,
      lessonId: fixture.lessons[0].id,
      status: LessonProgressStatus.Completed,
    });

    const newPurchase = h.createPurchase({
      userId: fixture.learner.id,
      courseId: fixture.course.id,
      amountPaid: 10_000,
      country: "US",
      createdAt: daysAgo(1),
    });
    h.createEnrollment({
      userId: fixture.learner.id,
      courseId: fixture.course.id,
      enrolledAt: newPurchase.createdAt,
    });

    const payload = await loadCourseForLearner(fixture.learner, fixture.course);
    expect(payload.refundOffer).toBeNull();
    await expectThrownStatus(
      submitRefundForLearner(fixture.learner, fixture.course),
      403
    );

    const refundsForNewPurchase = h.db
      .select()
      .from(refunds)
      .where(eq(refunds.purchaseId, newPurchase.id))
      .all();
    expect(refundsForNewPurchase).toEqual([]);
  });

  it("renders support email guidance for team Refunds", () => {
    const admin = h.createUser({ role: UserRole.Student });
    const fixture = createRefundFixture();
    const teamPurchase = h.createPurchase({
      userId: admin.id,
      courseId: fixture.course.id,
      amountPaid: 20_000,
    });
    h.createTeamWithCoupons({
      adminUserId: admin.id,
      courseId: fixture.course.id,
      purchaseId: teamPurchase.id,
      quantity: 1,
    });

    const markup = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(Team, {
          loaderData: { courseStats: [], couponRows: [] },
        } as unknown as Parameters<typeof Team>[0])
      )
    );
    expect(markup).toContain("support@cadence.dev");
    expect(markup).toContain("team Refund");
  });
});
