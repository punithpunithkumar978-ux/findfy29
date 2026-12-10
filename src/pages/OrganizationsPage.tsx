import React, { useEffect, useState } from 'react';
import { Building2, Plus, Users } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { apiRequest } from '../services/apiClient.ts';
import {
  Organization,
  OrganizationMember,
  OrganizationType,
  UserRole,
} from '../types/domain.ts';

export function OrganizationsPage() {
  const { user } = useAuth();
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [members, setMembers] = useState<OrganizationMember[]>([]);
  const [selectedOrgId, setSelectedOrgId] = useState<string>('');

  const [newOrgName, setNewOrgName] = useState('');
  const [newOrgType, setNewOrgType] = useState<OrganizationType>(OrganizationType.UNIVERSITY);
  const [newOrgCity, setNewOrgCity] = useState('');

  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<UserRole.USER | UserRole.FINDER | UserRole.ORG_ADMIN>(
    UserRole.ORG_ADMIN
  );

  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const isAdmin = user?.role === UserRole.ORG_ADMIN || user?.role === UserRole.PLATFORM_ADMIN;
  const isPlatformAdmin = user?.role === UserRole.PLATFORM_ADMIN;

  const loadOrgs = async () => {
    const res = await apiRequest<{ organizations: Organization[] }>('/organizations');
    setOrganizations(res.organizations);
    const activeId = selectedOrgId || user?.organizationId || res.organizations[0]?.id || '';
    if (activeId) {
      setSelectedOrgId(activeId);
    }
  };

  useEffect(() => {
    loadOrgs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedOrgId || !isAdmin) return;
    apiRequest<{ members: OrganizationMember[] }>(`/organizations/${selectedOrgId}/members`)
      .then((res) => setMembers(res.members))
      .catch(() => setMembers([]));
  }, [selectedOrgId, isAdmin]);

  const handleToggleCrossOrg = async (org: Organization) => {
    setError(null);
    setStatusMsg(null);
    try {
      await apiRequest(`/organizations/${org.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ crossOrgSearchAuthorized: !org.crossOrgSearchAuthorized }),
      });
      setStatusMsg(`Updated cross-organization search policy for ${org.name}.`);
      await loadOrgs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update policy.');
    }
  };

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    try {
      await apiRequest('/organizations', {
        method: 'POST',
        body: JSON.stringify({
          name: newOrgName,
          type: newOrgType,
          city: newOrgCity,
          crossOrgSearchAuthorized: false,
        }),
      });
      setNewOrgName('');
      setNewOrgCity('');
      setStatusMsg('New organization created.');
      await loadOrgs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create organization.');
    }
  };

  const handleAssignMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrgId) return;
    setError(null);
    setStatusMsg(null);
    try {
      await apiRequest(`/organizations/${selectedOrgId}/members`, {
        method: 'POST',
        body: JSON.stringify({ email: memberEmail, role: memberRole }),
      });
      setMemberEmail('');
      setStatusMsg('Organization membership updated.');
      const res = await apiRequest<{ members: OrganizationMember[] }>(
        `/organizations/${selectedOrgId}/members`
      );
      setMembers(res.members);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to assign member.');
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#0F172A] tracking-tight">
          Organizations &amp; Isolation Policies
        </h1>
        <p className="text-sm text-[#64748B] mt-1">
          Reports stay isolated within each institution unless partner cross-organization search is explicitly authorized.
        </p>
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {statusMsg && (
        <div role="status" aria-live="polite" className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-4">
          {organizations.map((org) => {
            const canManageOrg =
              isPlatformAdmin || (user?.role === UserRole.ORG_ADMIN && user.organizationId === org.id);
            return (
              <article
                key={org.id}
                className={`bg-white border rounded-xl p-5 space-y-3 shadow-xs ${
                  selectedOrgId === org.id ? 'border-[#4F46E5] ring-1 ring-[#4F46E5]' : 'border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-[#64748B]">
                      {org.type} · {org.city} · <span className="font-mono-tabular">{org.id}</span>
                    </p>
                    <h2 className="font-display text-base font-semibold text-[#0F172A] mt-0.5 flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-[#4F46E5]" aria-hidden="true" />
                      <span>{org.name}</span>
                    </h2>
                  </div>

                  {isAdmin && (
                    <button
                      type="button"
                      aria-pressed={selectedOrgId === org.id}
                      onClick={() => setSelectedOrgId(org.id)}
                      className="px-3 py-1.5 rounded-lg bg-[#F8FAFC] border border-slate-200 hover:border-slate-300 text-xs font-medium text-[#0F172A]"
                    >
                      Manage Staff
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
                  <span className="text-[#64748B]">
                    Cross-Org Search:{' '}
                    <strong className={org.crossOrgSearchAuthorized ? 'text-emerald-700' : 'text-[#0F172A]'}>
                      {org.crossOrgSearchAuthorized ? 'Authorized' : 'Strictly Isolated'}
                    </strong>
                  </span>
                  {canManageOrg && (
                    <button
                      type="button"
                      onClick={() => handleToggleCrossOrg(org)}
                      className="text-xs font-semibold text-[#4F46E5] hover:underline"
                    >
                      {org.crossOrgSearchAuthorized ? 'Disable Cross-Search' : 'Authorize Cross-Search'}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        <div className="lg:col-span-5 space-y-6">
          {isAdmin && selectedOrgId && (
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-xs">
              <h2 className="font-display text-base font-semibold text-[#0F172A] flex items-center gap-2">
                <Users className="w-4 h-4 text-[#4F46E5]" aria-hidden="true" />
                <span>Organization Members</span>
              </h2>
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {members.map((m) => (
                  <div
                    key={m.id}
                    className="p-2.5 rounded-lg bg-[#F8FAFC] border border-slate-200 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[#0F172A] truncate">{m.userName}</p>
                      <p className="text-[#64748B] truncate">{m.userEmail}</p>
                    </div>
                    <span className="font-mono-tabular font-semibold text-[#4F46E5] shrink-0">
                      {m.role.replace(/_/g, ' ')}
                    </span>
                  </div>
                ))}
              </div>

              <form onSubmit={handleAssignMember} className="space-y-3 pt-3 border-t border-slate-100">
                <label htmlFor="member-email" className="block text-xs font-medium text-[#0F172A]">
                  Assign User to Organization
                </label>
                <input
                  id="member-email"
                  type="email"
                  required
                  value={memberEmail}
                  onChange={(e) => setMemberEmail(e.target.value)}
                  placeholder="Registered user email"
                  className="w-full px-3 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 text-xs text-[#0F172A]"
                />
                <select
                  aria-label="Member role"
                  value={memberRole}
                  onChange={(e) =>
                    setMemberRole(e.target.value as UserRole.USER | UserRole.FINDER | UserRole.ORG_ADMIN)
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 text-xs text-[#0F172A]"
                >
                  <option value={UserRole.USER}>User</option>
                  <option value={UserRole.FINDER}>Finder</option>
                  <option value={UserRole.ORG_ADMIN}>Organization Admin</option>
                </select>
                <button
                  type="submit"
                  className="w-full py-2 rounded-lg bg-[#0F172A] hover:bg-slate-800 text-xs font-semibold text-white"
                >
                  Assign Member
                </button>
              </form>
            </section>
          )}

          {isPlatformAdmin && (
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-xs">
              <h2 className="font-display text-base font-semibold text-[#0F172A] flex items-center gap-2">
                <Plus className="w-4 h-4 text-[#4F46E5]" aria-hidden="true" />
                <span>Register New Organization</span>
              </h2>
              <form onSubmit={handleCreateOrg} className="space-y-3">
                <div>
                  <label htmlFor="new-org-name" className="block text-xs font-medium text-[#0F172A] mb-1">
                    Organization Name
                  </label>
                  <input
                    id="new-org-name"
                    type="text"
                    required
                    value={newOrgName}
                    onChange={(e) => setNewOrgName(e.target.value)}
                    placeholder="e.g., Central Airport Terminal 2"
                    className="w-full px-3 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 text-xs text-[#0F172A]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="new-org-type" className="block text-xs font-medium text-[#0F172A] mb-1">
                      Type
                    </label>
                    <select
                      id="new-org-type"
                      value={newOrgType}
                      onChange={(e) => setNewOrgType(e.target.value as OrganizationType)}
                      className="w-full px-3 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 text-xs text-[#0F172A]"
                    >
                      {Object.values(OrganizationType).map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="new-org-city" className="block text-xs font-medium text-[#0F172A] mb-1">
                      City
                    </label>
                    <input
                      id="new-org-city"
                      type="text"
                      required
                      value={newOrgCity}
                      onChange={(e) => setNewOrgCity(e.target.value)}
                      placeholder="City"
                      className="w-full px-3 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 text-xs text-[#0F172A]"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="w-full py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-xs font-semibold text-white"
                >
                  Create Organization
                </button>
              </form>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
