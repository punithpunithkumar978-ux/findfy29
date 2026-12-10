// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StatusIndicator } from '../../src/components/StatusBadge.tsx';
import { Modal } from '../../src/components/Modal.tsx';
import { AppShell } from '../../src/components/AppShell.tsx';
import { FoundResponseModal } from '../../src/components/FoundResponseModal.tsx';
import { LandingPage } from '../../src/pages/LandingPage.tsx';
import { DashboardPage } from '../../src/pages/DashboardPage.tsx';
import { MatchesPage } from '../../src/pages/MatchesPage.tsx';
import { InvestigationsPage } from '../../src/pages/InvestigationsPage.tsx';
import { AuthProvider } from '../../src/contexts/AuthContext.tsx';
import * as apiClient from '../../src/services/apiClient.ts';
import { ItemCategory, RecoveryWorkflowStatus, UserRole } from '../../src/types/domain.ts';

describe('Accessible Frontend Components & Empty States', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders StatusIndicator with readable text alongside icon (not color-only)', () => {
    render(<StatusIndicator label="HANDOVER_SCHEDULED" />);
    expect(screen.getByText('HANDOVER SCHEDULED')).toBeTruthy();
  });

  it('closes Modal on Escape key for keyboard accessibility', () => {
    const onClose = vi.fn();
    render(
      <Modal open={true} onClose={onClose} title="Schedule Handover">
        <p>Modal content</p>
      </Modal>
    );
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders LandingPage with primary brand, tagline, 5-agent architecture, LOST AROUND YOU feed, and empty state', async () => {
    vi.spyOn(apiClient, 'apiRequest').mockResolvedValue({
      items: [],
      appreciationMessages: [],
    });

    render(
      <AuthProvider>
        <MemoryRouter>
          <LandingPage />
        </MemoryRouter>
      </AuthProvider>
    );
    expect(screen.getAllByText('FINDLY AI').length).toBeGreaterThan(0);
    expect(screen.getByText('Lost something? Let AI find it.')).toBeTruthy();
    expect(screen.getByText('Vision Detective')).toBeTruthy();
    expect(screen.getByText('Chief Detective')).toBeTruthy();
    expect(screen.getByText('LOST AROUND YOU')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'All Categories' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Nearby' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Lost Items' }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('button', { name: 'Found Items' }).length).toBeGreaterThanOrEqual(1);

    await waitFor(() => {
      expect(
        screen.getByText('No reports yet. Be the first to report a lost or found item.')
      ).toBeTruthy();
    });
  });

  it('renders FoundResponseModal with accessible form controls for community responders', () => {
    render(
      <AuthProvider>
        <MemoryRouter>
          <FoundResponseModal
            open={true}
            onClose={() => {}}
            item={{
              id: 'LOST-TEST-1',
              reporterId: 'USR-1',
              reporterName: 'Asha',
              organizationId: '',
              organizationName: 'Independent Community',
              itemName: 'Black HP Laptop',
              category: ItemCategory.ELECTRONICS,
              brand: 'HP',
              color: 'Black',
              description: 'Lost near library.',
              dateLost: '2026-12-09',
              approximateTime: '14:00',
              location: 'University Library',
              coordinates: null,
              imageUrls: [],
              visionAnalysis: null,
              status: 'Active',
              workflowStatus: RecoveryWorkflowStatus.LOST_REPORT_PUBLISHED,
              responseCount: 0,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            }}
          />
        </MemoryRouter>
      </AuthProvider>
    );
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText(/I Found This Item — Black HP Laptop/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Sign In \/ Register/ })).toBeTruthy();
  });

  it('renders clear empty states on Dashboard, Matches page, and Activity log when store is empty', async () => {
    vi.spyOn(apiClient, 'apiRequest').mockImplementation(async (path: string) => {
      if (path === '/analytics') {
        return {
          analytics: {
            totals: {
              lostReports: 0,
              foundReports: 0,
              potentialMatches: 0,
              activeInvestigations: 0,
              pendingVerification: 0,
              successfulRecoveries: 0,
            },
            reportsByCategory: [],
            matchStatusDistribution: [],
            recoveryStats: [],
            organizationActivity: [],
            agentExecutionStats: [],
          },
        };
      }
      if (path === '/investigations') return { investigations: [] };
      if (path === '/dashboard/summary') {
        return {
          summary: {
            myLostReports: 0,
            myFoundResponses: 0,
            potentialMatches: 0,
            activeRecoveryRooms: 0,
            pendingVerifications: 0,
            videoCalls: 0,
            itemsRecovered: 0,
            myFeedback: 0,
            unreadNotifications: 0,
            upcomingMeetings: [],
          },
        };
      }
      if (path === '/recovery-rooms') return { rooms: [] };
      if (path === '/matches') return { matches: [] };
      if (path === '/agents/telemetry') {
        return { geminiConfigured: false, executions: [], messages: [] };
      }
      return {};
    });

    const dashRender = render(
      <AuthProvider>
        <MemoryRouter>
          <DashboardPage />
        </MemoryRouter>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(
        screen.getByText('No reports yet. Be the first to report a lost or found item.')
      ).toBeTruthy();
      expect(screen.getByText('No agent activity yet.')).toBeTruthy();
    });
    dashRender.unmount();

    const matchesRender = render(
      <MemoryRouter>
        <MatchesPage />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(
        screen.getByText("No matches found yet. We'll keep looking as new items are reported.")
      ).toBeTruthy();
    });
    matchesRender.unmount();

    render(
      <MemoryRouter>
        <InvestigationsPage />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByText('No agent activity yet.')).toBeTruthy();
    });
  });

  it('traps Tab focus inside Modal and restores focus to the trigger button on close', async () => {
    function ModalHarness() {
      const [open, setOpen] = React.useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Open Dialog
          </button>
          <Modal open={open} onClose={() => setOpen(false)} title="Confirm Action" description="Review details">
            <button type="button">First Action</button>
            <button type="button">Last Action</button>
          </Modal>
        </div>
      );
    }

    render(<ModalHarness />);
    const trigger = screen.getByRole('button', { name: 'Open Dialog' });
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-describedby')).toBeTruthy();

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close dialog' }));
    });

    const lastBtn = screen.getByRole('button', { name: 'Last Action' });
    lastBtn.focus();
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close dialog' }));

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(document.activeElement).toBe(trigger);
    });
  });

  it('updates aria-pressed state on LandingPage filter buttons when toggled', async () => {
    vi.spyOn(apiClient, 'apiRequest').mockResolvedValue({
      items: [],
      appreciationMessages: [],
    });

    render(
      <AuthProvider>
        <MemoryRouter>
          <LandingPage />
        </MemoryRouter>
      </AuthProvider>
    );

    const lostBtn = screen
      .getAllByRole('button', { name: 'Lost Items' })
      .find((el) => el.hasAttribute('aria-pressed'));
    expect(lostBtn).toBeDefined();
    const electronicsBtn = screen.getByRole('button', { name: 'Electronics' });
    expect(lostBtn!.getAttribute('aria-pressed')).toBe('false');
    expect(electronicsBtn.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(lostBtn!);
    fireEvent.click(electronicsBtn);

    await waitFor(() => {
      expect(lostBtn!.getAttribute('aria-pressed')).toBe('true');
      expect(electronicsBtn.getAttribute('aria-pressed')).toBe('true');
    });
  });

  it('renders AppShell breadcrumb landmark with aria-current and accessible mobile dialog drawer', async () => {
    vi.spyOn(apiClient, 'apiRequest').mockImplementation(async (path: string) => {
      if (path === '/notifications') return { notifications: [] };
      return {};
    });

    const AuthModule = await import('../../src/contexts/AuthContext.tsx');
    vi.spyOn(AuthModule, 'useAuth').mockReturnValue({
      user: {
        id: 'USR-SHELL-1',
        email: 'shell@uni.edu',
        name: 'Shell Tester',
        role: UserRole.USER,
        organizationId: '',
        phone: null,
        userType: 'Individual',
        profileImageUrl: null,
        emailVerified: true,
        createdAt: new Date().toISOString(),
      },
      loading: false,
      pendingVerificationCode: null,
      login: vi.fn(),
      register: vi.fn(),
      verifyEmail: vi.fn(),
      resendVerification: vi.fn(),
      forgotPassword: vi.fn(),
      resetPassword: vi.fn(),
      updateProfile: vi.fn(),
      bootstrapAdmin: vi.fn(),
      logout: vi.fn(),
      refreshUser: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={['/app/matches']}>
        <AppShell />
      </MemoryRouter>
    );

    const breadcrumb = screen.getByRole('navigation', { name: 'Breadcrumb' });
    const currentCrumb = breadcrumb.querySelector('[aria-current="page"]');
    expect(currentCrumb?.textContent).toBe('Intelligent Matches');

    const menuBtn = screen.getByRole('button', { name: 'Open navigation menu' });
    expect(menuBtn.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(menuBtn);

    const drawer = screen.getByRole('dialog', { name: 'Mobile navigation' });
    expect(drawer.getAttribute('aria-modal')).toBe('true');

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Mobile navigation' })).toBeNull();
    });
  });
});
