import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthProvider';
import { Loader2, Eye, EyeOff } from 'lucide-react';

export default function LoginPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    const { error } = await signIn(email, password);
    if (error) {
      setError(error.message);
      setLoading(false);
    } else {
      const isAdminEmail = email.trim().toLowerCase() === 'admin@dm.com';
      if (isAdminEmail) {
        navigate('/admin', { replace: true });
      } else {
        navigate('/tasks', { replace: true });
      }
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-black px-4 py-8">
      <div className="w-full max-w-sm">
        <div className="mb-5 text-center">
          <img src="/dm-logo.png" alt="DM Logo" className="mx-auto mb-2.5 h-8 w-auto object-contain" />
          <h1 className="text-lg font-semibold tracking-tight text-white">Sign In</h1>
          <p className="mt-0.5 text-xs text-[#BDBDBD]">Access your DM workspace</p>
        </div>

        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-5">
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {error && (
              <div className="rounded-lg bg-black border border-red-500/40 p-2.5 text-xs text-red-400">
                {error.toLowerCase().includes('rate limit')
                  ? 'Email rate limit reached on your Supabase project. If you already created an account, try signing in directly with your email and password.'
                  : error}
              </div>
            )}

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
                  placeholder="Enter your password"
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

            <div className="flex items-center justify-end">
              <Link
                to="/forgot-password"
                className="text-xs font-medium text-[#00E5F0] hover:underline"
              >
                Forgot password?
              </Link>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#00E5F0] hover:bg-[#33ECF5] px-4 py-2 text-xs font-semibold text-black transition-colors disabled:opacity-60 cursor-pointer"
            >
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Sign in
            </button>
          </form>
        </div>

        <p className="mt-4 text-center text-xs text-[#BDBDBD]">
          Don&apos;t have an account?{' '}
          <Link to="/signup" className="font-semibold text-[#00E5F0] hover:underline">
            Sign up
          </Link>
        </p>
      </div>
    </div>
  );
}
