# Third-Party In-App Notification Provider Research for Cadence

- **Research Ticket:** Issue #10 ("哪家 Notification 服务商最适合 Cadence？")
- **Date Checked:** 2026-11-28
- **Target Stack:** React Router 8 + React 19.2.7 + Node 22 + SQLite + Tailwind v4 / shadcn/ui (see `package.json`)
- **Out of Scope:** Existing Postmark transactional email (`app/lib/mailer.server.ts`) is NOT moving. Email replacement capabilities are intentionally not weighted.

---

## Executive Recommendation

**Recommendation: Knock.**

Knock is the strongest fit for Cadence across every hard constraint:

1. **Best free tier for dev, demo, and early launch:** 10,000 messages/month (soft cap, no hard cutoff), unlimited stored users, unlimited team seats, unlimited isolated environments (Development + Production + custom), and **unlimited in-app feed retention** — whereas Novu caps its free tier at 5 workflows, 3 seats, 2 environments, and 30-day inbox retention, and MagicBell caps its free tier at 1,000 deliveries/month and a single project.
2. **True zero-UI headless React 19 support:** Knock publishes a dedicated UI-free package, `@knocklabs/react-core` (`v0.17.2`, peerDependency `react: ^17 || ^18 || ^19`), exporting `KnockProvider`, `useKnockClient`, `useNotifications`, and `useNotificationStore` with zero bundled CSS — allowing Cadence to render 100% with shadcn/ui components and wire real-time arrivals directly to `sonner` toasts.
3. **Offline, expirable per-user JWT signing built for DevUI user switching:** Enhanced Security Mode uses **RS256** JWTs signed server-side using a dedicated asymmetric signing key (`KNOCK_SIGNING_KEY`, separate from the API secret). Unlike Courier (which requires a server-to-server HTTP roundtrip to `/auth/issue-token` on every user switch) and Novu (whose HMAC-SHA256 hash never expires and reuses the master `NOVU_SECRET_KEY`), Knock tokens are signed locally in microseconds with `exp` expiration. Verified directly in `@knocklabs/react-core` source code (`useAuthenticatedKnockClient.ts`), `KnockProvider` handles runtime `user`/`userToken` swaps and `enabled={false}` clean teardown/logout safely for Cadence's DevUI switcher.
4. **Plain `fetch` server API matching `mailer.server.ts`:** Triggering a workflow is a single `POST https://api.knock.app/v1/workflows/{key}/trigger` call with `Authorization: Bearer sk_...`, native `Idempotency-Key` support (24h window), and inline recipient identification (`recipients: [{ id, name, email }]`) — no mandatory backend SDK or separate user-sync step.

No fifth provider was added; among other hosted notification SaaS platforms, none beat Knock across this combination of unlimited free feed retention, unlimited environments, dedicated React 19 headless hooks, and offline RS256 JWT signing.

---

## Provider Comparison Matrix

All facts below were verified from primary sources on **2026-11-28**. Items that could not be confirmed directly from primary documentation are explicitly marked as **Unverified**.

