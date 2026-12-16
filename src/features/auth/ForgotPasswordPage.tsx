import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthProvider';
import { Mail, Loader2, ArrowLeft } from 'lucide-react';

export default function ForgotPasswordPage() {
  const { resetPassword } = useAuth();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    const { error } = await resetPassword(email);
    if (error) {
      setError(error.message);
      setLoading(false);
    } else {
      setSent(true);
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-black px-4 py-8">
      <div className="w-full max-w-sm">
        <div className="mb-5 text-center">
          <img src="/dm-logo.png" alt="DM Logo" className="mx-auto mb-2.5 h-8 w-auto object-contain" />
          <h1 className="text-lg font-semibold tracking-tight text-white">Reset Password</h1>
          <p className="mt-0.5 text-xs text-[#BDBDBD]">Enter your email to receive a reset link</p>
        </div>

        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-5">
          {sent ? (
            <div className="text-center">
              <Mail className="mx-auto mb-3 h-7 w-7 text-[#00E5F0]" />
              <h2 className="text-sm font-semibold text-white">Check your email</h2>
              <p className="mt-1.5 text-xs text-[#BDBDBD]">
                We sent a password reset link to <strong className="text-white">{email}</strong>.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {error && (
                <div className="rounded-lg bg-black border border-red-500/40 p-2.5 text-xs text-red-400">
                  {error}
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

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#00E5F0] hover:bg-[#33ECF5] px-4 py-2 text-xs font-semibold text-black transition-colors disabled:opacity-60 cursor-pointer"
              >
                {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Send reset link
              </button>
            </form>
          )}
        </div>

        <div className="mt-4 text-center">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#00E5F0] border border-[#00E5F0] bg-[#0D0D0D] hover:bg-[#00E5F0]/10 px-3.5 py-1.5 rounded-lg"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to sign in
          </Link>
        </div>
      </div>
    </div>
  );
}
