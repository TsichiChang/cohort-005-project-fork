import { useState } from "react";
import { Form, Link, data, isRouteErrorResponse } from "react-router";
import { z } from "zod";
import { alias } from "drizzle-orm/sqlite-core";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Route } from "./+types/admin.refunds";
import { db } from "~/db";
import {
  courses,
  enrollments,
  lessonProgress,
  lessons,
  modules,
  purchases,
  refunds,
  users,
  videoWatchEvents,
  LessonProgressStatus,
  RefundStatus,
} from "~/db/schema";
import { requireAdmin } from "~/lib/access.server";
import { parseFormData } from "~/lib/validation";
import { cn, daysSince, formatPrice } from "~/lib/utils";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Textarea } from "~/components/ui/textarea";

const statusQuerySchema = z.object({
  status: z
    .enum(["pending", "approved", "declined", "all"])
    .optional()
    .default("pending"),
});

type StatusFilter = z.infer<typeof statusQuerySchema>["status"];

const declineReasonSchema = z
  .string()
  .trim()
  .min(10, "Enter a decline reason of at least 10 characters.")
  .max(1000, "Please keep the decline reason under 1000 characters.");

const reviewActionSchema = z.discriminatedUnion("intent", [
  z.object({
    intent: z.literal("approve"),
    refundId: z.coerce.number().int().positive("Choose a Refund Request."),
  }),
  z.object({
    intent: z.literal("decline"),
    refundId: z.coerce.number().int().positive("Choose a Refund Request."),
    declineReason: declineReasonSchema,
  }),
]);

const DECLINE_REASON_PRESETS = [
  "Suspected abuse of refund policy",
  "Insufficient or invalid refund reason",
  "Course materials or repositories already accessed",
  "Other",
] as const;

function parseStatusFilter(request: Request): StatusFilter {
  const raw = Object.fromEntries(new URL(request.url).searchParams);
  const parsed = statusQuerySchema.safeParse(raw);

  if (!parsed.success) {
    throw data("Invalid Refund Request status filter.", { status: 400 });
  }

  return parsed.data.status;
}

function toRefundStatus(filter: Exclude<StatusFilter, "all">) {
  switch (filter) {
    case "pending":
      return RefundStatus.Requested;
    case "approved":
      return RefundStatus.Approved;
    case "declined":
      return RefundStatus.Declined;
  }
}

export function getPendingRefundRequestCount() {
  const result = db
    .select({ count: sql<number>`count(*)` })
    .from(refunds)
    .where(eq(refunds.status, RefundStatus.Requested))
    .get();

  return result?.count ?? 0;
}

