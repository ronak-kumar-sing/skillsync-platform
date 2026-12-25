import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// Mock Next.js router
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
  }),
  usePathname: () => '/dashboard',
  useSearchParams: () => new URLSearchParams(),
}));

// Mocks follow the shapes the real hooks return, and a test can override them
const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  useWebRTC: vi.fn(),
  socket: { emit: vi.fn(), on: vi.fn(), off: vi.fn() },
}));

vi.mock('@/hooks/useAuth', () => ({ useAuth: mocks.useAuth }));
vi.mock('@/hooks/useWebRTC', () => ({ useWebRTC: mocks.useWebRTC }));
vi.mock('@/hooks/useSocket', () => ({
  useSocket: () => ({ socket: mocks.socket, isConnected: true }),
}));

const authState = (overrides = {}) => ({
  user: null,
  isAuthenticated: false,
  isLoading: false,
  error: null,
  login: vi.fn(),
  logout: vi.fn(),
  register: vi.fn(),
  clearError: vi.fn(),
  ...overrides,
});

const webRTCState = (overrides = {}) => ({
  connectionState: 'new',
  isConnected: false,
  isConnecting: false,
  localStream: null,
  remoteStream: null,
  isVideoEnabled: true,
  isAudioEnabled: true,
  isScreenSharing: false,
  connectionQuality: null,
  currentQualityLevel: 'auto',
  startConnection: vi.fn(),
  closeConnection: vi.fn(),
  toggleVideo: vi.fn(),
  toggleAudio: vi.fn(),
  startScreenShare: vi.fn(),
  stopScreenShare: vi.fn(),
  error: null,
  clearError: vi.fn(),
  ...overrides,
});

// Test wrapper component
const TestWrapper = ({ children }: { children: React.ReactNode }) => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  return (
    <QueryClientProvider client={queryClient}>
      {children}
    </QueryClientProvider>
  );
};

