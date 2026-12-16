import { Link, useLocation } from "react-router-dom";
import { Camera, LogOut } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export function Navbar() {
  const { user, profile, loading, signInWithDiscord, signOut } = useAuth();
  const location = useLocation();

  return (
    <header
      className="sticky top-0 z-30 border-b backdrop-blur-sm"
      style={{
        backgroundColor: "rgba(250, 247, 242, 0.92)",
        borderColor: "var(--border-soft)",
      }}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <Link
          to="/"
          className="flex items-center gap-2.5 text-lg font-bold tracking-tight"
          style={{ color: "var(--text-primary)" }}
        >
          <span
            className="flex h-8 w-8 items-center justify-center rounded-lg"
            style={{ backgroundColor: "var(--accent-primary)", color: "#ffffff" }}
          >
            <Camera className="h-4 w-4" aria-hidden="true" />
          </span>
          <span>SnapCord</span>
        </Link>

        <nav aria-label="Primary navigation" className="hidden items-center gap-7 text-sm font-medium md:flex">
          <a href="/#features" style={{ color: "var(--text-secondary)" }} className="hover:underline">
            Features
          </a>
          <a href="/#how-it-works" style={{ color: "var(--text-secondary)" }} className="hover:underline">
            How it works
          </a>
          <Link
            to="/download"
            style={{
              color: location.pathname === "/download" ? "var(--text-primary)" : "var(--text-secondary)",
            }}
            className="hover:underline"
          >
            Download
          </Link>
          <Link
            to="/dashboard"
            style={{
              color: location.pathname === "/dashboard" ? "var(--text-primary)" : "var(--text-secondary)",
            }}
            className="hover:underline"
          >
            Dashboard
          </Link>
        </nav>

        <div className="flex items-center gap-3">
          {loading ? (
            <span className="text-sm" style={{ color: "var(--text-muted)" }}>
              Checking session...
            </span>
          ) : user ? (
            <>
              <Link
                to="/dashboard"
                className="rounded-lg border px-3.5 py-2 text-sm font-medium"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-soft)",
                  color: "var(--text-primary)",
                }}
              >
                {profile?.discordUsername ?? "Dashboard"}
              </Link>
              <button
                type="button"
                onClick={() => void signOut()}
                className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium cursor-pointer"
                style={{
                  backgroundColor: "var(--bg-subtle)",
                  borderColor: "var(--border-soft)",
                  color: "var(--text-secondary)",
                }}
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void signInWithDiscord()}
              className="rounded-lg px-4 py-2 text-sm font-semibold cursor-pointer"
              style={{
                backgroundColor: "var(--accent-primary)",
                color: "#ffffff",
              }}
            >
              Sign in with Discord
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
