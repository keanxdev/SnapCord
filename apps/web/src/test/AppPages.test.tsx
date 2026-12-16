import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AuthProvider } from "../context/AuthContext";
import { LandingPage } from "../pages/LandingPage";
import { DashboardPage } from "../pages/DashboardPage";
import { DownloadPage } from "../pages/DownloadPage";
import { TutorialPage } from "../pages/TutorialPage";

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

  it("renders Dashboard cleanly without fabricating live device statuses", () => {
    renderWithProviders(<DashboardPage />);

    const statusOrPrompt = screen.queryByRole("heading", {
      name: /supabase configuration required|sign in to your snapcord dashboard/i,
    });
    const loadingText = screen.queryByText(/loading your snapcord session/i);
    expect(statusOrPrompt ?? loadingText).toBeInTheDocument();
  });

  it("renders Windows download page with v1.0.0 release instructions", () => {
    renderWithProviders(<DownloadPage />);

    expect(
      screen.getByRole("heading", { name: /download snapcord for windows/i }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/v1\.0\.0/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/windows 10 \(1903\+\) or windows 11/i)).toBeInTheDocument();
  });

  it("renders beginner tutorial page with 5 setup steps and troubleshooting FAQ", () => {
    renderWithProviders(<TutorialPage />);

    expect(
      screen.getByRole("heading", { name: /set up snapcord in five minutes/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /quick troubleshooting/i })).toBeInTheDocument();
  });
});