describe('Component Tests', () => {
  let user: ReturnType<typeof userEvent.setup>;

  beforeEach(() => {
    user = userEvent.setup();
    vi.clearAllMocks();
    mocks.useAuth.mockReturnValue(authState());
    mocks.useWebRTC.mockReturnValue(webRTCState());
  });

  describe('Authentication Components', () => {
    describe('LoginForm', () => {
      it('should render login form correctly', async () => {
        const { LoginForm } = await import('@/components/auth/LoginForm');

        render(
          <TestWrapper>
            <LoginForm />
          </TestWrapper>
        );

        expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
        expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
      });

      it('should handle form submission', async () => {
        const mockLogin = vi.fn();
        vi.mocked(await import('@/hooks/useAuth')).useAuth.mockReturnValue({
          user: null,
          isAuthenticated: false,
          login: mockLogin,
          logout: vi.fn(),
          register: vi.fn(),
        });

        const { LoginForm } = await import('@/components/auth/LoginForm');

        render(
          <TestWrapper>
            <LoginForm />
          </TestWrapper>
        );

        const emailInput = screen.getByLabelText(/email/i);
        const passwordInput = screen.getByLabelText(/password/i);
        const submitButton = screen.getByRole('button', { name: /sign in/i });

        await user.type(emailInput, 'test@example.com');
        await user.type(passwordInput, 'password123');
        await user.click(submitButton);

        await waitFor(() => {
          expect(mockLogin).toHaveBeenCalledWith({
            email: 'test@example.com',
            password: 'password123',
          });
        });
      });

      it('should display validation errors', async () => {
        const { LoginForm } = await import('@/components/auth/LoginForm');

        render(
          <TestWrapper>
            <LoginForm />
          </TestWrapper>
        );

        const submitButton = screen.getByRole('button', { name: /sign in/i });
        await user.click(submitButton);

        await waitFor(() => {
          expect(screen.getByText(/email is required/i)).toBeInTheDocument();
          expect(screen.getByText(/password is required/i)).toBeInTheDocument();
        });
      });

      it('should show loading state during submission', async () => {
        mocks.useAuth.mockReturnValue(authState({ isLoading: true }));

        const { LoginForm } = await import('@/components/auth/LoginForm');

        render(
          <TestWrapper>
            <LoginForm />
          </TestWrapper>
        );

        expect(screen.getByRole('button', { name: /signing in/i })).toBeDisabled();
        expect(screen.getByLabelText(/email/i)).toBeDisabled();
      });
    });

    describe('RegisterForm', () => {
      it('should render registration form correctly', async () => {
        const { RegisterForm } = await import('@/components/auth/RegisterForm');

        render(
          <TestWrapper>
            <RegisterForm />
          </TestWrapper>
        );

        expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
        expect(screen.getByLabelText(/username/i)).toBeInTheDocument();
        expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
        expect(screen.getByLabelText(/timezone/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /create account/i })).toBeInTheDocument();
      });

      it('should validate password strength', async () => {
        const { RegisterForm } = await import('@/components/auth/RegisterForm');

        render(
          <TestWrapper>
            <RegisterForm />
          </TestWrapper>
        );

        const passwordInput = screen.getByLabelText(/^password$/i);
        await user.type(passwordInput, 'weak');
        // The form validates when it is submitted
        await user.click(screen.getByRole('button', { name: /create account/i }));

        await waitFor(() => {
          expect(screen.getByText(/password must be at least 8 characters/i)).toBeInTheDocument();
        });
      });

      it('should handle successful registration', async () => {
        const mockRegister = vi.fn().mockResolvedValue({ success: true });
        vi.mocked(await import('@/hooks/useAuth')).useAuth.mockReturnValue({
          user: null,
          isAuthenticated: false,
          login: vi.fn(),
          logout: vi.fn(),
          register: mockRegister,
        });

        const { RegisterForm } = await import('@/components/auth/RegisterForm');

        render(
          <TestWrapper>
            <RegisterForm />
          </TestWrapper>
        );

        await user.type(screen.getByLabelText(/email/i), 'test@example.com');
        await user.type(screen.getByLabelText(/username/i), 'testuser');
        await user.type(screen.getByLabelText(/^password$/i), 'StrongPass123!');
        await user.type(screen.getByLabelText(/confirm password/i), 'StrongPass123!');
        await user.selectOptions(screen.getByLabelText(/timezone/i), 'America/New_York');
        await user.click(screen.getByRole('button', { name: /create account/i }));

        await waitFor(() => {
          expect(mockRegister).toHaveBeenCalledWith({
            email: 'test@example.com',
            username: 'testuser',
            password: 'StrongPass123!',
            timezone: 'America/New_York',
          });
        });
      });
    });
  });

  describe('UI Components', () => {
    describe('GlassButton', () => {
      it('should render with correct variant classes', async () => {
        const { GlassButton } = await import('@/components/ui/GlassButton');

        const { rerender } = render(
          <GlassButton variant="primary">Primary Button</GlassButton>
        );

        expect(screen.getByRole('button')).toHaveClass('text-primary-300');

        rerender(<GlassButton variant="secondary">Secondary Button</GlassButton>);
        expect(screen.getByRole('button')).toHaveClass('text-secondary-300');

        rerender(<GlassButton variant="accent">Accent Button</GlassButton>);
        expect(screen.getByRole('button')).toHaveClass('text-accent-300');
      });

      it('should handle click events', async () => {
        const handleClick = vi.fn();
        const { GlassButton } = await import('@/components/ui/GlassButton');

        render(<GlassButton onClick={handleClick}>Click Me</GlassButton>);

        await user.click(screen.getByRole('button'));
        expect(handleClick).toHaveBeenCalledTimes(1);
      });

      it('should show loading state', async () => {
        const { GlassButton } = await import('@/components/ui/GlassButton');

        render(<GlassButton loading>Loading Button</GlassButton>);


        expect(screen.getByRole('button')).toBeDisabled();
        expect(screen.getByText(/loading/i)).toBeInTheDocument();
      });

      it('should be disabled when disabled prop is true', async () => {
        const handleClick = vi.fn();
        const { GlassButton } = await import('@/components/ui/GlassButton');

        render(
          <GlassButton disabled onClick={handleClick}>
            Disabled Button
          </GlassButton>
        );

        const button = screen.getByRole('button');
        expect(button).toBeDisabled();

        await user.click(button);
        expect(handleClick).not.toHaveBeenCalled();
      });
    });

    describe('GlassCard', () => {
      it('should render children correctly', async () => {
        const { GlassCard } = await import('@/components/ui/GlassCard');

        render(
          <GlassCard>
            <h2>Card Title</h2>
            <p>Card content</p>
          </GlassCard>
        );

        expect(screen.getByText('Card Title')).toBeInTheDocument();
        expect(screen.getByText('Card content')).toBeInTheDocument();
      });

      it('should apply custom className', async () => {
        const { GlassCard } = await import('@/components/ui/GlassCard');

        render(
          <GlassCard className="custom-class">
            Content
          </GlassCard>
        );

        expect(screen.getByText('Content').parentElement).toHaveClass('custom-class');
      });
    });

    describe('GlassInput', () => {
      it('should handle input changes', async () => {
        const handleChange = vi.fn();
        const { GlassInput } = await import('@/components/ui/GlassInput');

        render(
          <GlassInput
            placeholder="Enter text"
            onChange={handleChange}
          />
        );

        const input = screen.getByPlaceholderText('Enter text');
        await user.type(input, 'test input');

        expect(handleChange).toHaveBeenCalledTimes(10); // Once per character
        // A native input hands the handler a change event
        expect(handleChange.mock.lastCall?.[0].target.value).toBe('test input');
      });

      it('should display error messages', async () => {
        const { GlassInput } = await import('@/components/ui/GlassInput');

        render(
          <GlassInput
            error="This field is required"
            placeholder="Enter text"
          />
        );

        expect(screen.getByText('This field is required')).toBeInTheDocument();
        const input = screen.getByPlaceholderText('Enter text');
        expect(input).toHaveAttribute('aria-invalid', 'true');
        expect(input).toHaveAccessibleDescription('This field is required');
      });

      it('should be disabled when disabled prop is true', async () => {
        const { GlassInput } = await import('@/components/ui/GlassInput');

        render(
          <GlassInput
            disabled
            placeholder="Disabled input"
          />
        );

        const input = screen.getByPlaceholderText('Disabled input');
        expect(input).toBeDisabled();
      });
    });
  });

  describe('Feature Components', () => {
    describe('VideoCallComponent', () => {
      const renderCall = async () => {
        const { VideoCallComponent } = await import('@/components/features/VideoCallComponent');
        const { AccessibilityProvider } = await import('@/components/ui/AccessibilityProvider');

        render(
          <AccessibilityProvider>
            <VideoCallComponent sessionId="session-123" />
          </AccessibilityProvider>
        );
      };

      it('should render video call interface', async () => {
        await renderCall();

        expect(screen.getByRole('application', { name: /video call/i })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /mute microphone/i })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /turn off camera/i })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /end call/i })).toBeInTheDocument();
      });

      it('should handle mute toggle', async () => {
        const toggleAudio = vi.fn();
        mocks.useWebRTC.mockReturnValue(webRTCState({ isConnected: true, toggleAudio }));

        await renderCall();

        await user.click(screen.getByRole('button', { name: /mute microphone/i }));
        expect(toggleAudio).toHaveBeenCalledTimes(1);
      });

      it('should show connection status', async () => {
        mocks.useWebRTC.mockReturnValue(
          webRTCState({ isConnecting: true, connectionState: 'connecting' })
        );

        await renderCall();

        // The paragraph on screen; the same words are also announced to screen readers
        expect(screen.getByText('Connecting to call...', { selector: 'p' })).toBeInTheDocument();
      });
    });

    describe('DashboardOverview', () => {
      const renderOverview = async () => {
        const { DashboardOverview } = await import('@/components/features/DashboardOverview');
        render(<DashboardOverview />);
      };

      it('should render dashboard metrics', async () => {
        global.fetch = vi.fn().mockResolvedValue({
          ok: true,
          json: () => Promise.resolve({
            success: true,
            stats: {
              totalUsers: 150,
              activeUsers: 25,
              totalSessions: 1250,
              averageRating: 4.6,
              matchSuccessRate: 80,
              totalSkillsLearned: 42,
            },
          }),
        });

        await renderOverview();

        await waitFor(() => {
          expect(screen.getByText('150')).toBeInTheDocument();
        });
        expect(screen.getByText('25')).toBeInTheDocument();
        expect(screen.getByText((1250).toLocaleString())).toBeInTheDocument();
        expect(screen.getByText('4.6')).toBeInTheDocument();
        expect(screen.getByText('80.0%')).toBeInTheDocument();
        // The API gives no trend data, so the cards must not invent any
        expect(screen.queryByText(/^\+[\d.]+%?$/)).not.toBeInTheDocument();
      });

      it('should handle loading state', async () => {
        global.fetch = vi.fn().mockImplementation(() => new Promise(() => {}));

        await renderOverview();

        expect(screen.getByRole('status', { name: /loading/i })).toBeInTheDocument();
      });

      it('should handle error state', async () => {
        global.fetch = vi.fn().mockRejectedValue(new Error('API Error'));
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        await renderOverview();

        await waitFor(() => {
          expect(screen.getByRole('alert')).toHaveTextContent('Failed to load dashboard stats');
        });
        consoleSpy.mockRestore();
      });
    });

    describe('AchievementNotification', () => {
      const notification = {
        id: 'notification-1',
        achievement: {
          id: 'achievement-1',
          name: 'First Session',
          description: 'Complete your first learning session',
          category: 'milestone',
          points: 10,
          rarity: 'common' as const,
        },
        earnedAt: new Date(),
        isNew: true,
        showAnimation: true,
      };

      // Renders the component, delivering one notification unless told not to
      const renderNotification = async (deliver = true) => {
        const { AchievementNotification } = await import('@/components/features/AchievementNotification');
        const { achievementNotificationService } = await import('@/services/achievement-notification.service');

        const subscribe = vi
          .spyOn(achievementNotificationService, 'subscribe')
          .mockImplementation(listener => {
            if (deliver) listener(notification);
            return () => {};
          });
        const skip = vi.spyOn(achievementNotificationService, 'skipCurrent').mockImplementation(() => {});

        render(<AchievementNotification />);
        return { subscribe, skip };
      };

      it('should render achievement notification', async () => {
        await renderNotification();

        expect(screen.getByText('Achievement Unlocked!')).toBeInTheDocument();
        expect(screen.getByText('First Session')).toBeInTheDocument();
        expect(screen.getByText('Complete your first learning session')).toBeInTheDocument();
        expect(screen.getByText('+10')).toBeInTheDocument();
      });

      it('should handle close action', async () => {
        const { skip } = await renderNotification();

        await user.click(screen.getByRole('button', { name: /close/i }));
        expect(skip).toHaveBeenCalledTimes(1);
      });

      it('should not render when not visible', async () => {
        await renderNotification(false);

        expect(screen.queryByText('Achievement Unlocked!')).not.toBeInTheDocument();
      });
    });
  });

  describe('Profile Components', () => {
    const jsonResponse = (body: unknown) => ({ ok: true, json: () => Promise.resolve(body) });

    beforeEach(() => {
      global.fetch = vi.fn().mockResolvedValue(jsonResponse({ success: true, data: [] }));
    });

    describe('SkillsManager', () => {
      const userSkills = [
        {
          id: 'skill-1',
          skillId: 'js-skill',
          skill: {
            id: 'js-skill',
            name: 'JavaScript',
            category: 'Programming',
            description: 'JavaScript programming language',
            createdAt: new Date(),
          },
          proficiencyLevel: 3 as const,
          verified: false,
          endorsements: 2,
          createdAt: new Date(),
        },
      ];

      it('should render user skills', async () => {
        const { default: SkillsManager } = await import('@/components/profile/SkillsManager');

        render(<SkillsManager userSkills={userSkills} onSkillsChange={vi.fn()} />);

        expect(screen.getByText('JavaScript')).toBeInTheDocument();
        expect(screen.getByText('Programming')).toBeInTheDocument();
        expect(screen.getByText('Intermediate')).toBeInTheDocument();
        expect(screen.getByText('2 endorsements')).toBeInTheDocument();
      });

      it('should handle skill level updates', async () => {
        const onSkillsChange = vi.fn();
        const { default: SkillsManager } = await import('@/components/profile/SkillsManager');

        render(<SkillsManager userSkills={userSkills} onSkillsChange={onSkillsChange} />);

        await user.click(screen.getByRole('button', { name: 'Set JavaScript to level 4' }));

        await waitFor(() => expect(onSkillsChange).toHaveBeenCalled());
        expect(global.fetch).toHaveBeenCalledWith(
          '/api/profile/skills/js-skill',
          expect.objectContaining({ method: 'PUT', body: JSON.stringify({ proficiencyLevel: 4 }) })
        );
      });
    });

    describe('LearningGoalsManager', () => {
      const goal = {
        id: 'goal-1',
        title: 'Learn React Hooks',
        description: 'Master useState and useEffect',
        targetDate: new Date('2027-12-31'),
        priority: 'high' as const,
        status: 'active' as const,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      it('should render learning goals', async () => {
        const { default: LearningGoalsManager } = await import('@/components/profile/LearningGoalsManager');

        render(<LearningGoalsManager learningGoals={[goal]} onGoalsChange={vi.fn()} />);

        expect(screen.getByText('Learn React Hooks')).toBeInTheDocument();
        expect(screen.getByText('Master useState and useEffect')).toBeInTheDocument();
        expect(screen.getByText('high priority')).toBeInTheDocument();
        expect(screen.getByText('active')).toBeInTheDocument();
      });

      it('should handle goal creation', async () => {
        const onGoalsChange = vi.fn();
        const { default: LearningGoalsManager } = await import('@/components/profile/LearningGoalsManager');

        render(<LearningGoalsManager learningGoals={[]} onGoalsChange={onGoalsChange} />);

        await user.click(screen.getByRole('button', { name: /add goal/i }));
        await user.type(screen.getByLabelText(/title/i), 'New Learning Goal');
        await user.type(screen.getByLabelText(/description/i), 'Goal description');
        await user.selectOptions(screen.getByLabelText(/priority/i), 'medium');
        await user.click(screen.getByRole('button', { name: /create goal/i }));

        await waitFor(() => expect(onGoalsChange).toHaveBeenCalled());
        expect(global.fetch).toHaveBeenCalledWith(
          '/api/profile/goals',
          expect.objectContaining({
            method: 'POST',
            body: JSON.stringify({
              title: 'New Learning Goal',
              description: 'Goal description',
              priority: 'medium',
            }),
          })
        );
      });

      it('opens a saved goal for editing when the API sends its date as a string', async () => {
        const { default: LearningGoalsManager } = await import('@/components/profile/LearningGoalsManager');
        // What JSON.parse gives the page: a string, not a Date
        const fromApi = { ...goal, targetDate: '2027-12-31T00:00:00.000Z' as unknown as Date };

        render(<LearningGoalsManager learningGoals={[fromApi]} onGoalsChange={vi.fn()} />);

        await user.click(screen.getByRole('button', { name: 'Edit Learn React Hooks' }));

        expect(screen.getByLabelText(/target date/i)).toHaveValue('2027-12-31');
      });
    });
  });

  describe('Accessibility', () => {
    it('should have proper ARIA labels', async () => {
      const { GlassButton } = await import('@/components/ui/GlassButton');

      render(
        <GlassButton aria-label="Close dialog">
          ×
        </GlassButton>
      );

      expect(screen.getByLabelText('Close dialog')).toBeInTheDocument();
    });

    it('should support keyboard navigation', async () => {
      const handleClick = vi.fn();
      const { GlassButton } = await import('@/components/ui/GlassButton');

      render(<GlassButton onClick={handleClick}>Click Me</GlassButton>);

      const button = screen.getByRole('button');
      button.focus();

      await user.keyboard('{Enter}');
      expect(handleClick).toHaveBeenCalledTimes(1);

      await user.keyboard(' ');
      expect(handleClick).toHaveBeenCalledTimes(2);
    });

    it('should have proper focus management', async () => {
      const { GlassInput } = await import('@/components/ui/GlassInput');

      render(
        <div>
          <GlassInput placeholder="First input" />
          <GlassInput placeholder="Second input" />
        </div>
      );

      const firstInput = screen.getByPlaceholderText('First input');
      const secondInput = screen.getByPlaceholderText('Second input');

      await user.tab();
      expect(firstInput).toHaveFocus();

      await user.tab();
      expect(secondInput).toHaveFocus();
    });
  });

  describe('Error Boundaries', () => {
    it('should catch and display component errors', async () => {
      const ThrowError = () => {
        throw new Error('Test error');
      };

      const { ErrorBoundary } = await import('@/components/ui/ErrorBoundary');

      // Suppress console.error for this test
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => { });

      render(
        <ErrorBoundary>
          <ThrowError />
        </ErrorBoundary>
      );

      expect(screen.getByText(/unexpected error occurred/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();

      consoleSpy.mockRestore();
    });
  });
});