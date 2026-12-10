import React, { createContext, useCallback, useContext, useState } from 'react';
import { SafeUser, UserRole, UserType } from '../types/domain.ts';
import { apiRequest, setAuthToken } from '../services/apiClient.ts';
import { uploadImageFile } from '../services/uploadClient.ts';

interface RegisterParams {
  email: string;
  password: string;
  name: string;
  role: UserRole.USER | UserRole.FINDER;
  organizationId?: string | null;
  phone?: string | null;
  userType?: UserType;
  profilePhotoFile?: File | null;
}

interface AuthContextValue {
  user: SafeUser | null;
  loading: boolean;
  pendingVerificationCode: string | null;
  login: (email: string, password: string) => Promise<SafeUser>;
  register: (params: RegisterParams) => Promise<{ user: SafeUser; verificationCodePreview?: string }>;
  verifyEmail: (verificationToken: string) => Promise<SafeUser>;
  resendVerification: () => Promise<{ verificationCodePreview?: string; message: string }>;
  forgotPassword: (email: string) => Promise<{ ok: boolean; message: string; resetCodePreview?: string }>;
  resetPassword: (params: { email: string; resetToken: string; newPassword: string }) => Promise<{ ok: boolean; message: string }>;
  updateProfile: (params: {
    name?: string;
    phone?: string | null;
    userType?: UserType;
    organizationId?: string | null;
    profileImageUrl?: string | null;
  }) => Promise<SafeUser>;
  bootstrapAdmin: (params: { email: string; password: string; name: string }) => Promise<SafeUser>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SafeUser | null>(null);
  const [loading, setLoading] = useState(false);
  const [pendingVerificationCode, setPendingVerificationCode] = useState<string | null>(null);

  const login = useCallback(async (email: string, password: string) => {
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: SafeUser }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuthToken(res.token);
      setUser(res.user);
      setPendingVerificationCode(null);
      return res.user;
    } finally {
      setLoading(false);
    }
  }, []);

  const register = useCallback(async (params: RegisterParams) => {
    setLoading(true);
    try {
      const { profilePhotoFile, ...payload } = params;
      const res = await apiRequest<{
        token: string;
        user: SafeUser;
        verificationCodePreview?: string;
      }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          email: payload.email,
          password: payload.password,
          name: payload.name,
          role: payload.role,
          organizationId: payload.organizationId ?? null,
          phone: payload.phone || null,
          userType: payload.userType || 'Individual',
        }),
      });
      setAuthToken(res.token);
      let activeUser = res.user;
      if (res.verificationCodePreview) {
        setPendingVerificationCode(res.verificationCodePreview);
      }

      if (profilePhotoFile) {
        try {
          const uploaded = await uploadImageFile(profilePhotoFile, { visibility: 'public' });
          const updated = await apiRequest<{ user: SafeUser }>('/profile', {
            method: 'PATCH',
            body: JSON.stringify({ profileImageUrl: uploaded.url }),
          });
          activeUser = updated.user;
        } catch {
          // Account creation succeeded even if optional avatar upload failed
        }
      }

      setUser(activeUser);
      return { user: activeUser, verificationCodePreview: res.verificationCodePreview };
    } finally {
      setLoading(false);
    }
  }, []);

  const verifyEmail = useCallback(async (verificationToken: string) => {
    const res = await apiRequest<{ ok: boolean; user: SafeUser }>('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ verificationToken }),
    });
    setUser(res.user);
    setPendingVerificationCode(null);
    return res.user;
  }, []);

  const resendVerification = useCallback(async () => {
    const res = await apiRequest<{
      ok: boolean;
      verificationCodePreview?: string;
      message: string;
    }>('/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    if (res.verificationCodePreview) {
      setPendingVerificationCode(res.verificationCodePreview);
    }
    return res;
  }, []);

  const forgotPassword = useCallback(async (email: string) => {
    return apiRequest<{ ok: boolean; message: string; resetCodePreview?: string }>(
      '/auth/forgot-password',
      {
        method: 'POST',
        body: JSON.stringify({ email }),
      }
    );
  }, []);

  const resetPassword = useCallback(
    async (params: { email: string; resetToken: string; newPassword: string }) => {
      return apiRequest<{ ok: boolean; message: string }>('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify(params),
      });
    },
    []
  );

  const updateProfile = useCallback(
    async (params: {
      name?: string;
      phone?: string | null;
      userType?: UserType;
      organizationId?: string | null;
      profileImageUrl?: string | null;
    }) => {
      const res = await apiRequest<{ user: SafeUser }>('/profile', {
        method: 'PATCH',
        body: JSON.stringify(params),
      });
      setUser(res.user);
      return res.user;
    },
    []
  );

  const bootstrapAdmin = useCallback(
    async (params: { email: string; password: string; name: string }) => {
      setLoading(true);
      try {
        const res = await apiRequest<{ token: string; user: SafeUser }>('/auth/bootstrap-admin', {
          method: 'POST',
          body: JSON.stringify(params),
        });
        setAuthToken(res.token);
        setUser(res.user);
        setPendingVerificationCode(null);
        return res.user;
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const logout = useCallback(() => {
    setAuthToken(null);
    setUser(null);
    setPendingVerificationCode(null);
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await apiRequest<{ user: SafeUser }>('/auth/me');
      setUser(res.user);
    } catch {
      setAuthToken(null);
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        pendingVerificationCode,
        login,
        register,
        verifyEmail,
        resendVerification,
        forgotPassword,
        resetPassword,
        updateProfile,
        bootstrapAdmin,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
