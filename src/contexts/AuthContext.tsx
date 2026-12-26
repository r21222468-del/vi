import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider, testConnection } from '../lib/firebase';
import { ensureUserAndWorkspace } from '../services/firestoreService';
import type { TeamMember, UserProfile } from '../types/models';

interface AuthContextValue {
  authReady: boolean;
  user: User | null;
  profile: UserProfile | null;
  member: TeamMember | null;
  authError: string | null;
  online: boolean;
  refreshProfile: () => Promise<void>;
  signInGoogle: () => Promise<void>;
  signInEmail: (email: string, password: string) => Promise<void>;
  registerEmail: (name: string, email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [member, setMember] = useState<TeamMember | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [online, setOnline] = useState(true);

  const loadMemberData = async (fbUser: User | null) => {
    if (!fbUser || !fbUser.emailVerified) {
      setProfile(null);
      setMember(null);
      return;
    }
    try {
      const result = await ensureUserAndWorkspace();
      setProfile(result.profile);
      setMember(result.member);
      setAuthError(null);
    } catch (err) {
      console.error('Failed to sync member profile:', err);
      setAuthError(err instanceof Error ? err.message : 'Unable to load workspace profile.');
    }
  };

  useEffect(() => {
    void testConnection().then((ok) => setOnline(ok));
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      await loadMemberData(fbUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const refreshProfile = async () => {
    if (auth.currentUser) {
      await auth.currentUser.reload();
      setUser(auth.currentUser);
      await loadMemberData(auth.currentUser);
    }
  };

  const signInGoogle = async () => {
    setAuthError(null);
    await signInWithPopup(auth, googleProvider);
  };

  const signInEmail = async (email: string, password: string) => {
    setAuthError(null);
    await signInWithEmailAndPassword(auth, email.trim(), password);
  };

  const registerEmail = async (name: string, email: string, password: string) => {
    setAuthError(null);
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    await updateProfile(cred.user, { displayName: name.trim() });
    await sendEmailVerification(cred.user);
    setUser(cred.user);
  };

  const resetPassword = async (email: string) => {
    setAuthError(null);
    await sendPasswordResetEmail(auth, email.trim());
  };

  const resendVerification = async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const logout = async () => {
    await signOut(auth);
    setProfile(null);
    setMember(null);
    setAuthError(null);
  };

  return (
    <AuthContext.Provider
      value={{
        authReady,
        user,
        profile,
        member,
        authError,
        online,
        refreshProfile,
        signInGoogle,
        signInEmail,
        registerEmail,
        resetPassword,
        resendVerification,
        logout,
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
