import { Link, useLocation } from "react-router-dom";
import { LogOut } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { SnapCordLogo } from "./SnapCordLogo";

export function Navbar() {
  const { user, profile, loading, signInWithDiscord, signOut } = useAuth();
  const location = useLocation();

  const navLinkClass = (path: string) =>
    location.pathname === path ? "font-semibold" : "font-medium hover:underline";

  return (
    <header
      className="sticky top-0 z-30 border-b backdrop-blur-md"
      style={{
        backgroundColor: "rgba(247, 246, 242, 0.9)",
        borderColor: "var(--border-soft)",
      }}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <Link
          to="/"
          className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight"
          style={{ color: "var(--text-primary)" }}
        >
          <SnapCordLogo size={32} />
          <span>SnapCord</span>
        </Link>

        <nav aria-label="Primary navigation" className="hidden items-center gap-7 text-sm md:flex">
          <a href="/#features" style={{ color: "var(--text-secondary)" }} className="font-medium hover:underline">
            Features
          </a>
          <Link
            to="/guide"
            style={{
              color: location.pathname === "/guide" ? "var(--text-primary)" : "var(--text-secondary)",
            }}
            className={navLinkClass("/guide")}
          >
            Beginner Guide
          </Link>
          <Link
            to="/download"
            style={{
              color: location.pathname === "/download" ? "var(--text-primary)" : "var(--text-secondary)",
            }}
            className={navLinkClass("/download")}
          >
            Download
          </Link>
          <Link
            to="/dashboard"
            style={{
              color: location.pathname === "/dashboard" ? "var(--text-primary)" : "var(--text-secondary)",
            }}
            className={navLinkClass("/dashboard")}
          >
            Dashboard
          </Link>
        </nav>

        <div className="flex items-center gap-2.5">
          {loading ? (
            <span className="text-sm" style={{ color: "var(--text-muted)" }}>
              Checking session...
            </span>
          ) : user ? (
            <>
              <Link
                to="/dashboard"
                className="rounded-xl border px-3.5 py-2 text-sm font-semibold"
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
                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-medium cursor-pointer"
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
              className="snap-btn-primary rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
            >
              Sign in with Discord
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
