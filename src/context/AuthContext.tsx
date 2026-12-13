import React, { createContext, useContext, useEffect, useState } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { clearLegacyDemoStorage } from '../lib/storage';
import {
  getOrCreateDeviceId,
  registerDeviceSession,
  fetchDeviceSessions,
} from '../lib/deviceSessions';
import { useToast } from './ToastContext';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  isConfigured: boolean;
  isPasswordRecovery: boolean;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUp: (email: string, password: string) => Promise<{ error: Error | null }>;
  resetPassword: (email: string) => Promise<{ error: Error | null }>;
  updatePassword: (newPassword: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(() =>
    typeof window !== 'undefined' && window.location.hash.includes('type=recovery')
  );
  const { showToast } = useToast();

  useEffect(() => {
    clearLegacyDemoStorage();

    if (!isSupabaseConfigured || !supabase) {
      setUser(null);
      setSession(null);
      setLoading(false);
      return;
    }

    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        setSession(session);
        setUser(session?.user ?? null);
        setLoading(false);
      })
      .catch((err) => {
        console.warn('Supabase getSession error:', err);
        setSession(null);
        setUser(null);
        setLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }
      if (event === 'SIGNED_IN' && session?.user?.id) {
        void registerDeviceSession(session.user.id, { clearRevoked: true });
      }
      setSession(session);
      setUser(session?.user ?? null);
      setLoading(false);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    if (!isSupabaseConfigured || !supabase) {
      const err = new Error('Supabase is not configured. Please check your environment variables.');
      showToast({
        type: 'error',
        title: 'Configuration Missing',
        message: err.message,
      });
      return { error: err };
    }

    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      setUser(data.user);
      setSession(data.session);
      showToast({
        type: 'success',
        title: 'Signed in successfully',
        message: `Welcome back, ${data.user?.email}`,
      });
      return { error: null };
    } catch (err: unknown) {
      const error = err as Error;
      showToast({
        type: 'error',
        title: 'Sign In Failed',
        message: error.message || 'Check your credentials and try again.',
      });
      return { error };
    }
  };

  const signUp = async (email: string, password: string) => {
    if (!isSupabaseConfigured || !supabase) {
      const err = new Error('Supabase is not configured. Please check your environment variables.');
      showToast({
        type: 'error',
        title: 'Configuration Missing',
        message: err.message,
      });
      return { error: err };
    }

    try {
      // Try custom SMTP auth endpoint first (uses SUPABASE_SERVICE_ROLE_KEY + SMTP_*)
      const customResp = await fetch('/api/auth-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'signup',
          email,
          password,
          redirectTo: window.location.origin,
        }),
      }).catch(() => null);

      if (customResp && customResp.ok) {
        const customData = await customResp.json().catch(() => ({}));
        if (customData.sentViaSmtp) {
          showToast({
            type: 'success',
            title: 'Verification Email Sent',
            message: 'Check your email inbox to verify and activate your account.',
          });
          return { error: null };
        }
      } else if (customResp && !customResp.ok) {
        const errData = await customResp.json().catch(() => ({}));
        if (errData?.error) throw new Error(errData.error);
      }

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: window.location.origin,
        },
      });
      if (error) throw error;
      if (data.user && !data.session) {
        showToast({
          type: 'info',
          title: 'Confirmation Email Sent',
          message: 'Please check your inbox to confirm your Tracker account.',
        });
      } else if (data.user) {
        setUser(data.user);
        setSession(data.session);
        showToast({
          type: 'success',
          title: 'Account Created',
          message: `Welcome to Tracker, ${data.user.email}!`,
        });
      }
      return { error: null };
    } catch (err: unknown) {
      const error = err as Error;
      showToast({
        type: 'error',
        title: 'Sign Up Failed',
        message: error.message || 'Could not create account.',
      });
      return { error };
    }
  };

  const resetPassword = async (email: string) => {
    if (!isSupabaseConfigured || !supabase) {
      return { error: new Error('Supabase is not configured.') };
    }
    try {
      const customResp = await fetch('/api/auth-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'recovery',
          email,
          redirectTo: window.location.origin,
        }),
      }).catch(() => null);

      if (customResp && customResp.ok) {
        const customData = await customResp.json().catch(() => ({}));
        if (customData.sentViaSmtp) {
          showToast({
            type: 'success',
            title: 'Reset Email Sent',
            message: `Password reset link sent to ${email} via SMTP.`,
          });
          return { error: null };
        }
      } else if (customResp && !customResp.ok) {
        const errData = await customResp.json().catch(() => ({}));
        if (errData?.error) throw new Error(errData.error);
      }

      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin,
      });
      if (error) throw error;
      showToast({
        type: 'success',
        title: 'Reset Email Sent',
        message: `Check ${email} for the password reset link.`,
      });
      return { error: null };
    } catch (err: unknown) {
      const error = err as Error;
      showToast({
        type: 'error',
        title: 'Reset Failed',
        message: error.message || 'Could not send reset email.',
      });
      return { error };
    }
  };

  const updatePassword = async (newPassword: string) => {
    if (!isSupabaseConfigured || !supabase) {
      return { error: new Error('Supabase is not configured.') };
    }
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setIsPasswordRecovery(false);
      showToast({
        type: 'success',
        title: 'Password Updated',
        message: 'Your password has been changed successfully.',
      });
      return { error: null };
    } catch (err: unknown) {
      const error = err as Error;
      showToast({
        type: 'error',
        title: 'Update Failed',
        message: error.message || 'Could not update password.',
      });
      return { error };
    }
  };

  // Register current device in Supabase & watch for remote sign-out from another device
  useEffect(() => {
    if (!user?.id || !isSupabaseConfigured || !supabase) return;
    const uid = user.id;
    const myDeviceId = getOrCreateDeviceId();
    let cancelled = false;

    const checkDevices = async () => {
      try {
        const res = await fetchDeviceSessions(uid);
        if (!cancelled && res.revokedIds.includes(myDeviceId)) {
          await supabase?.auth.signOut().catch(() => {});
          setUser(null);
          setSession(null);
          showToast({
            type: 'info',
            title: 'Signed Out Remotely',
            message: 'This device was signed out from another session.',
          });
        }
      } catch {
        // ignore
      }
    };

    void registerDeviceSession(uid);
    const heartbeatId = window.setInterval(() => {
      void registerDeviceSession(uid);
      void checkDevices();
    }, 60_000);

    const onRealtime = () => {
      void checkDevices();
    };
    window.addEventListener('avdhut-realtime-updated', onRealtime);

    return () => {
      cancelled = true;
      window.clearInterval(heartbeatId);
      window.removeEventListener('avdhut-realtime-updated', onRealtime);
    };
  }, [user?.id, showToast]);

  const signOut = async () => {
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    setUser(null);
    setSession(null);
    showToast({
      type: 'info',
      title: 'Signed Out',
      message: 'You have been signed out of Tracker.',
    });
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        loading,
        isConfigured: isSupabaseConfigured,
        isPasswordRecovery,
        signIn,
        signUp,
        resetPassword,
        updatePassword,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
