import { Link } from "react-router-dom";
import { SnapCordLogo } from "./SnapCordLogo";

export function Footer() {
  return (
    <footer
      className="border-t py-10"
      style={{
        backgroundColor: "var(--bg-subtle)",
        borderColor: "var(--border-soft)",
      }}
    >
      <div className="mx-auto flex max-w-6xl flex-col justify-between gap-6 px-6 md:flex-row md:items-center">
        <div className="flex items-start gap-3">
          <SnapCordLogo size={28} />
          <div>
            <p className="text-sm font-bold" style={{ color: "var(--text-primary)" }}>
              SnapCord
            </p>
            <p className="mt-1 max-w-md text-sm" style={{ color: "var(--text-secondary)" }}>
              Screenshot-only Windows utility with official Discord remote screenshot integration.
              No macros, input automation, or remote desktop control.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-sm font-medium" style={{ color: "var(--text-secondary)" }}>
          <Link to="/" className="hover:underline">
            Home
          </Link>
          <Link to="/guide" className="hover:underline">
            Beginner Guide
          </Link>
          <Link to="/download" className="hover:underline">
            Download
          </Link>
          <Link to="/dashboard" className="hover:underline">
            Dashboard
          </Link>
        </div>
      </div>
    </footer>
  );
}
