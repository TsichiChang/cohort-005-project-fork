import { Link } from "react-router";
import { AlertTriangle } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";

export function RefundPendingNotice({ className }: { className?: string }) {
  return (
    <Card className={className}>
      <CardContent className="flex gap-3 p-4">
        <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-600" />
        <div className="space-y-2">
          <div>
            <h2 className="font-semibold">Refund Pending — access paused</h2>
            <p className="text-sm text-muted-foreground">
              Your Refund Request is under Admin review. Course content,
              comments, and video watch tracking are paused until the request is
              declined or otherwise resolved.
            </p>
          </div>
          <Link to="/settings">
            <Button variant="outline" size="sm">
              View Refund Request in Settings
            </Button>
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