function getLessonIdsForCourse(courseId: number) {
  return db
    .select({ id: lessons.id })
    .from(lessons)
    .innerJoin(modules, eq(lessons.moduleId, modules.id))
    .where(eq(modules.courseId, courseId))
    .all()
    .map((row) => row.id);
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

function getWatchedSeconds(userId: number, lessonIds: number[]) {
  if (lessonIds.length === 0) return 0;

  const furthestPerLesson = db
    .select({ furthest: sql<number | null>`max(${videoWatchEvents.positionSeconds})` })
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

function getRawRefundRows(statusFilter: StatusFilter) {
  const learner = alias(users, "learner");
  const resolver = alias(users, "resolver");
  const selectRefundRows = () =>
    db
      .select({
        id: refunds.id,
        status: refunds.status,
        reason: refunds.reason,
        amountRefunded: refunds.amountRefunded,
        declineReason: refunds.declineReason,
        requestedAt: refunds.requestedAt,
        resolvedAt: refunds.resolvedAt,
        purchaseId: purchases.id,
        purchaseCreatedAt: purchases.createdAt,
        amountPaid: purchases.amountPaid,
        purchaseCountry: purchases.country,
        learnerId: learner.id,
        learnerName: learner.name,
        learnerEmail: learner.email,
        courseId: courses.id,
        courseTitle: courses.title,
        coursePrice: courses.price,
        resolvedByName: resolver.name,
        resolvedByEmail: resolver.email,
      })
      .from(refunds)
      .innerJoin(purchases, eq(refunds.purchaseId, purchases.id))
      .innerJoin(courses, eq(purchases.courseId, courses.id))
      .innerJoin(learner, eq(purchases.userId, learner.id))
      .leftJoin(resolver, eq(refunds.resolvedByUserId, resolver.id));

  if (statusFilter === "all") {
    return selectRefundRows()
      .orderBy(desc(refunds.requestedAt), desc(refunds.id))
      .all();
  }

  return selectRefundRows()
    .where(eq(refunds.status, toRefundStatus(statusFilter)))
    .orderBy(desc(refunds.requestedAt), desc(refunds.id))
    .all();
}

function getRefundRequests(statusFilter: StatusFilter) {
  return getRawRefundRows(statusFilter).map((row) => {
    const lessonIds = getLessonIdsForCourse(row.courseId);
    const completedLessons = getCompletedLessonCount(row.learnerId, lessonIds);
    const watchedSeconds = getWatchedSeconds(row.learnerId, lessonIds);
    const totalLessons = lessonIds.length;
    const completionRatio =
      totalLessons === 0 ? 0 : Math.round((completedLessons / totalLessons) * 100);

    return {
      id: row.id,
      status: row.status,
      reason: row.reason,
      amountRefunded: row.amountRefunded,
      declineReason: row.declineReason,
      requestedAt: row.requestedAt,
      resolvedAt: row.resolvedAt,
      purchase: {
        id: row.purchaseId,
        createdAt: row.purchaseCreatedAt,
        amountPaid: row.amountPaid,
        country: row.purchaseCountry,
        pppCountry:
          row.purchaseCountry && row.amountPaid < row.coursePrice
            ? row.purchaseCountry
            : null,
      },
      learner: {
        id: row.learnerId,
        name: row.learnerName,
        email: row.learnerEmail,
      },
      course: {
        id: row.courseId,
        title: row.courseTitle,
      },
      snapshot: {
        daysSincePurchase: daysSince(row.purchaseCreatedAt),
        completedLessons,
        totalLessons,
        completionRatio,
        hoursWatched: Math.round((watchedSeconds / 3600) * 100) / 100,
      },
      resolvedBy:
        row.resolvedByName && row.resolvedByEmail
          ? { name: row.resolvedByName, email: row.resolvedByEmail }
          : null,
    };
  });
}

function buildApprovalEmail(input: {
  learnerName: string;
  learnerEmail: string;
  courseTitle: string;
  amountRefunded: number;
}) {
  return {
    to: input.learnerEmail,
    subject: `Refund approved — ${input.courseTitle}`,
    body: [
      `Hi ${input.learnerName},`,
      "",
      `Your Refund Request for \"${input.courseTitle}\" has been approved.`,
      `We have processed a Refund for ${formatPrice(input.amountRefunded)}.`,
      "",
      "Your Enrollment for this course has been revoked, but your learning history remains saved if you decide to re-purchase later.",
      "",
      "— The Cadence team",
    ].join("\n"),
  };
}

function buildDeclineEmail(input: {
  learnerName: string;
  learnerEmail: string;
  courseTitle: string;
  declineReason: string;
}) {
  return {
    to: input.learnerEmail,
    subject: `Refund declined — ${input.courseTitle}`,
    body: [
      `Hi ${input.learnerName},`,
      "",
      `Your Refund Request for \"${input.courseTitle}\" has been declined.`,
      "Your Enrollment access has been restored so you can continue learning.",
      "",
      "Reason:",
      input.declineReason,
      "",
      "— The Cadence team",
    ].join("\n"),
  };
}

export function meta() {
  return [
    { title: "Refund Requests — Cadence" },
    { name: "description", content: "Review and approve Refund Requests" },
  ];
}

export async function loader({ request }: Route.LoaderArgs) {
  await requireAdmin(request);
  const statusFilter = parseStatusFilter(request);

  return {
    statusFilter,
    pendingRefundCount: getPendingRefundRequestCount(),
    requests: getRefundRequests(statusFilter),
  };
}

export async function action({ request }: Route.ActionArgs) {
  const admin = await requireAdmin(request);
  const formData = await request.formData();
  const parsed = parseFormData(formData, reviewActionSchema);

  if (!parsed.success) {
    return data({ errors: parsed.errors }, { status: 400 });
  }

  if (parsed.data.intent === "approve") {
    const email = db.transaction((tx) => {
      const learner = alias(users, "learner");
      const row = tx
        .select({
          refundId: refunds.id,
          purchaseId: purchases.id,
          learnerId: learner.id,
          learnerName: learner.name,
          learnerEmail: learner.email,
          courseId: courses.id,
          courseTitle: courses.title,
          amountPaid: purchases.amountPaid,
        })
        .from(refunds)
        .innerJoin(purchases, eq(refunds.purchaseId, purchases.id))
        .innerJoin(courses, eq(purchases.courseId, courses.id))
        .innerJoin(learner, eq(purchases.userId, learner.id))
        .where(eq(refunds.id, parsed.data.refundId))
        .get();

      if (!row) {
        throw data("Refund Request not found.", { status: 404 });
      }

      const resolvedAt = new Date().toISOString();
      const updated = tx
        .update(refunds)
        .set({
          status: RefundStatus.Approved,
          amountRefunded: row.amountPaid,
          resolvedAt,
          resolvedByUserId: admin.userId,
          declineReason: null,
        })
        .where(
          and(
            eq(refunds.id, row.refundId),
            eq(refunds.status, RefundStatus.Requested)
          )
        )
        .returning({ id: refunds.id })
        .get();

      if (!updated) {
        throw data("Refund Request has already been resolved.", { status: 409 });
      }

      tx.update(enrollments)
        .set({ revokedAt: resolvedAt })
        .where(
          and(
            eq(enrollments.userId, row.learnerId),
            eq(enrollments.courseId, row.courseId),
            isNull(enrollments.revokedAt)
          )
        )
        .run();

      return buildApprovalEmail({
        learnerName: row.learnerName,
        learnerEmail: row.learnerEmail,
        courseTitle: row.courseTitle,
        amountRefunded: row.amountPaid,
      });
    });

    console.log(`[email] to=${email.to} subject=${email.subject}\n${email.body}`);
    return { success: true };
  }

  if (parsed.data.intent === "decline") {
    const { declineReason, refundId } = parsed.data;
    const email = db.transaction((tx) => {
      const learner = alias(users, "learner");
      const row = tx
        .select({
          refundId: refunds.id,
          learnerName: learner.name,
          learnerEmail: learner.email,
          courseTitle: courses.title,
        })
        .from(refunds)
        .innerJoin(purchases, eq(refunds.purchaseId, purchases.id))
        .innerJoin(courses, eq(purchases.courseId, courses.id))
        .innerJoin(learner, eq(purchases.userId, learner.id))
        .where(eq(refunds.id, refundId))
        .get();

      if (!row) {
        throw data("Refund Request not found.", { status: 404 });
      }

      const resolvedAt = new Date().toISOString();
      const updated = tx
        .update(refunds)
        .set({
          status: RefundStatus.Declined,
          amountRefunded: null,
          declineReason,
          resolvedAt,
          resolvedByUserId: admin.userId,
        })
        .where(
          and(
            eq(refunds.id, row.refundId),
            eq(refunds.status, RefundStatus.Requested)
          )
        )
        .returning({ id: refunds.id })
        .get();

      if (!updated) {
        throw data("Refund Request has already been resolved.", { status: 409 });
      }

      return buildDeclineEmail({
        learnerName: row.learnerName,
        learnerEmail: row.learnerEmail,
        courseTitle: row.courseTitle,
        declineReason,
      });
    });

    console.log(`[email] to=${email.to} subject=${email.subject}\n${email.body}`);
    return { success: true };
  }

  throw data("Invalid action.", { status: 400 });
}

function tabHref(filter: StatusFilter) {
  return filter === "pending" ? "/admin/refunds" : `/admin/refunds?status=${filter}`;
}

function statusLabel(status: RefundStatus) {
  switch (status) {
    case RefundStatus.Requested:
      return "Pending";
    case RefundStatus.Approved:
      return "Approved";
    case RefundStatus.Declined:
      return "Declined";
  }
}

function statusClass(status: RefundStatus) {
  switch (status) {
    case RefundStatus.Requested:
      return "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300";
    case RefundStatus.Approved:
      return "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300";
    case RefundStatus.Declined:
      return "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300";
  }
}

function formatDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function Snapshot({
  snapshot,
}: {
  snapshot: {
    daysSincePurchase: number;
    completedLessons: number;
    totalLessons: number;
    completionRatio: number;
    hoursWatched: number;
  };
}) {
  return (
    <div className="grid gap-3 rounded-lg border bg-muted/30 p-3 text-sm sm:grid-cols-3">
      <div>
        <div className="text-xs uppercase tracking-wide text-muted-foreground">
          Days since Purchase
        </div>
        <div className="font-semibold">{snapshot.daysSincePurchase}</div>
      </div>
      <div>
        <div className="text-xs uppercase tracking-wide text-muted-foreground">
          Lessons completed
        </div>
        <div className="font-semibold">
          {snapshot.completedLessons} / {snapshot.totalLessons} ({snapshot.completionRatio}%)
        </div>
      </div>
      <div>
        <div className="text-xs uppercase tracking-wide text-muted-foreground">
          Hours watched
        </div>
        <div className="font-semibold">{snapshot.hoursWatched.toFixed(2)}</div>
      </div>
    </div>
  );
}

function DeclineForm({ refundId }: { refundId: number }) {
  const [declineReason, setDeclineReason] = useState("");

  return (
    <Form method="post" className="space-y-3 rounded-lg border bg-muted/20 p-3">
      <input type="hidden" name="intent" value="decline" />
      <input type="hidden" name="refundId" value={refundId} />
      <div className="space-y-1">
        <div className="text-xs uppercase tracking-wide text-muted-foreground">
          Decline reason
        </div>
        <p className="text-sm text-muted-foreground">
          Choose a preset or write a custom explanation. You can edit the text before submitting.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {DECLINE_REASON_PRESETS.map((reason) => (
          <Button
            key={reason}
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setDeclineReason(reason)}
          >
            {reason}
          </Button>
        ))}
      </div>
      <Textarea
        name="declineReason"
        value={declineReason}
        onChange={(event) => setDeclineReason(event.currentTarget.value)}
        minLength={10}
        maxLength={1000}
        required
        rows={4}
        placeholder="Explain why this Refund Request is declined."
      />
      <div className="flex justify-end">
        <Button type="submit" variant="destructive">
          Decline
        </Button>
      </div>
    </Form>
  );
}

export default function AdminRefunds({ loaderData }: Route.ComponentProps) {
  const tabs: { value: StatusFilter; label: string }[] = [
    { value: "pending", label: "Pending" },
    { value: "approved", label: "Approved" },
    { value: "declined", label: "Declined" },
    { value: "all", label: "All" },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div className="space-y-2">
        <p className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
          Admin
        </p>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Refund Requests</h1>
            <p className="text-muted-foreground">
              Review learner Refund Requests with Purchase and learning context.
            </p>
          </div>
          <span className="rounded-full bg-primary/10 px-3 py-1 text-sm font-semibold text-primary">
            {loaderData.pendingRefundCount} pending
          </span>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b pb-2">
        {tabs.map((tab) => (
          <Link
            key={tab.value}
            to={tabHref(tab.value)}
            className={cn(
              "rounded-full px-4 py-2 text-sm font-medium transition-colors",
              loaderData.statusFilter === tab.value
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground hover:bg-muted/80"
            )}
          >
            {tab.label}
          </Link>
        ))}
      </div>

      {loaderData.requests.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-muted-foreground">
            No Refund Requests match this filter.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {loaderData.requests.map((request) => (
            <Card key={request.id}>
              <CardHeader className="gap-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl font-semibold">{request.course.title}</h2>
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-xs font-semibold",
                          statusClass(request.status)
                        )}
                      >
                        {statusLabel(request.status)}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {request.learner.name} · {request.learner.email}
                    </p>
                  </div>
                  {request.status === RefundStatus.Requested && (
                    <Form method="post">
                      <input type="hidden" name="intent" value="approve" />
                      <input type="hidden" name="refundId" value={request.id} />
                      <Button type="submit">Approve</Button>
                    </Form>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 text-sm sm:grid-cols-3">
                  <div>
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">
                      Purchase date
                    </div>
                    <div className="font-medium">{formatDate(request.purchase.createdAt)}</div>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">
                      Amount paid
                    </div>
                    <div className="flex flex-wrap items-center gap-2 font-medium">
                      {formatPrice(request.purchase.amountPaid)}
                      {request.purchase.pppCountry && (
                        <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-800 dark:bg-green-900/30 dark:text-green-300">
                          PPP {request.purchase.pppCountry}
                        </span>
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">
                      Requested
                    </div>
                    <div className="font-medium">{formatDate(request.requestedAt)}</div>
                  </div>
                </div>

                <div>
                  <div className="mb-1 text-xs uppercase tracking-wide text-muted-foreground">
                    Learner reason
                  </div>
                  <p className="rounded-lg border bg-background p-3 text-sm leading-6">
                    {request.reason}
                  </p>
                </div>

                <Snapshot snapshot={request.snapshot} />

                {request.status === RefundStatus.Requested && (
                  <DeclineForm refundId={request.id} />
                )}

                {request.status !== RefundStatus.Requested && (
                  <div className="grid gap-3 rounded-lg border bg-muted/20 p-3 text-sm sm:grid-cols-3">
                    <div>
                      <div className="text-xs uppercase tracking-wide text-muted-foreground">
                        Resolved
                      </div>
                      <div className="font-medium">{formatDate(request.resolvedAt)}</div>
                    </div>
                    <div>
                      <div className="text-xs uppercase tracking-wide text-muted-foreground">
                        Admin
                      </div>
                      <div className="font-medium">
                        {request.resolvedBy?.name ?? "—"}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs uppercase tracking-wide text-muted-foreground">
                        Outcome
                      </div>
                      <div className="font-medium">
                        {request.status === RefundStatus.Approved
                          ? `Refunded ${formatPrice(request.amountRefunded)}`
                          : request.declineReason ?? "Declined"}
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  if (isRouteErrorResponse(error)) {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <Card>
          <CardContent className="space-y-2 py-10">
            <h1 className="text-2xl font-bold">{error.status}</h1>
            <p className="text-muted-foreground">{error.data}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl p-6">
      <Card>
        <CardContent className="py-10 text-muted-foreground">
          Something went wrong while loading Refund Requests.
        </CardContent>
      </Card>
    </div>
  );
}
