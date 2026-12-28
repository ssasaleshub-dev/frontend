import React, { createContext, useContext, useState, useEffect, useRef, type ReactNode } from 'react';
import authService from '../services/api/authService';
import pushNotificationService from '../services/pushNotificationService';
import { signedOutOfApp, watchUserActivity } from '../services/userActivity';
// CALL POPUP OFF
// import callTrackingService from '../services/callTrackingService';
import { holdBackgroundWork } from '../firstPage';
import type { User, AuthContextType } from '../types';

const AuthContext = createContext<AuthContextType | null>(null);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(() => authService.getToken());
  const [user, setUser] = useState<User | null>(() => authService.getUser());
  const [loading, setLoading] = useState<boolean>(false);
  const hasFetchedRef = useRef<boolean>(false);

  // CALL POPUP OFF
  // useEffect(() => callTrackingService.syncSession(), [token]);

  useEffect(() => (token ? watchUserActivity() : undefined), [token]);

  useEffect(() => {
    if (token && !hasFetchedRef.current) {
      hasFetchedRef.current = true;
      authService.getAccount()
        .then((account) => {
          if (account) {
            setUser(account);
            localStorage.setItem('ssa_user', JSON.stringify(account));
            const storedFcm = pushNotificationService.getStoredToken();
            if (storedFcm) {
              pushNotificationService.syncTokenWithBackend(storedFcm, account.login);
            }
          }
        })
        .catch(() => {
          // Keep cached user on network blip
        })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    const handleFcmTokenRegistered = (e: any) => {
      const fcmToken = e.detail?.token;
      if (fcmToken && user?.login) {
        pushNotificationService.syncTokenWithBackend(fcmToken, user.login);
      }
    };
    window.addEventListener('ssa_fcm_token_registered', handleFcmTokenRegistered);
    return () => {
      window.removeEventListener('ssa_fcm_token_registered', handleFcmTokenRegistered);
    };
  }, [user]);

  const login = async (username: string, password: string, rememberMe: boolean = true) => {
    hasFetchedRef.current = true;
    const data = await authService.login(username, password, rememberMe);
    holdBackgroundWork();
    setToken(data.token);
    setUser(data.user);
    const storedFcm = pushNotificationService.getStoredToken();
    if (storedFcm) {
      pushNotificationService.resetSyncState();
      pushNotificationService.syncTokenWithBackend(storedFcm, data.user?.login);
    }
    return data;
  };

  const logout = () => {
    try {
      pushNotificationService.unregisterTokenOnLogout(user?.login);
    } catch {}
    signedOutOfApp();
    authService.logout();
    hasFetchedRef.current = false;
    setToken(null);
    setUser(null);
  };

  const updateUserAvatar = async (imageUrl: string) => {
    if (!user) return;
    const updatedUser: User = { ...user, imageUrl };
    await authService.updateAccount(updatedUser);
    setUser(updatedUser);
    localStorage.setItem('ssa_user', JSON.stringify(updatedUser));
  };

  const updateUserProfile = async (updatedData: Partial<User>) => {
    if (!user) return;
    const updatedUser: User = { ...user, ...updatedData };
    await authService.updateAccount(updatedUser);
    setUser(updatedUser);
    localStorage.setItem('ssa_user', JSON.stringify(updatedUser));
  };

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        loading,
        isAuthenticated: Boolean(token),
        login,
        logout,
        updateUserAvatar,
        updateUserProfile,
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

export default AuthContext;
