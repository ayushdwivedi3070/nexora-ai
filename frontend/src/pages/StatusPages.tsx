import { Link } from "react-router-dom";
import { ShieldAlert, Compass } from "lucide-react";
import { Button, Card } from "../components/ui/Primitives";

export function UnauthorizedPage() {
  return (
    <Card className="mx-auto max-w-lg p-8 text-center">
      <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-amber-500" />
      <h2 className="text-lg font-semibold">Access Restricted</h2>
      <p className="mt-1 text-sm text-[var(--text-secondary)]">
        Your current role does not include permission to view this module. Contact your Organization
        Administrator if you need access.
      </p>
      <div className="mt-5">
        <Link to="/overview">
          <Button variant="secondary">Return to Overview</Button>
        </Link>
      </div>
    </Card>
  );
}

export function NotFoundPage() {
  return (
    <Card className="mx-auto max-w-lg p-8 text-center">
      <Compass className="mx-auto mb-3 h-10 w-10 text-[var(--text-muted)]" />
      <h2 className="text-lg font-semibold">Page Not Found</h2>
      <p className="mt-1 text-sm text-[var(--text-secondary)]">
        The requested route does not exist in NEXORA AI.
      </p>
      <div className="mt-5">
        <Link to="/overview">
          <Button variant="secondary">Return to Overview</Button>
        </Link>
      </div>
    </Card>
  );
}
