import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Meter, Ring } from '../components/ui'
import { QuestItem } from '../features/cards'

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams() }))
vi.mock('../lib/supabase', () => {
  const auth = {
    signInWithPassword: vi.fn(async () => ({ data: {}, error: { message: 'Invalid login credentials' } })),
    signUp: vi.fn(async () => ({ data: { session: null }, error: null })),
    getSession: vi.fn(async () => ({ data: { session: null } })),
    onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
  }
  return { supabaseConfigured: true, supabase: () => ({ auth }), __auth: auth }
})

describe('progress components', () => {
  it('exposes accessible, clamped progress', () => {
    render(<Meter value={7} max={5} label="Daily target" />)
    const bar = screen.getByRole('progressbar', { name: 'Daily target' })
    expect(bar.getAttribute('aria-valuenow')).toBe('5')
  })
  it('ring renders its content', () => {
    render(<Ring value={1} max={3} label="Goal">1 of 3</Ring>)
    expect(screen.getByText('1 of 3')).toBeTruthy()
  })
  it('quest marks completion for screen readers', () => {
    render(<QuestItem quest={{ id: 'q', kind: 'daily', title: 'Daily target', description: 'Solve 3', progress: 3, target: 3, reward_xp: 60, completed: true, hint: null }} />)
    expect(screen.getByText('(completed)', { exact: false })).toBeTruthy()
    expect(screen.getByText('+60 XP')).toBeTruthy()
  })
})

describe('auth forms', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(() => vi.clearAllMocks())

  async function renderWithAuth(ui: React.ReactElement) {
    const { AuthProvider } = await import('../components/auth/AuthProvider')
    return render(<AuthProvider>{ui}</AuthProvider>)
  }

  it('login validates input before calling Supabase and shows friendly errors', async () => {
    const { LoginForm } = await import('../components/auth/forms')
    const mod = await import('../lib/supabase') as unknown as { __auth: { signInWithPassword: ReturnType<typeof vi.fn> } }
    await renderWithAuth(<LoginForm />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(screen.getByRole('alert').textContent).toMatch(/valid email/)
    expect(mod.__auth.signInWithPassword).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText('Email'), 'a@b.co')
    await user.type(screen.getByLabelText('Password'), 'wrong-pass1')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(mod.__auth.signInWithPassword).toHaveBeenCalledWith({ email: 'a@b.co', password: 'wrong-pass1' })
    expect((await screen.findByRole('alert')).textContent).toMatch(/Incorrect email or password/)
  })

  it('signup enforces password strength and shows the confirmation step', async () => {
    const { SignupForm } = await import('../components/auth/forms')
    const mod = await import('../lib/supabase') as unknown as { __auth: { signUp: ReturnType<typeof vi.fn> } }
    await renderWithAuth(<SignupForm />)
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Email'), 'new@user.dev')
    await user.type(screen.getByLabelText('Password'), 'short')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(screen.getByRole('alert').textContent).toMatch(/8 characters/)
    expect(mod.__auth.signUp).not.toHaveBeenCalled()

    await user.clear(screen.getByLabelText('Password'))
    await user.type(screen.getByLabelText('Password'), 'longenough1')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText('Check your inbox')).toBeTruthy()
  })
})
