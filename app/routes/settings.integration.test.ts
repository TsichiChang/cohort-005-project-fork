import { describe, expect, it } from "vitest";
import { setupRouteTestHarness } from "~/test/harness";
import { RefundStatus, UserRole, refunds } from "~/db/schema";
import { loader as settingsLoader } from "./settings";

const h = setupRouteTestHarness();

function daysAgo(days: number) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString();
}

describe("settings Refund Request history loader", () => {
  it("returns the signed-in learner's Pending, Approved, and Declined Refund Requests newest first", async () => {
    const admin = h.createUser({ role: UserRole.Admin });
    const learner = h.createUser({ role: UserRole.Student });
    const otherLearner = h.createUser({ role: UserRole.Student });
    const instructor = h.createUser({ role: UserRole.Instructor });

    const pendingCourse = h.createPublishedCourse({
      instructorId: instructor.id,
      title: "Pending Course",
      slug: "settings-pending-course",
    });
    const approvedCourse = h.createPublishedCourse({
      instructorId: instructor.id,
      title: "Approved Course",
      slug: "settings-approved-course",
    });
    const declinedCourse = h.createPublishedCourse({
      instructorId: instructor.id,
      title: "Declined Course",
      slug: "settings-declined-course",
    });
    const otherCourse = h.createPublishedCourse({
      instructorId: instructor.id,
      title: "Other Learner Course",
      slug: "settings-other-learner-course",
    });

    const pendingPurchase = h.createPurchase({
      userId: learner.id,
      courseId: pendingCourse.id,
      amountPaid: 1_234,
    });
    const approvedPurchase = h.createPurchase({
      userId: learner.id,
      courseId: approvedCourse.id,
      amountPaid: 4_200,
    });
    const declinedPurchase = h.createPurchase({
      userId: learner.id,
      courseId: declinedCourse.id,
      amountPaid: 8_765,
    });
    const otherPurchase = h.createPurchase({
      userId: otherLearner.id,
      courseId: otherCourse.id,
      amountPaid: 9_999,
    });
    const approvedRequestedAt = daysAgo(5);
    const approvedResolvedAt = daysAgo(4);
    const pendingRequestedAt = daysAgo(1);
    const declinedRequestedAt = daysAgo(3);
    const declinedResolvedAt = daysAgo(2);

    h.db
      .insert(refunds)
      .values([
        {
          purchaseId: approvedPurchase.id,
          status: RefundStatus.Approved,
          reason: "I expected more advanced material.",
          amountRefunded: 4_200,
          requestedAt: approvedRequestedAt,
          resolvedAt: approvedResolvedAt,
          resolvedByUserId: admin.id,
        },
        {
          purchaseId: pendingPurchase.id,
          status: RefundStatus.Requested,
          reason: "I signed up for the wrong course.",
          requestedAt: pendingRequestedAt,
        },
        {
          purchaseId: declinedPurchase.id,
          status: RefundStatus.Declined,
          reason: "The examples were not a fit for my project.",
          requestedAt: declinedRequestedAt,
          resolvedAt: declinedResolvedAt,
          resolvedByUserId: admin.id,
          declineReason: "Course materials were substantially accessed.",
        },
        {
          purchaseId: otherPurchase.id,
          status: RefundStatus.Requested,
          reason: "This belongs to another learner.",
          requestedAt: daysAgo(0),
        },
      ])
      .run();

    const request = await h.buildAuthenticatedRequest(learner, {
      url: "http://localhost/settings",
    });
    const payload = await settingsLoader({
      params: {},
      request,
    } as Parameters<typeof settingsLoader>[0]);

    expect(payload.refundRequests).toEqual([
      expect.objectContaining({
        courseTitle: "Pending Course",
        courseSlug: "settings-pending-course",
        status: RefundStatus.Requested,
        amount: 1_234,
        amountPaid: 1_234,
        amountRefunded: null,
        reason: "I signed up for the wrong course.",
        requestedAt: pendingRequestedAt,
        resolvedAt: null,
        declineReason: null,
      }),
      expect.objectContaining({
        courseTitle: "Declined Course",
        courseSlug: "settings-declined-course",
        status: RefundStatus.Declined,
        amount: 8_765,
        amountPaid: 8_765,
        amountRefunded: null,
        reason: "The examples were not a fit for my project.",
        requestedAt: declinedRequestedAt,
        resolvedAt: declinedResolvedAt,
        declineReason: "Course materials were substantially accessed.",
      }),
      expect.objectContaining({
        courseTitle: "Approved Course",
        courseSlug: "settings-approved-course",
        status: RefundStatus.Approved,
        amount: 4_200,
        amountPaid: 4_200,
        amountRefunded: 4_200,
        reason: "I expected more advanced material.",
        requestedAt: approvedRequestedAt,
        resolvedAt: approvedResolvedAt,
        declineReason: null,
      }),
    ]);
  });
});