| Dimension | Knock (Recommended) | Novu (Runner-Up) | Courier | MagicBell |
| --- | --- | --- | --- | --- |
| **1. Hosted SaaS (no self-host)** | Yes ([pricing](https://knock.app/pricing)) | Yes, US & EU Cloud; self-host optional ([pricing](https://novu.co/pricing/)) | Yes ([pricing](https://www.courier.com/pricing)) | Yes ([pricing](https://www.magicbell.com/pricing)) |
| **2. Free Tier Limits** | **10,000 messages/mo** (soft cap); unlimited triggers; **unlimited stored users** (500 MAU cap is only for Guides banners/popups); **unlimited seats**; **unlimited environments**; **unlimited feed retention** (30d logs) ([pricing](https://knock.app/pricing)) | **10,000 workflow runs/mo**; unlimited subscribers; **3 seats**; **2 environments** (Dev + Prod); **5 workflows max**; **30-day inbox feed retention** (24h activity logs) ([pricing](https://novu.co/pricing/)) | **10,000 sends/mo** (1 send = 1 template to 1 user across any channels); no per-seat fee; Test & custom env sends count against 10k; **MAU & retention unverified** on pricing page ([pricing](https://www.courier.com/pricing)) | **1,000 deliveries/mo**; unlimited users; unlimited seats; **1 Project only** (no separate Dev/Prod); **retention unverified** on pricing page ([pricing](https://www.magicbell.com/pricing)) |
| **Next Paid Tier** | Starter: **$250/mo** (50k messages, then $0.005/ea) ([pricing](https://knock.app/pricing)) | Pro: **from $30/mo** (30k runs, 20 workflows, 90d inbox retention, 7d activity logs) ([pricing](https://novu.co/pricing/)) | Business: **$0.005/send** pay-as-you-go (billed on all sends including first 10k; 50k = $250/mo) ([pricing](https://www.courier.com/pricing)) | Startup: **$249/mo** (50k deliveries, 5 projects) ([pricing](https://www.magicbell.com/pricing)) |
| **3. Node Server API (`fetch` & SDK)** | Plain `fetch`: `POST https://api.knock.app/v1/workflows/{key}/trigger` with `Authorization: Bearer sk_*`; inline recipient upsert; built-in `Idempotency-Key` (24h). Official SDK: `@knocklabs/node` ([API overview](https://docs.knock.app/api-reference/overview), [trigger API](https://docs.knock.app/send-notifications/triggering-workflows/api)) | Plain `fetch`: `POST https://api.novu.co/v1/events/trigger` with `Authorization: ApiKey <secret>`; inline subscriber upsert (up to 100); `Idempotency-Key` requires support enablement. Official SDK: `@novu/api` ([trigger API](https://docs.novu.co/api-reference/events/trigger-event)) | Plain `fetch`: `POST https://api.courier.com/send` with `Authorization: Bearer <key>`. Official SDK: `@trycourier/courier` ([guides](https://www.courier.com/guides/ios-notifications)) | Plain `fetch`: `POST https://api.magicbell.com/v2/broadcasts` with `Authorization: Bearer <PROJECT_JWT>` (Dashboard-generated token with expiration). Official SDK: `magicbell-js` ([API v2](https://www.magicbell.com/docs/api/reference), [Project JWT](https://www.magicbell.com/docs/api/authentication/project)) |
| **4. React Headless Client (React 19 + shadcn)** | **Dedicated UI-free package** `@knocklabs/react-core` (`0.17.2`, supports **React 17/18/19**): `KnockProvider`, `useKnockClient`, `useNotifications`, `useNotificationStore` ([react-core pkg](https://raw.githubusercontent.com/knocklabs/javascript/main/packages/react-core/package.json), [index.ts](https://raw.githubusercontent.com/knocklabs/javascript/main/packages/react-core/src/index.ts), [headless feed docs](https://docs.knock.app/in-app-ui/react/headless/feed)) | `@novu/react` (`3.21.0`, supports **React 18/19**): `NovuProvider` + `useNotifications`, `useCounts`, `useNovu` via `@novu/react/hooks` (same package also ships pre-built `<Inbox>`) ([pkg](https://raw.githubusercontent.com/novuhq/novu/next/packages/react/package.json), [headless docs](https://github.com/novuhq/novu/blob/next/docs/platform/inbox/headless-mode.mdx)) | `@trycourier/courier-react` (`v9.3.3`, React 18+; **React 19 peerDep unverified**): `useCourier()` hook + `@trycourier/courier-js`. Docs emphasize `<CourierInbox>` overrides over full headless hook examples ([blog](https://www.courier.com/blog/the-new-courier-inbox-for-web-faster-more-flexible-in-app-notifications), [changelog](https://www.courier.com/changelog/new-courier-inbox)) | **Weakest:** `@magicbell/react-headless` (`v5.5.1`) is **deprecated** on npm; `@magicbell/react` documents **no headless hooks** (only styled components + `ItemComponent`). True headless requires wrapping low-level `magicbell-js` `UserClient` + `Realtime` manually ([react docs](https://www.magicbell.com/docs/libraries/magicbell-react), [magicbell-js](https://www.magicbell.com/docs/libraries/magicbell-js)) |
| **5. Server-Side Per-User Auth (DevUI Switcher)** | **Offline RS256 JWT** (`sub`, `iat`, `exp`) signed with dedicated `KNOCK_SIGNING_KEY` (via `node:crypto` or `@knocklabs/node/lib/tokenSigner`). Enhanced Security Mode toggleable per env (off in Dev by default, on in Prod). Supports `onUserTokenExpiring`. Clean user switch & logout via `enabled` prop ([security docs](https://docs.knock.app/in-app-ui/security-and-authentication), [useAuthenticatedKnockClient.ts](https://raw.githubusercontent.com/knocklabs/javascript/main/packages/react-core/src/modules/core/hooks/useAuthenticatedKnockClient.ts)) | **Offline HMAC-SHA256** (`createHmac('sha256', NOVU_SECRET_KEY).update(subscriberId).digest('hex')`) passed as `subscriberHash`. Simple, **but never expires** and reuses master secret key. `NovuProvider` disconnects old socket on `subscriberId`/`subscriberHash` change ([prod docs](https://docs.novu.co/platform/inbox/prepare-for-production), [NovuProvider.tsx](https://raw.githubusercontent.com/novuhq/novu/next/packages/react/src/hooks/NovuProvider.tsx)) | **Online JWT minting required:** backend must call `POST https://api.courier.com/auth/issue-token` (`scope`, `expires_in`) with `COURIER_API_KEY`; client calls `courier.shared.signIn({ userId, jwt })`. Adds network latency/failure mode to every user switch ([iOS guide](https://www.courier.com/guides/ios-notifications), [blog](https://www.courier.com/blog/the-new-courier-inbox-for-web-faster-more-flexible-in-app-notifications)) | **Offline HS256 User JWT** signed with `MAGICBELL_SECRET_KEY` (`api_key`, `user_external_id`/`user_email`, `exp`) passed to `ContextProvider` `token` prop. Runtime user-switching behavior in `ContextProvider` is **unverified / undocumented** ([User JWT docs](https://www.magicbell.com/docs/api/authentication/user), [react docs](https://www.magicbell.com/docs/libraries/magicbell-react)) |
| **Real-Time Push (Free Tier?)** | **Yes (WebSocket):** `useNotifications` auto-calls `feedClient.listenForUpdates()` and emits `items.received.realtime`. Included in Free Feed API ([FeedClient](https://docs.knock.app/in-app-ui/javascript/sdk/feed-client), [useNotifications.ts](https://raw.githubusercontent.com/knocklabs/javascript/main/packages/react-core/src/modules/feed/hooks/useNotifications.ts)) | **Yes (WebSocket):** `useNotifications` / `useCounts` auto-subscribe; manual events via `novu.on("notifications.notification_received", ...)`. Included in Inbox (pricing page does not list WS as a paid gate) ([headless docs](https://github.com/novuhq/novu/blob/next/docs/platform/inbox/headless-mode.mdx)) | **Yes (WebSocket):** Single WebSocket per tab with cross-tab sync ([changelog](https://www.courier.com/changelog/new-courier-inbox)). Pricing page does not split WS by tier. | **Yes (Ably):** Status page confirms In-App Delivery via Ably; `magicbell-js` has `Realtime` module ([status](https://status.magicbell.com/), [magicbell-js](https://www.magicbell.com/docs/libraries/magicbell-js)) |
| **Seen / Read / Archive / Delete / Retention** | `seen`/`unseen`, `read`/`unread`, `archived`/`unarchived`, `interacted` + `markAllAs*`. **No hard delete** on `FeedClient` (use archive). **Unlimited retention** on Free ([FeedClient](https://docs.knock.app/in-app-ui/javascript/sdk/feed-client), [pricing](https://knock.app/pricing)) | `seen`, `read`/`unread`, `archive`/`unarchive`, **`delete`**, **`snooze`/`unsnooze`**, primary/secondary actions + `*All` bulk methods. **30-day inbox retention** on Free (90d on Pro/Team) ([notifications.ts](https://raw.githubusercontent.com/novuhq/novu/next/packages/js/src/notifications/notifications.ts), [pricing](https://novu.co/pricing/)) | Inbox supports read/unread/archive/click in built-in UI; **exact headless methods, delete support, and retention period unverified** from primary API docs. | API v2 supports `seen`, `read`/`unread`, `archive`/`unarchive` + bulk endpoints. **No notification delete endpoint** in API v2 index. **Retention unverified** ([API v2](https://www.magicbell.com/docs/api/reference)) |
| **Local / Test / Sandbox Mode** | Built-in `Development` env + unlimited custom envs + per-trigger `settings.sandbox_mode: true` (generates messages without downstream delivery). Cloud-connected; pair with local stub for offline tests ([trigger API](https://docs.knock.app/send-notifications/triggering-workflows/api), [env mAPI](https://docs.knock.app/mapi-reference/environments/delete)) | 2 hosted envs (`Dev` + `Prod`) on Free; optional Novu Local Studio (`npx novu dev`) for code-first workflows ([pricing](https://novu.co/pricing/)) | Has `Test` environment, but sends count toward the 10k/mo quota ([pricing](https://www.courier.com/pricing)) | Only **1 Project** on Free Builder tier — no isolated Dev/Prod split ([pricing](https://www.magicbell.com/pricing)) |

---

## Key Caveats & Unverified Items

### Caveats for the Recommended Choice (Knock)
1. **Steep paid-tier jump ($0 -> $250/mo):** Knock's Free tier (10,000 messages/month, unlimited retention/seats/environments) is more than enough for Cadence development, demos, and early pilots, and has no hard cutoff. However, the first paid plan (Starter) starts at **$250/mo** (50,000 messages). If Cadence later exceeds 10k/mo on a tight budget, Novu Pro ($30/mo) is cheaper in the 10k–30k band.
2. **Archive-only dismissal (no client hard delete):** `FeedClient` does not expose a `delete` method — items are dismissed with `markAsArchived(item)` / `markAllAsArchived()`. Design Cadence's UI around Read / Archive semantics (which is standard for notification inboxes).
3. **Knock branding restriction on Free:** Knock's pricing page lists "Remove Knock branding" as a Starter+ feature, which applies to Knock's pre-built UI components. With headless `@knocklabs/react-core` + custom shadcn components, Cadence renders its own UI directly (still verify Knock's terms before commercial launch if branding attribution is required).
4. **Offline/unit tests still need a transport seam:** Like `app/lib/mailer.server.ts`, Cadence should keep a thin `NotificationTransport` interface so Vitest tests and token-less local runs fall back cleanly without hitting `api.knock.app`.

### Caveats Observed in Other Candidates
- **Novu:** Free tier is constrained to **5 workflows**, **30-day inbox retention**, **24-hour activity logs**, and **3 seats**; HMAC-SHA256 `subscriberHash` never expires and shares the master `NOVU_SECRET_KEY`; additionally, Novu's own repo tracks an active filter-cache drift bug between `useCounts` and `useNotifications` after mark-as-read ([novuhq/novu#10817](https://github.com/novuhq/novu/issues/10817)).
- **Courier:** Requiring a backend HTTP call to `POST https://api.courier.com/auth/issue-token` on user sign-in/switch adds unnecessary latency and failure surface to Cadence's root loader, and Test environment sends eat into the 10k/mo quota.
- **MagicBell:** 1,000 deliveries/mo and 1 Project on the free tier make separate Dev/Prod impossible; `@magicbell/react-headless` is deprecated and `@magicbell/react` has no headless hooks.

### Explicitly Unverified Items (as of 2026-11-28)
- **Courier:** Exact `useCourier()` headless method signatures (read/archive/delete), data retention limits, and `@trycourier/courier-react` `peerDependencies` for React 19 could not be verified directly from primary docs (`npmjs.com` returned HTTP 403 and `courier.com/docs` reference pages did not appear in search indices).
- **MagicBell:** Builder free-tier retention period is not published on `magicbell.com/pricing`; `magicbell-js` `UserClient` / `Realtime` exact method bodies were truncated past 100,000 characters on `magicbell.com/docs/libraries/magicbell-js`; `ContextProvider` runtime user-switching behavior is undocumented.
- **Novu:** `novu.co/pricing` strips visual checkmark icons in text extraction and does not explicitly mention WebSocket or HMAC on the pricing table itself, though Novu's inbox docs and source code confirm both are standard features of `@novu/react` / In-App integration.

---

## Knock Sandbox Sign-Up & Setup Checklist for Cadence

### 1. Dashboard Setup (Development Environment)
1. Sign up at [https://dashboard.knock.app](https://dashboard.knock.app) (no credit card required for the Free developer tier).
2. Confirm you are in the **Development** environment (top-left environment switcher).
3. **Create an In-App Feed Channel:**
   - Go to **Integrations > Channels** -> **Create channel** -> choose **In-App Feed** (Knock In-App Feed).
   - Copy the generated **Channel ID** (UUID) -> this is `KNOCK_FEED_CHANNEL_ID`.
4. **Create API Keys & Signing Key:**
   - Go to **Platform > API keys** (or **Developer tools > API keys**):
     - Copy the Development **Secret key** (`sk_test_...`) -> `KNOCK_SECRET_KEY` (server-only).
     - Copy the Development **Public key** (`pk_test_...`) -> `KNOCK_PUBLIC_API_KEY` (safe to pass to client via loader).
   - Under **Application Signing Keys**, click **Generate signing key**:
     - Copy the **single-line Base64-encoded PEM** immediately (shown only once) -> `KNOCK_SIGNING_KEY` (server-only).
   - *(Optional in Dev, Mandatory in Prod)*: Toggle **Enhanced Security Mode** ON under the environment's In-App Feed / API settings once your loader passes `userToken`, so Dev matches Production behavior.
5. **Create Your First Workflow:**
   - Go to **Workflows > Create workflow** (e.g. key: `course-announcement` or `lesson-comment-reply`).
   - Add an **In-app feed** step targeting your In-App Feed channel.
   - Configure the markdown/text template using trigger `data` variables (e.g. `{{ data.title }}`, `{{ data.body }}`) and optional `action_url` (`{{ data.url }}`).
   - Click **Commit** to save the workflow in Development.

### 2. Environment Variables (`.env`)

```bash
# Server-only (NEVER expose to client bundle)
KNOCK_SECRET_KEY=sk_test_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
KNOCK_SIGNING_KEY=LS0tLS1CRUdJTiBSU0EgUFJJVkFURSBLRVktLS0tLQ...  # Single-line base64 PEM from Knock Dashboard

# Public identifiers (passed to browser from root loader — no VITE_ leak required)
KNOCK_PUBLIC_API_KEY=pk_test_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
KNOCK_FEED_CHANNEL_ID=00000000-0000-0000-0000-000000000000
```

> **Note:** In React Router 8, read `KNOCK_PUBLIC_API_KEY` and `KNOCK_FEED_CHANNEL_ID` in `app/routes/layout.app.tsx`'s server `loader` and return them alongside the signed `knockUserToken` (keeping `KNOCK_SECRET_KEY` and `KNOCK_SIGNING_KEY` strictly in `*.server.ts` files).

### 3. Install Client Dependency

Install only the zero-UI headless React core package (supports React 19 out of the box):

```bash
npm install @knocklabs/react-core
```

*(Server-side triggering and RS256 token signing below require **zero** additional packages, using Node 22 built-in `fetch` and `node:crypto` — matching `app/lib/mailer.server.ts`. If you prefer the official SDK for token signing or resource grants, install `@knocklabs/node` and import `signUserToken` from `@knocklabs/node/lib/tokenSigner`.)*

### 4. Minimal Server Trigger + RS256 Token Signing (`app/lib/notifications.server.ts`)

```ts
import { createSign } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type NotificationRecipient = {
  id: string;
  name?: string;
  email?: string;
};

export type NotificationTrigger = {
  workflowKey: string;
  recipients: NotificationRecipient[];
  actor?: NotificationRecipient;
  data: Record<string, unknown>;
  idempotencyKey?: string;
};

export interface NotificationTransport {
  trigger(input: NotificationTrigger): Promise<void>;
}

export function knockTransport(secretKey: string): NotificationTransport {
  return {
    async trigger(input) {
      const headers: Record<string, string> = {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${secretKey}`,
      };
      if (input.idempotencyKey) {
        headers["Idempotency-Key"] = input.idempotencyKey;
      }

      const response = await fetch(
        `https://api.knock.app/v1/workflows/${encodeURIComponent(input.workflowKey)}/trigger`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            recipients: input.recipients,
            ...(input.actor ? { actor: input.actor } : {}),
            data: input.data,
          }),
        }
      );

      if (!response.ok) {
        throw new Error(
          `Knock rejected workflow "${input.workflowKey}": ${response.status}`
        );
      }
    },
  };
}

// Local fallback matching app/lib/mailer.server.ts when KNOCK_SECRET_KEY is unset
export function localNotificationTransport(directory: string): NotificationTransport {
  return {
    async trigger(input) {
      mkdirSync(directory, { recursive: true });
      const file = join(directory, `${Date.now()}-${input.workflowKey}.json`);
      writeFileSync(file, JSON.stringify(input, null, 2));
    },
  };
}

function defaultTransport(): NotificationTransport {
  const key = process.env.KNOCK_SECRET_KEY;
  return key ? knockTransport(key) : localNotificationTransport(".notifications");
}

export async function triggerNotification(
  input: NotificationTrigger,
  transport: NotificationTransport = defaultTransport()
): Promise<void> {
  await transport.trigger(input);
}

/**
 * Signs a Knock Enhanced Security Mode user JWT (RS256) offline with node:crypto.
 * Accepts either Knock's default single-line base64-encoded PEM or a raw PEM string.
 */
export function signKnockUserToken(
  userId: string,
  expiresInSeconds = 3600
): string | undefined {
  const rawKey = process.env.KNOCK_SIGNING_KEY;
  if (!rawKey) return undefined;

  const pem = rawKey.includes("BEGIN ")
    ? rawKey
    : Buffer.from(rawKey, "base64").toString("utf8");

  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(
    JSON.stringify({ alg: "RS256", typ: "JWT" })
  ).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({ sub: userId, iat: now, exp: now + expiresInSeconds })
  ).toString("base64url");

  const signingInput = `${header}.${payload}`;
  const signature = createSign("RSA-SHA256")
    .update(signingInput)
    .end()
    .sign(pem, "base64url");

  return `${signingInput}.${signature}`;
}
```

### 5. Minimal Headless React Integration (`@knocklabs/react-core` + shadcn/ui + DevUI User Switching)

In your root layout (receiving `user`, `knockPublicApiKey`, `knockFeedChannelId`, and `knockUserToken` from the server loader — re-run automatically whenever DevUI switches users):

```tsx
import { useEffect } from "react";
import {
  KnockProvider,
  useKnockClient,
  useNotifications,
  useNotificationStore,
} from "@knocklabs/react-core";
import { toast } from "sonner";

type NotificationsProviderProps = {
  apiKey?: string;
  user?: { id: string; name?: string; email?: string } | null;
  userToken?: string;
  children: React.ReactNode;
};

export function CadenceKnockProvider({
  apiKey,
  user,
  userToken,
  children,
}: NotificationsProviderProps) {
  // When no user is selected or Knock is unconfigured, enabled={false} keeps
  // the client idle (no API calls, no WebSocket) and clears prior user state.
  const enabled = Boolean(apiKey && user?.id);

  return (
    <KnockProvider
      apiKey={apiKey ?? ""}
      user={user ? { id: user.id, name: user.name, email: user.email } : undefined}
      userToken={userToken}
      enabled={enabled}
    >
      {children}
    </KnockProvider>
  );
}

export function NotificationBell({
  feedChannelId,
  userId,
}: {
  feedChannelId: string;
  userId: string;
}) {
  const knockClient = useKnockClient();
  // Automatically connects WebSocket (listenForUpdates) and disposes on cleanup
  const feedClient = useNotifications(knockClient, feedChannelId, {
    mode: "rich",
  });
  const { items, metadata } = useNotificationStore(feedClient);

  useEffect(() => {
    feedClient.fetch();

    const onRealtime = ({ items: incoming }: { items: Array<{ id: string; data?: Record<string, unknown> }> }) => {
      for (const item of incoming) {
        const title = typeof item.data?.title === "string" ? item.data.title : "New notification";
        toast(title);
      }
    };

    feedClient.on("items.received.realtime", onRealtime);
    return () => {
      feedClient.off("items.received.realtime", onRealtime);
    };
  }, [feedClient, userId]);

  // Render 100% with Cadence's shadcn/ui Drawer / Button / Badge
  return (
    <div>
      <button onClick={() => metadata.unseen_count > 0 && feedClient.markAllAsSeen()}>
        Notifications ({metadata.unread_count})
      </button>
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            <span>{String(item.data?.title ?? "")}</span>
            {!item.read_at && (
              <button onClick={() => feedClient.markAsRead(item)}>Mark read</button>
            )}
            <button onClick={() => feedClient.markAsArchived(item)}>Archive</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
```

> **Tip for DevUI user switching:** Key `<NotificationBell key={user.id} ... />` on `user.id` (in addition to passing updated `user` and `userToken` to `KnockProvider`) so the feed store resets immediately with zero flicker between users.

---

## Primary Sources Cited (Checked 2026-11-28)

### Knock
- Pricing: https://knock.app/pricing
- API Overview (Base URL, Bearer Auth, Idempotency, Rate Limits): https://docs.knock.app/api-reference/overview
- API Keys: https://docs.knock.app/api-reference/overview/api-keys
- Triggering Workflows via API (`sandbox_mode`, inline recipients): https://docs.knock.app/send-notifications/triggering-workflows/api
- Workflows Trigger API Reference: https://docs.knock.app/api-reference/workflows/trigger
- Security & Authentication (Enhanced Security Mode, RS256, `KNOCK_SIGNING_KEY`): https://docs.knock.app/in-app-ui/security-and-authentication
- Headless React Feed Guide: https://docs.knock.app/in-app-ui/react/headless/feed
- `KnockProvider` Reference: https://docs.knock.app/in-app-ui/react/sdk/components/knock-provider
- `FeedClient` Reference (WebSocket, state actions): https://docs.knock.app/in-app-ui/javascript/sdk/feed-client
- `@knocklabs/react-core` `package.json`: https://raw.githubusercontent.com/knocklabs/javascript/main/packages/react-core/package.json
- `@knocklabs/react-core` exports: https://raw.githubusercontent.com/knocklabs/javascript/main/packages/react-core/src/index.ts
- `@knocklabs/react-core` `useAuthenticatedKnockClient.ts`: https://raw.githubusercontent.com/knocklabs/javascript/main/packages/react-core/src/modules/core/hooks/useAuthenticatedKnockClient.ts
- `@knocklabs/react-core` `useNotifications.ts`: https://raw.githubusercontent.com/knocklabs/javascript/main/packages/react-core/src/modules/feed/hooks/useNotifications.ts
- Environments Management API: https://docs.knock.app/mapi-reference/environments/delete

### Novu
- Pricing: https://novu.co/pricing/
- Trigger Event API Reference: https://docs.novu.co/api-reference/events/trigger-event
- Inbox Prepare for Production (HMAC-SHA256 `subscriberHash`): https://docs.novu.co/platform/inbox/prepare-for-production
- Headless Mode Docs: https://github.com/novuhq/novu/blob/next/docs/platform/inbox/headless-mode.mdx
- `@novu/react` `package.json`: https://raw.githubusercontent.com/novuhq/novu/next/packages/react/package.json
- `@novu/react` `NovuProvider.tsx`: https://raw.githubusercontent.com/novuhq/novu/next/packages/react/src/hooks/NovuProvider.tsx
- `@novu/js` `Notifications` class: https://raw.githubusercontent.com/novuhq/novu/next/packages/js/src/notifications/notifications.ts
- Open Filter Cache Bug (`useCounts` / `useNotifications`): https://github.com/novuhq/novu/issues/10817

### Courier
- Pricing: https://www.courier.com/pricing
- New Courier Inbox Changelog: https://www.courier.com/changelog/new-courier-inbox
- New Courier Inbox for Web (`@trycourier/courier-react`, `useCourier`, JWT): https://www.courier.com/blog/the-new-courier-inbox-for-web-faster-more-flexible-in-app-notifications
- Issue Token & Send API Guide (`POST /auth/issue-token`, `POST /send`): https://www.courier.com/guides/ios-notifications

### MagicBell
- Pricing: https://www.magicbell.com/pricing
- API (v2) Reference: https://www.magicbell.com/docs/api/reference
- User JWT Authentication (HS256): https://www.magicbell.com/docs/api/authentication/user
- Project JWT Authentication: https://www.magicbell.com/docs/api/authentication/project
- React Components (`@magicbell/react`): https://www.magicbell.com/docs/libraries/magicbell-react
- Browser/Node Client (`magicbell-js`): https://www.magicbell.com/docs/libraries/magicbell-js
- `@magicbell/react-headless` Deprecation Notice: https://www.npmjs.com/package/%40magicbell/react-headless?activeTab=versions
- Status Page (Ably real-time delivery): https://status.magicbell.com/
