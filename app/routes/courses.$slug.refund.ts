import { data, redirect } from "react-router";
import { z } from "zod";
import type { Route } from "./+types/courses.$slug.refund";
import { getCurrentUserId } from "~/lib/session";
import { db } from "~/db";
import { courses, refunds, users, RefundStatus } from "~/db/schema";
import { eq } from "drizzle-orm";
import { parseFormData, parseParams } from "~/lib/validation";
import {
  REFUND_WINDOW_DAYS,
  getPersonalRefundEligibility,
  type PersonalRefundEligibility,
  type PersonalRefundIneligibilityReason,
} from "~/lib/refund-eligibility.server";
import { formatPrice } from "~/lib/utils";

const refundParamsSchema = z.object({
  slug: z.string().min(1),
});

const refundActionSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(10, "Tell us a little more about why you are requesting a refund.")
    .max(1000, "Please keep your reason under 1000 characters."),
});

function getCourseBySlug(slug: string) {
  return db.select().from(courses).where(eq(courses.slug, slug)).get();
}

function firstIneligibilityReason(
  eligibility: PersonalRefundEligibility
): PersonalRefundIneligibilityReason {
  const [reason] = eligibility.reasons;
  return reason ?? "missing_purchase";
}

function ineligibilityMessage(reason: PersonalRefundIneligibilityReason) {
  switch (reason) {
    case "missing_purchase":
      return "You have not bought this course.";
    case "team_purchase":
      return "Team Purchases are handled by support instead of self-service Refund Requests.";
    case "prior_refund_request":
      return "This Purchase already has a Refund Request.";
    case "outside_refund_window":
      return `The ${REFUND_WINDOW_DAYS}-day refund window has closed.`;
    case "lesson_completion_limit_reached":
      return "You have completed too much of this course to request a refund.";
    case "watch_limit_reached":
      return "You have watched too much of this course to request a refund.";
  }
}

function ineligibilityStatus(reason: PersonalRefundIneligibilityReason) {
  return reason === "prior_refund_request" ? 409 : 403;
}

/**
 * The confirmation the learner gets in their inbox. There is no mail
 * transport wired up yet, so the built message goes to the server log.
 */
function buildRefundRequestEmail(input: {
  learnerName: string;
  learnerEmail: string;
  courseTitle: string;
  amount: number;
}) {
  return {
    to: input.learnerEmail,
    subject: `Refund request received — ${input.courseTitle}`,
    body: [
      `Hi ${input.learnerName},`,
      "",
      `We have received your refund request for "${input.courseTitle}".`,
      `The requested refund is for ${formatPrice(input.amount)}, the amount you paid.`,
      "",
      "Our team reviews every refund request by hand. You do not need to do anything else — we will email you again once it has been reviewed.",
      "",
      "— The Cadence team",
    ].join("\n"),
  };
}

export async function action({ params, request }: Route.ActionArgs) {
  const currentUserId = await getCurrentUserId(request);

  if (!currentUserId) {
    throw data("You must be logged in to request a refund.", { status: 401 });
  }

  const { slug } = parseParams(params, refundParamsSchema);
  const course = getCourseBySlug(slug);

  if (!course) {
    throw data("Course not found", { status: 404 });
  }

  const learner = db
    .select()
    .from(users)
    .where(eq(users.id, currentUserId))
    .get();

  if (!learner) {
    throw data("User not found", { status: 404 });
  }

  const formData = await request.formData();
  const parsed = parseFormData(formData, refundActionSchema);

  if (!parsed.success) {
    return data({ errors: parsed.errors }, { status: 400 });
  }

  const refundableAmount = db.transaction(() => {
    const eligibility = getPersonalRefundEligibility({
      userId: currentUserId,
      courseId: course.id,
    });

    if (!eligibility.eligible) {
      const reason = firstIneligibilityReason(eligibility);
      throw data(ineligibilityMessage(reason), {
        status: ineligibilityStatus(reason),
      });
    }

    if (eligibility.purchase === null || eligibility.refundableAmount === null) {
      throw data("You have not bought this course.", { status: 403 });
    }

    db.insert(refunds)
      .values({
        purchaseId: eligibility.purchase.id,
        status: RefundStatus.Requested,
        reason: parsed.data.reason,
      })
      .returning()
      .get();

    return eligibility.refundableAmount;
  });

  const email = buildRefundRequestEmail({
    learnerName: learner.name,
    learnerEmail: learner.email,
    courseTitle: course.title,
    amount: refundableAmount,
  });

  console.log(
    `[email] to=${email.to} subject=${email.subject}\n${email.body}`
  );

  return redirect("/settings");
}
