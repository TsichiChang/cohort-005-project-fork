/**
 * PROTOTYPE ROUTE — `/notifications`
 * Throwaway route for Wayfinder ticket #12 ("Notification 在 app 里长什么样、出现在哪里？").
 *
 * Renders the full-page Notification view for Variant B (dedicated inbox)
 * and Variant C (archive view linked from the slide-over drawer).
 * Variant A is popover-only and has no dedicated page.
 */

import { Bell } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { useNotificationsPrototype } from "~/components/notifications-prototype/context";
import { VariantBInboxPage } from "~/components/notifications-prototype/variant-b-inbox-page";
import { VariantCFullPage } from "~/components/notifications-prototype/variant-c-topbar-drawer";

export default function NotificationsPrototypeRoute() {
  const { variant, setVariant } = useNotificationsPrototype();

  if (variant === "B") {
    return <VariantBInboxPage />;
  }

  if (variant === "C") {
    return <VariantCFullPage />;
  }

  return (
    <div className="mx-auto max-w-xl px-8 py-16">
      <Card className="flex flex-col items-center p-8 text-center">
        <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Bell className="size-5" />
        </div>
        <h1 className="text-lg font-semibold">
          Variant A has no dedicated /notifications page
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Variant A is a popover-only model — click the bell icon in the top-left
          sidebar header to inspect it, or switch to Variant B / C to see a
          full-page notifications inbox.
        </p>
        <div className="mt-6 flex items-center gap-2">
          <Button type="button" size="sm" onClick={() => setVariant("B")}>
            Switch to Variant B (Dedicated Inbox)
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setVariant("C")}
          >
            Switch to Variant C (Drawer + Archive)
          </Button>
        </div>
      </Card>
    </div>
  );
}
