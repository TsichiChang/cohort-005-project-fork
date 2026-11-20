# Attribute Refunds in Analytics by resolution date

Instructor and Admin Analytics attribute an approved Refund to the period of its `resolvedAt` timestamp rather than the original `purchases.createdAt` timestamp, and calculate Refund Rate per period as `approved refunds / new purchases`. Attributing by resolution date keeps historical reporting periods immutable after they close and aligns with financial reconciliation.

## Considered Options

- **Cohort attribution by `purchases.createdAt`**: Ties each Refund back to the sale period so Refund Rate never exceeds 100%, but silently rewrites past periods' revenue whenever a later Refund is approved.

## Consequences

- A short window (e.g., Last 7 days) can include a Refund for a Purchase made earlier, which can produce a Refund Rate above 100%, a `—` rate when new sales are zero, or negative net revenue for that period.
- Revenue over time, per-course breakdowns, country breakdowns, and top buyers all reflect approved Refunds on the same resolution-date basis so figures agree across the page.
