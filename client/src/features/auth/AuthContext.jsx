import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { setAccessToken, setRefreshHandler } from '../../lib/apiClient';
import * as authApi from './authApi';

/*
  Who is signed in. The access token lives only in memory (never localStorage, where any
  script could read it). On page load the app asks /auth/refresh: the httpOnly refresh cookie
  brings back the session without asking for the password again.
*/

const AuthContext = createContext(null);
const REFRESH_EARLY_MS = 60 * 1000; // renew one minute before the access token runs out

export function AuthProvider({ children }) {
  const [state, setState] = useState({ status: 'loading', user: null });
  const queryClient = useQueryClient();
  const inFlight = useRef(null);
  const timer = useRef(null);

  const applySession = useCallback((session) => {
    setAccessToken(session.accessToken);
    setState({ status: 'signedIn', user: session.user });
    clearTimeout(timer.current);
    if (session.expiresIn) {
      timer.current = setTimeout(() => refreshRef.current?.(), Math.max(10_000, session.expiresIn * 1000 - REFRESH_EARLY_MS));
    }
  }, []);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    clearTimeout(timer.current);
    setState({ status: 'signedOut', user: null });
  }, []);

  // One refresh at a time: parallel callers share the same request.
  const refresh = useCallback(() => {
    if (!inFlight.current) {
      inFlight.current = authApi
        .refresh()
        .then((session) => {
          applySession(session);
          return session.accessToken;
        })
        .catch(() => {
          clearSession();
          return null;
        })
        .finally(() => {
          inFlight.current = null;
        });
    }
    return inFlight.current;
  }, [applySession, clearSession]);
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  useEffect(() => {
    setRefreshHandler(() => refreshRef.current());
    refresh();
    return () => clearTimeout(timer.current);
  }, [refresh]);

  const login = useCallback(async (credentials) => {
    const session = await authApi.login(credentials);
    queryClient.removeQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('admin') });
    applySession(session);
    return session.user;
  }, [applySession, queryClient]);

  const register = useCallback(async (body) => {
    const session = await authApi.register(body);
    applySession(session);
    return session.user;
  }, [applySession]);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      clearSession();
      // Nothing private stays in the cache for the next person on this browser.
      queryClient.removeQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('admin') });
    }
  }, [clearSession, queryClient]);

  const setUser = useCallback((user) => setState((s) => ({ ...s, user })), []);

  const value = useMemo(
    () => ({
      status: state.status,
      user: state.user,
      isSignedIn: state.status === 'signedIn',
      hasRole: (role) => Boolean(state.user && state.user.roles.includes(role)),
      login,
      register,
      logout,
      setUser,
      applySession,
    }),
    [state, login, register, logout, setUser, applySession],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
