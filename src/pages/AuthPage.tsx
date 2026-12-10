import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Upload } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { ApiError, apiRequest } from '../services/apiClient.ts';
import { validateImageFile } from '../services/uploadClient.ts';
import { Organization, UserRole, UserType } from '../types/domain.ts';

const USER_TYPES: UserType[] = ['Individual', 'Student', 'Organization', 'Company'];

export function AuthPage() {
  const {
    login,
    register,
    bootstrapAdmin,
    forgotPassword,
    resetPassword,
    loading,
  } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'login' | 'register' | 'bootstrap' | 'forgot'>('login');
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [userType, setUserType] = useState<UserType>('Individual');
  const [role, setRole] = useState<UserRole.USER | UserRole.FINDER>(UserRole.USER);
  const [organizationId, setOrganizationId] = useState('');
  const [profilePhotoFile, setProfilePhotoFile] = useState<File | null>(null);
  const [profilePhotoPreview, setProfilePhotoPreview] = useState<string | null>(null);

  const [resetStage, setResetStage] = useState<'request' | 'confirm'>('request');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetPreviewHint, setResetPreviewHint] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ needsAdminBootstrap: boolean }>('/auth/bootstrap-status')
      .then((res) => setNeedsBootstrap(res.needsAdminBootstrap))
      .catch(() => {});

    apiRequest<{ organizations: Organization[] }>('/organizations')
      .then((res) => {
        setOrganizations(res.organizations);
        if (res.organizations[0]) setOrganizationId(res.organizations[0].id);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      if (profilePhotoPreview) URL.revokeObjectURL(profilePhotoPreview);
    };
  }, [profilePhotoPreview]);

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (!file) return;
    try {
      validateImageFile(file);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid profile photograph.');
      return;
    }
    setError(null);
    if (profilePhotoPreview) URL.revokeObjectURL(profilePhotoPreview);
    setProfilePhotoFile(file);
    setProfilePhotoPreview(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusNotice(null);
    try {
      if (mode === 'login') {
        await login(email, password);
        navigate('/app');
      } else if (mode === 'register') {
        await register({
          email,
          password,
          name,
          phone: phone.trim() || null,
          userType,
          role,
          organizationId: organizationId || null,
          profilePhotoFile,
        });
        navigate('/app');
      } else if (mode === 'bootstrap') {
        await bootstrapAdmin({ email, password, name });
        navigate('/app');
      } else if (mode === 'forgot') {
        if (resetStage === 'request') {
          const res = await forgotPassword(email);
          setStatusNotice(res.message);
          if (res.resetCodePreview) {
            setResetPreviewHint(res.resetCodePreview);
          }
          setResetStage('confirm');
        } else {
          const res = await resetPassword({
            email,
            resetToken,
            newPassword,
          });
          setStatusNotice(res.message);
          setMode('login');
          setResetStage('request');
          setResetToken('');
          setNewPassword('');
          setResetPreviewHint(null);
        }
      }
    } catch (err) {
      if (err instanceof ApiError) {
        const firstDetail = err.details?.[0]?.message;
        setError(firstDetail ? `${err.message}: ${firstDetail}` : err.message);
      } else {
        setError('Authentication request failed.');
      }
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col justify-center px-4 py-10">
      <div className="max-w-xl w-full mx-auto">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-sm font-medium text-[#64748B] hover:text-[#0F172A] mb-6"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to FINDLY AI</span>
        </Link>

        <div>
          {/* Standard Auth Card */}
          <section
            aria-label="Account authentication"
            className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-xs"
          >
            <h1 className="font-display text-2xl font-bold text-[#0F172A] tracking-tight">
              {mode === 'forgot'
                ? 'Reset FINDLY AI Password'
                : mode === 'register'
                  ? 'Create Your FINDLY AI Account'
                  : 'Sign in to FINDLY AI'}
            </h1>
            <p className="text-sm text-[#64748B] mt-1">
              Access your recovery sessions, active lost &amp; found reports, and organization verification tools.
            </p>

            {/* Segmented Control */}
            <div
              role="group"
              aria-label="Authentication mode"
              className="flex flex-wrap gap-1 p-1 bg-[#F1F5F9] rounded-lg mt-6 border border-slate-200"
            >
              <button
                type="button"
                aria-pressed={mode === 'login'}
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setStatusNotice(null);
                }}
                className={`flex-1 px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  mode === 'login' ? 'bg-[#0F172A] text-white shadow-xs' : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                aria-pressed={mode === 'register'}
                onClick={() => {
                  setMode('register');
                  setError(null);
                  setStatusNotice(null);
                }}
                className={`flex-1 px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  mode === 'register' ? 'bg-[#0F172A] text-white shadow-xs' : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                Create Account
              </button>
              {needsBootstrap && (
                <button
                  type="button"
                  aria-pressed={mode === 'bootstrap'}
                  onClick={() => {
                    setMode('bootstrap');
                    setError(null);
                    setStatusNotice(null);
                  }}
                  className={`flex-1 px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    mode === 'bootstrap' ? 'bg-[#4F46E5] text-white' : 'text-[#4F46E5] hover:bg-white'
                  }`}
                >
                  Claim Admin
                </button>
              )}
            </div>

            {mode === 'bootstrap' && (
              <div className="mt-4 p-3 rounded-lg bg-indigo-50 border border-indigo-200 text-xs text-indigo-950">
                First-run setup: claim the initial Platform Administrator account for this deployment. This option locks automatically once claimed.
              </div>
            )}

            {statusNotice && (
              <div
                role="status"
                aria-live="polite"
                className="mt-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900"
              >
                <p>{statusNotice}</p>
                {resetPreviewHint && (
                  <p className="text-xs mt-1 font-mono-tabular">
                    Verification Reset Code: <strong>{resetPreviewHint}</strong>
                  </p>
                )}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {(mode === 'register' || mode === 'bootstrap') && (
                <div>
                  <label htmlFor="auth-name" className="block text-sm font-medium text-[#0F172A] mb-1.5">
                    Full Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm text-[#0F172A] placeholder:text-[#64748B]"
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-sm font-medium text-[#0F172A] mb-1.5">
                  Email Address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@university.edu"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm text-[#0F172A] placeholder:text-[#64748B]"
                />
              </div>

              {mode !== 'forgot' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="auth-password" className="block text-sm font-medium text-[#0F172A]">
                      Password {mode !== 'login' ? '(min 8 characters)' : ''}
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode('forgot');
                          setResetStage('request');
                          setError(null);
                          setStatusNotice(null);
                        }}
                        className="text-xs font-medium text-[#4F46E5] hover:underline"
                      >
                        Forgot Password?
                      </button>
                    )}
                  </div>
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={mode === 'bootstrap' ? 10 : mode === 'register' ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm text-[#0F172A]"
                  />
                </div>
              )}

              {mode === 'forgot' && resetStage === 'confirm' && (
                <div className="space-y-4">
                  <div>
                    <label htmlFor="reset-code" className="block text-sm font-medium text-[#0F172A] mb-1.5">
                      Reset Code
                    </label>
                    <input
                      id="reset-code"
                      type="text"
                      required
                      minLength={4}
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      placeholder="Enter code from reset notice"
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm font-mono-tabular text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label htmlFor="reset-new-password" className="block text-sm font-medium text-[#0F172A] mb-1.5">
                      New Password (min 8 characters)
                    </label>
                    <input
                      id="reset-new-password"
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm text-[#0F172A]"
                    />
                  </div>
                </div>
              )}

              {mode === 'register' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="auth-phone" className="block text-sm font-medium text-[#0F172A] mb-1.5">
                        Phone Number (Optional)
                      </label>
                      <input
                        id="auth-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+1 555 234 5678"
                        className="w-full px-3.5 py-2.5 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm text-[#0F172A] placeholder:text-[#64748B]"
                      />
                    </div>

                    <div>
                      <label htmlFor="auth-user-type" className="block text-sm font-medium text-[#0F172A] mb-1.5">
                        User Type
                      </label>
                      <select
                        id="auth-user-type"
                        value={userType}
                        onChange={(e) => setUserType(e.target.value as UserType)}
                        className="w-full px-3.5 py-2.5 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm text-[#0F172A]"
                      >
                        {USER_TYPES.map((ut) => (
                          <option key={ut} value={ut}>
                            {ut}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="auth-role" className="block text-sm font-medium text-[#0F172A] mb-1.5">
                        Account Role
                      </label>
                      <select
                        id="auth-role"
                        value={role}
                        onChange={(e) => setRole(e.target.value as UserRole.USER | UserRole.FINDER)}
                        className="w-full px-3.5 py-2.5 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm text-[#0F172A]"
                      >
                        <option value={UserRole.USER}>Owner / Member (User)</option>
                        <option value={UserRole.FINDER}>Good Samaritan (Finder)</option>
                      </select>
                    </div>

                    <div>
                      <label htmlFor="auth-org" className="block text-sm font-medium text-[#0F172A] mb-1.5">
                        Organization / College (Optional)
                      </label>
                      <select
                        id="auth-org"
                        value={organizationId}
                        onChange={(e) => setOrganizationId(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm text-[#0F172A]"
                      >
                        <option value="">Independent / Personal</option>
                        {organizations.map((org) => (
                          <option key={org.id} value={org.id}>
                            {org.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <span className="block text-sm font-medium text-[#0F172A] mb-1.5">
                      Profile Photograph (Optional)
                    </span>
                    <div className="flex items-center gap-3">
                      {profilePhotoPreview && (
                        <img
                          src={profilePhotoPreview}
                          alt="Profile preview"
                          className="w-10 h-10 rounded-full object-cover border border-slate-200"
                        />
                      )}
                      <label
                        htmlFor="auth-profile-photo"
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 hover:border-[#4F46E5] text-xs font-medium text-[#0F172A] cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5 text-[#4F46E5]" aria-hidden="true" />
                        <span>{profilePhotoFile ? profilePhotoFile.name : 'Upload Profile Photo'}</span>
                      </label>
                      <input
                        id="auth-profile-photo"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handlePhotoChange}
                        className="sr-only"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] disabled:opacity-60 text-sm font-semibold text-white transition-colors"
                >
                  {loading
                    ? 'Authenticating...'
                    : mode === 'login'
                      ? 'Sign In'
                      : mode === 'register'
                        ? 'Create Account'
                        : mode === 'bootstrap'
                          ? 'Claim Platform Admin'
                          : resetStage === 'request'
                            ? 'Send Reset Code'
                            : 'Reset Password'}
                </button>
                {mode === 'forgot' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError(null);
                      setResetStage('request');
                    }}
                    className="py-2.5 px-4 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Back to Sign In
                  </button>
                )}
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
