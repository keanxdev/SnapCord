import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AuthProvider } from "../context/AuthContext";
import { LandingPage } from "../pages/LandingPage";
import { DashboardPage } from "../pages/DashboardPage";
import { DownloadPage } from "../pages/DownloadPage";

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <AuthProvider>
      <MemoryRouter>{ui}</MemoryRouter>
    </AuthProvider>,
  );
}

describe("SnapCord Web Pages", () => {
  it("renders landing page hero, features, how it works, and download CTA", () => {
    renderWithProviders(<LandingPage />);

    expect(
      screen.getByRole("heading", {
        name: /capture one exact windows screen region from discord/i,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /interactive region selection/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /one official discord bot/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /how snapcord works/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /download for windows/i })).toHaveAttribute(
      "href",
      "/download",
    );
  });

  it("renders honest configuration notice on Dashboard when Supabase key is not configured", () => {
    renderWithProviders(<DashboardPage />);

    expect(
      screen.getByRole("heading", { name: /supabase configuration required/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/kixofatnvkympeijukpf/i)).toBeInTheDocument();
  });

  it("renders Windows download page with honest v0.1.0-m1 prototype instructions", () => {
    renderWithProviders(<DownloadPage />);

    expect(
      screen.getByRole("heading", { name: /download snapcord for windows/i }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/v0\.1\.0-m1/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/windows 10 \(1903\+\) or windows 11/i)).toBeInTheDocument();
  });
});
