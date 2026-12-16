import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthProvider';
import { Mail, Loader2, Eye, EyeOff } from 'lucide-react';

export default function SignupPage() {
  const { signUp } = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    const result = await signUp(email, password, fullName);
    if (result.error) {
      setError(result.error.message);
      setLoading(false);
    } else if (result.autoLoggedIn) {
      navigate('/tasks', { replace: true });
    } else {
      setSuccess(true);
      setLoading(false);
      setTimeout(() => navigate('/login', { replace: true }), 3000);
    }
  };

  if (success) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black px-4">
        <div className="w-full max-w-sm text-center rounded-xl bg-[#0D0D0D] border border-[#252525] p-6">
          <Mail className="mx-auto mb-3 h-7 w-7 text-[#00E5F0]" />
          <h2 className="text-base font-semibold text-white">Check your email</h2>
          <p className="mt-1.5 text-xs text-[#BDBDBD]">
            We sent a verification link to <strong className="text-white">{email}</strong>. Please verify your email to continue.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-black px-4 py-8">
      <div className="w-full max-w-sm">
        <div className="mb-5 text-center">
          <img src="/dm-logo.png" alt="DM Logo" className="mx-auto mb-2.5 h-8 w-auto object-contain" />
          <h1 className="text-lg font-semibold tracking-tight text-white">Create Account</h1>
          <p className="mt-0.5 text-xs text-[#BDBDBD]">Get started with DM</p>
        </div>

        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-5">
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {error && (
              <div className="rounded-lg bg-black border border-red-500/40 p-2.5 text-xs text-red-400">
                {error}
              </div>
            )}

            <div>
              <label htmlFor="fullName" className="mb-1 block text-[11px] font-medium text-[#BDBDBD] uppercase tracking-wider">
                Full Name
              </label>
              <input
                id="fullName"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
                required
                className="w-full rounded-lg neu-input px-3 py-2 text-[13px]"
              />
            </div>

            <div>
              <label htmlFor="email" className="mb-1 block text-[11px] font-medium text-[#BDBDBD] uppercase tracking-wider">
                Email Address
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
                className="w-full rounded-lg neu-input px-3 py-2 text-[13px]"
              />
            </div>

            <div>
              <label htmlFor="password" className="mb-1 block text-[11px] font-medium text-[#BDBDBD] uppercase tracking-wider">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min. 6 characters"
                  required
                  minLength={6}
                  className="w-full rounded-lg neu-input py-2 pl-3 pr-9 text-[13px]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#BDBDBD] hover:text-[#00E5F0] cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="confirmPassword" className="mb-1 block text-[11px] font-medium text-[#BDBDBD] uppercase tracking-wider">
                Confirm Password
              </label>
              <input
                id="confirmPassword"
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm your password"
                required
                minLength={6}
                className="w-full rounded-lg neu-input px-3 py-2 text-[13px]"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#00E5F0] hover:bg-[#33ECF5] px-4 py-2 text-xs font-semibold text-black transition-colors disabled:opacity-60 cursor-pointer"
            >
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Create account
            </button>
          </form>
        </div>

        <p className="mt-4 text-center text-xs text-[#BDBDBD]">
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-[#00E5F0] hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
