import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Loader2, ShieldAlert, Trash2 } from 'lucide-react';
import api from '../../api';
import { useAuth } from '../../context/AuthContext';
import SEO from '../../components/SEO';

export default function DeleteAccountPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [confirmStep, setConfirmStep] = useState(false);
  const [confirmInput, setConfirmInput] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [error, setError] = useState('');

  const handleConfirmDelete = async (e) => {
    e.preventDefault();
    if (confirmInput.trim().toUpperCase() !== 'DELETE') {
      setError('Please type DELETE to confirm permanent account removal.');
      return;
    }

    setDeleting(true);
    setError('');
    try {
      await api.delete('/auth/profile');
      logout();
      setDeleted(true);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to delete account right now. Please try again.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <main className="min-h-[80vh] bg-[#0a0a0a] text-[var(--color-ivory)] px-6 py-24 md:py-32">
      <SEO
        title="Delete Account | The Grand Store"
        description="Request or complete permanent deletion of your The Grand Store account and associated personal data."
      />

      <div className="max-w-2xl mx-auto">
        <p className="text-[11px] uppercase tracking-[0.22em] text-[#c99742] font-semibold mb-3">
          Account &amp; Privacy
        </p>
        <h1 className="font-serif text-3xl md:text-4xl text-white mb-4">
          Delete Your Account
        </h1>
        <p className="text-sm text-[var(--color-ivory-muted)] leading-relaxed mb-8">
          You can permanently delete your The Grand Store account directly here or inside the mobile app under{' '}
          <strong className="text-white">Dashboard → Delete Account Permanently</strong>.
        </p>

        {deleted ? (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-6 space-y-4">
            <div className="flex items-center gap-3 text-emerald-300">
              <CheckCircle2 size={22} />
              <h2 className="text-lg font-serif text-white">Your account has been deleted</h2>
            </div>
            <p className="text-sm text-[var(--color-ivory-muted)] leading-relaxed">
              Your profile, saved addresses, and personal credentials have been removed from our active systems.
            </p>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="px-6 py-2.5 rounded-lg bg-[#c99742] text-black text-xs font-bold uppercase tracking-widest cursor-pointer"
            >
              Return Home
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="rounded-xl border border-white/10 bg-[#12100d] p-6 space-y-4">
              <h2 className="text-sm uppercase tracking-widest text-white font-semibold flex items-center gap-2">
                <ShieldAlert size={16} className="text-[#c99742]" />
                What happens when you delete your account
              </h2>
              <ul className="space-y-2.5 text-sm text-[var(--color-ivory-muted)] list-disc pl-5">
                <li>Your user profile, login credentials, saved delivery addresses, and wishlist are permanently deleted.</li>
                <li>Your unused loyalty credits and active session tokens are revoked immediately.</li>
                <li>Completed tax invoices and statutory transaction records may be retained solely where required by South African law.</li>
              </ul>
            </div>

            {user ? (
              <div className="rounded-xl border border-red-500/25 bg-[#150f0f] p-6 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-widest text-red-400 font-semibold mb-1">
                      Signed In Account
                    </p>
                    <p className="text-base text-white font-medium">{user.name || 'Collector'}</p>
                    <p className="text-xs text-[var(--color-ivory-muted)]">{user.email}</p>
                  </div>
                </div>

                {error && (
                  <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-300 flex items-center gap-2">
                    <AlertTriangle size={15} className="shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                {!confirmStep ? (
                  <button
                    type="button"
                    onClick={() => setConfirmStep(true)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 text-red-300 text-xs font-bold uppercase tracking-widest transition-colors cursor-pointer"
                  >
                    <Trash2 size={14} />
                    <span>Delete My Account</span>
                  </button>
                ) : (
                  <form onSubmit={handleConfirmDelete} className="space-y-4 pt-2 border-t border-white/10">
                    <div>
                      <label className="block text-xs text-[var(--color-ivory-muted)] mb-2">
                        Type <strong className="text-white">DELETE</strong> to confirm permanent deletion:
                      </label>
                      <input
                        type="text"
                        value={confirmInput}
                        onChange={(e) => setConfirmInput(e.target.value)}
                        placeholder="DELETE"
                        className="w-full max-w-xs bg-black/60 border border-red-500/30 rounded-lg px-3.5 py-2 text-sm text-white focus:border-red-400 focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={() => {
                          setConfirmStep(false);
                          setConfirmInput('');
                          setError('');
                        }}
                        className="px-4 py-2.5 rounded-lg border border-white/15 text-xs uppercase tracking-wider text-white/80 hover:text-white cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={deleting}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold uppercase tracking-wider disabled:opacity-50 cursor-pointer"
                      >
                        {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                        <span>{deleting ? 'Deleting...' : 'Confirm Permanent Deletion'}</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-white/10 bg-[#12100d] p-6 space-y-4">
                <p className="text-sm text-[var(--color-ivory-muted)]">
                  Sign in to delete your account instantly, or contact our concierge desk if you no longer have access to your credentials.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    to="/login"
                    className="px-5 py-2.5 rounded-lg bg-[#c99742] text-black text-xs font-bold uppercase tracking-widest hover:bg-[#d8aa58] transition-colors"
                  >
                    Sign In to Delete Account
                  </Link>
                  <Link
                    to="/contact-us"
                    className="px-5 py-2.5 rounded-lg border border-white/15 text-white text-xs font-semibold uppercase tracking-widest hover:border-[#c99742]/50 transition-colors"
                  >
                    Contact Support
                  </Link>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
