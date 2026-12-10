import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, MailCheck, Upload, User as UserIcon } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { apiRequest } from '../services/apiClient.ts';
import { uploadImageFile } from '../services/uploadClient.ts';
import { Organization, UserProfileActivity, UserType } from '../types/domain.ts';
import { StatusIndicator } from '../components/StatusBadge.tsx';

const USER_TYPES: UserType[] = ['Individual', 'Student', 'Organization', 'Company'];

export function SettingsPage() {
  const {
    user,
    pendingVerificationCode,
    verifyEmail,
    resendVerification,
    updateProfile,
    logout,
  } = useAuth();

  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [activity, setActivity] = useState<UserProfileActivity | null>(null);
  const [activeTab, setActiveTab] = useState<
    'lost' | 'responses' | 'sessions' | 'history' | 'notifications' | 'feedback'
  >('lost');

  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [userType, setUserType] = useState<UserType>(user?.userType || 'Individual');
  const [organizationId, setOrganizationId] = useState(user?.organizationId || '');
  const [verifyCode, setVerifyCode] = useState(pendingVerificationCode || '');

  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setName(user.name);
    setPhone(user.phone || '');
    setUserType(user.userType || 'Individual');
    setOrganizationId(user.organizationId || '');
  }, [user]);

  useEffect(() => {
    if (pendingVerificationCode && !verifyCode) {
      setVerifyCode(pendingVerificationCode);
    }
  }, [pendingVerificationCode, verifyCode]);

  useEffect(() => {
    apiRequest<{ organizations: Organization[] }>('/organizations')
      .then((res) => setOrganizations(res.organizations))
      .catch(() => {});
    apiRequest<UserProfileActivity>('/profile/activity')
      .then((res) => setActivity(res))
      .catch(() => {});
  }, [user?.id]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      await updateProfile({
        name: name.trim(),
        phone: phone.trim() || null,
        userType,
        organizationId: organizationId || null,
      });
      setStatusMsg('Profile details saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    setError(null);
    setStatusMsg(null);
    try {
      const uploaded = await uploadImageFile(file, { visibility: 'public' });
      await updateProfile({ profileImageUrl: uploaded.url });
      setStatusMsg('Profile photograph updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload profile photograph.');
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    try {
      await verifyEmail(verifyCode);
      setStatusMsg('Email address verified cleanly.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid verification code.');
    }
  };

  const handleResendCode = async () => {
    setError(null);
    setStatusMsg(null);
    try {
      const res = await resendVerification();
      if (res.verificationCodePreview) {
        setVerifyCode(res.verificationCodePreview);
      }
      setStatusMsg(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reissue verification code.');
    }
  };

  if (!user) return null;

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#0F172A] tracking-tight">
          User Profile &amp; Account Settings
        </h1>
        <p className="text-sm text-[#64748B] mt-1">
          Manage your profile details, email verification, recovery history, and activity records.
        </p>
      </div>

      {statusMsg && (
        <div role="status" aria-live="polite" className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">
          {statusMsg}
        </div>
      )}

      {error && (
        <div role="alert" className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Email Verification Banner */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {user.emailVerified ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
              ) : (
                <MailCheck className="w-4 h-4 text-[#4F46E5]" aria-hidden="true" />
              )}
              <h2 className="font-display text-sm font-semibold text-[#0F172A]">
                Email Verification: {user.emailVerified ? 'Verified' : 'Verification Pending'}
              </h2>
            </div>
            <span className="font-mono-tabular text-xs text-[#64748B]">{user.email}</span>
          </div>

          {!user.emailVerified && (
            <form onSubmit={handleVerifyEmail} className="flex flex-wrap items-center gap-2.5">
              <input
                type="text"
                aria-label="Email verification code"
                required
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value)}
                placeholder="Enter verification code"
                className="px-3 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 text-xs font-mono-tabular text-[#0F172A]"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-xs font-semibold text-white"
              >
                Verify Email
              </button>
              <button
                type="button"
                onClick={handleResendCode}
                className="px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-[#0F172A]"
              >
                Resend Code
              </button>
              {pendingVerificationCode && (
                <span className="text-xs text-[#64748B] font-mono-tabular">
                  Code preview: <strong className="text-[#0F172A]">{pendingVerificationCode}</strong>
                </span>
              )}
            </form>
          )}
        </section>

      {/* Editable Profile Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3.5">
            {user.profileImageUrl ? (
              <img
                src={user.profileImageUrl}
                alt={user.name}
                className="w-14 h-14 rounded-full object-cover border border-slate-200"
              />
            ) : (
              <div className="w-14 h-14 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-[#0F172A]">
                <UserIcon className="w-6 h-6 text-slate-400" aria-hidden="true" />
              </div>
            )}
            <div>
              <h2 className="font-display text-base font-semibold text-[#0F172A]">{user.name}</h2>
              <p className="text-xs text-[#64748B]">
                {user.userType || 'Individual'} · {user.role.replace(/_/g, ' ')}
              </p>
            </div>
          </div>

          <label
            htmlFor="settings-avatar-upload"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-[#F8FAFC] hover:border-[#4F46E5] text-xs font-medium text-[#0F172A] cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-[#4F46E5]" aria-hidden="true" />
            <span>{uploadingAvatar ? 'Uploading...' : 'Update Profile Photo'}</span>
          </label>
          <input
            id="settings-avatar-upload"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleUploadAvatar}
            disabled={uploadingAvatar}
            className="sr-only"
          />
        </div>

        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="profile-name" className="block text-xs font-semibold text-slate-700 mb-1">
                Full Name
              </label>
              <input
                id="profile-name"
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm text-[#0F172A]"
              />
            </div>

            <div>
              <label htmlFor="profile-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                Phone Number (Optional)
              </label>
              <input
                id="profile-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Not provided"
                className="w-full px-3.5 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm text-[#0F172A]"
              />
            </div>

            <div>
              <label htmlFor="profile-user-type" className="block text-xs font-semibold text-slate-700 mb-1">
                User Type
              </label>
              <select
                id="profile-user-type"
                value={userType}
                onChange={(e) => setUserType(e.target.value as UserType)}
                className="w-full px-3.5 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm text-[#0F172A]"
              >
                {USER_TYPES.map((ut) => (
                  <option key={ut} value={ut}>
                    {ut}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="profile-org" className="block text-xs font-semibold text-slate-700 mb-1">
                Organization / College
              </label>
              <select
                id="profile-org"
                value={organizationId}
                onChange={(e) => setOrganizationId(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm text-[#0F172A]"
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

          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-slate-800 disabled:opacity-60 text-xs font-semibold text-white"
          >
            {saving ? 'Saving...' : 'Save Profile Changes'}
          </button>
        </form>
      </section>

      {/* Personal Activity & Recovery History */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-xs">
        <h2 className="font-display text-base font-semibold text-[#0F172A]">
          My Reports, Responses &amp; Recovery History
        </h2>

        <div
          role="tablist"
          aria-label="Account activity sections"
          className="flex flex-wrap gap-1.5 p-1 bg-slate-100 rounded-lg border border-slate-200"
        >
          {[
            { key: 'lost', label: `Lost Reports (${activity?.lostReports.length ?? 0})` },
            { key: 'responses', label: `Found Responses (${activity?.foundResponses.length ?? 0})` },
            { key: 'sessions', label: `Recovery Sessions (${activity?.recoverySessions.length ?? 0})` },
            { key: 'history', label: `Recovery History (${activity?.recoveryHistory.length ?? 0})` },
            { key: 'notifications', label: `Notifications (${activity?.notifications.length ?? 0})` },
            { key: 'feedback', label: `Feedback (${activity?.feedback.length ?? 0})` },
          ].map((tab) => (
            <button
              key={tab.key}
              role="tab"
              type="button"
              aria-selected={activeTab === tab.key}
              onClick={() => setActiveTab(tab.key as typeof activeTab)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                activeTab === tab.key
                  ? 'bg-[#0F172A] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {!activity ? (
          <p className="text-xs text-[#64748B]">Loading account activity...</p>
        ) : (
          <div className="space-y-2.5">
            {activeTab === 'lost' &&
              (activity.lostReports.length === 0 ? (
                <p className="text-xs text-[#64748B]">You have not submitted any lost item reports yet.</p>
              ) : (
                activity.lostReports.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-lg bg-[#F8FAFC] border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#0F172A]">{item.itemName}</p>
                      <p className="text-[#64748B]">
                        {item.location} · {item.dateLost} · {item.category}
                      </p>
                    </div>
                    <StatusIndicator label={item.status} />
                  </div>
                ))
              ))}

            {activeTab === 'responses' &&
              (activity.foundResponses.length === 0 ? (
                <p className="text-xs text-[#64748B]">You have not responded to any community lost reports yet.</p>
              ) : (
                activity.foundResponses.map((resp) => (
                  <div
                    key={resp.id}
                    className="p-3.5 rounded-lg bg-[#F8FAFC] border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#0F172A]">
                        Found at {resp.foundLocation} ({resp.itemCondition || 'Good'})
                      </p>
                      <p className="text-[#64748B]">
                        {resp.dateFound} {resp.approximateTime} · {resp.observations}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusIndicator label={resp.status} />
                      {resp.recoveryRoomId && (
                        <Link
                          to={`/app/recovery-rooms/${resp.recoveryRoomId}`}
                          className="text-[#4F46E5] font-semibold hover:underline"
                        >
                          Open Session
                        </Link>
                      )}
                    </div>
                  </div>
                ))
              ))}

            {activeTab === 'sessions' &&
              (activity.recoverySessions.length === 0 ? (
                <p className="text-xs text-[#64748B]">No active or past recovery sessions yet.</p>
              ) : (
                activity.recoverySessions.map((room) => (
                  <div
                    key={room.id}
                    className="p-3.5 rounded-lg bg-[#F8FAFC] border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#0F172A]">
                        {room.itemName} (<span className="font-mono-tabular">{room.id}</span>)
                      </p>
                      <p className="text-[#64748B]">
                        Owner: {room.ownerDisplayName} · Finder: {room.finderDisplayName}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <StatusIndicator label={room.status} />
                      <Link
                        to={`/app/recovery-rooms/${room.id}`}
                        className="px-3 py-1.5 rounded-lg bg-[#4F46E5] text-white font-semibold"
                      >
                        Open Session
                      </Link>
                    </div>
                  </div>
                ))
              ))}

            {activeTab === 'history' &&
              (activity.recoveryHistory.length === 0 ? (
                <p className="text-xs text-[#64748B]">No completed recoveries recorded yet.</p>
              ) : (
                activity.recoveryHistory.map((rec) => (
                  <div
                    key={rec.id}
                    className="p-3.5 rounded-lg bg-emerald-50/70 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-emerald-950">{rec.notes}</p>
                      <p className="text-emerald-800 font-mono-tabular">
                        Recovered on {new Date(rec.recoveredAt).toLocaleDateString()} · {rec.id}
                      </p>
                    </div>
                    {rec.recoveryRoomId && (
                      <Link
                        to={`/app/recovery-rooms/${rec.recoveryRoomId}`}
                        className="text-[#4F46E5] font-semibold hover:underline"
                      >
                        View Record
                      </Link>
                    )}
                  </div>
                ))
              ))}

            {activeTab === 'notifications' &&
              (activity.notifications.length === 0 ? (
                <p className="text-xs text-[#64748B]">No notifications yet.</p>
              ) : (
                activity.notifications.slice(0, 15).map((n) => (
                  <div
                    key={n.id}
                    className="p-3.5 rounded-lg bg-[#F8FAFC] border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#0F172A]">{n.title}</p>
                      <p className="text-[#64748B]">{n.message}</p>
                    </div>
                    {n.recoveryRoomId && (
                      <Link
                        to={`/app/recovery-rooms/${n.recoveryRoomId}`}
                        className="text-[#4F46E5] font-semibold hover:underline"
                      >
                        Open
                      </Link>
                    )}
                  </div>
                ))
              ))}

            {activeTab === 'feedback' &&
              (activity.feedback.length === 0 ? (
                <p className="text-xs text-[#64748B]">You have not submitted recovery feedback yet.</p>
              ) : (
                activity.feedback.map((fb) => (
                  <div
                    key={fb.id}
                    className="p-3.5 rounded-lg bg-[#F8FAFC] border border-slate-200 space-y-1 text-xs"
                  >
                    <div className="flex justify-between font-semibold text-[#0F172A]">
                      <span>Session {fb.roomId}</span>
                      <span className="font-mono-tabular text-amber-600">{fb.overallRating}/5</span>
                    </div>
                    <p className="text-[#64748B]">{fb.platformFeedback}</p>
                    {fb.thankYouMessage && <p className="text-[#0F172A]">&ldquo;{fb.thankYouMessage}&rdquo;</p>}
                  </div>
                ))
              ))}
          </div>
        )}
      </section>

      <div>
        <button
          type="button"
          onClick={logout}
          className="px-4 py-2 rounded-lg bg-white border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50"
        >
          End Current Session
        </button>
      </div>
    </div>
  );
}
