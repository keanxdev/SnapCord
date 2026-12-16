import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { supabase } from "../lib/supabase";

export function AuthCallbackPage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [callbackError, setCallbackError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const errorDesc = params.get("error_description") ?? params.get("error");
    if (errorDesc) {
      setCallbackError(errorDesc);
      return;
    }

    if (!supabase) {
      setCallbackError("Supabase is not configured in this environment.");
      return;
    }

    if (!loading && user) {
      navigate("/dashboard", { replace: true });
    }
  }, [loading, navigate, user]);

  return (
    <main className="mx-auto max-w-lg px-6 py-24">
      <div
        className="rounded-xl border p-8 text-center"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-soft)",
        }}
      >
        {callbackError ? (
          <>
            <h1 className="text-xl font-bold">Discord sign-in could not be completed</h1>
            <p className="mt-3 text-sm" style={{ color: "var(--status-danger)" }}>
              {callbackError}
            </p>
            <Link
              to="/"
              className="mt-6 inline-block rounded-lg px-4 py-2 text-sm font-semibold"
              style={{ backgroundColor: "var(--accent-primary)", color: "#ffffff" }}
            >
              Return Home
            </Link>
          </>
        ) : (
          <>
            <h1 className="text-xl font-bold">Completing Discord sign-in...</h1>
            <p className="mt-3 text-sm" style={{ color: "var(--text-secondary)" }}>
              Verifying your Discord OAuth2 session and loading your SnapCord profile.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
