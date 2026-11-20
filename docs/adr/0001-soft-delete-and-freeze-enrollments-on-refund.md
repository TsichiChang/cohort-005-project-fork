# Pause and soft-delete Enrollments during the Refund Request lifecycle

Submitting a Refund Request immediately pauses the learner's Enrollment access (restoring it if Declined), and approving a Refund soft-deletes the Enrollment via a revocation timestamp while keeping learning history (`lessonProgress`, `quizAttempts`, `videoWatchEvents`, `comments`, `courseRatings`) intact. Pausing on submission prevents learners from binge-watching a course while waiting for manual Admin review, and soft-deleting preserves enrollment audit history while still allowing re-purchase with cumulative progress counted against future refund thresholds.

## Considered Options

- **Keep access open during review**: Simpler, but allows learners to consume the rest of the course after requesting a refund and forces Admins to police post-submission usage.
- **Hard-delete the Enrollment row on approval**: Avoids filtering revoked rows across queries, but destroys enrollment history when a learner later re-purchases the course.

## Consequences

- Every query for active Enrollments (access checks, dashboards, student counts, and Analytics) must exclude revoked rows, and `access.server.ts` must block course content while an active Enrollment has a pending Refund Request.
- Re-purchasing a previously refunded course creates a new Purchase and a new active Enrollment alongside the revoked record; PPP checks must resolve against the latest non-refunded Purchase.
