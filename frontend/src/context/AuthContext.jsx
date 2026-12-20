import { createContext, useContext, useEffect, useState } from 'react';
import api from '../api/client';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchMe = async () => {
    try {
      const { data } = await api.get('/auth/me');
      setUser(data.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  // Remember that this device is used for the app, so "/" opens sign-in instead of the public home page.
  useEffect(() => {
    if (!user) return;
    try {
      localStorage.setItem('holdonn.usedApp', '1');
    } catch {
      // Storage is blocked: the public home page shows first, which still has a Sign in button.
    }
  }, [user]);

  useEffect(() => {
    fetchMe();
    // A call came back "subscription expired / company suspended": reload who we are,
    // so the app shows the right screen (access paused, choose a password, or sign in) straight away.
    const onBlocked = () => fetchMe();
    window.addEventListener('holdonn:blocked', onBlocked);
    return () => window.removeEventListener('holdonn:blocked', onBlocked);
  }, []);

  // Gives { twoFactorRequired: true } when the app code is still needed.
  const login = async (email, password, code) => {
    const { data } = await api.post('/auth/login', { email, password, code });
    if (data.user) setUser(data.user);
    return data;
  };

  // Move to another branch / counter; everything after this works in the new branch.
  const switchBranch = async (branchCode, counterCode) => {
    const { data } = await api.post('/auth/switch-branch', { branchCode, counterCode });
    setUser(data.user);
    return data.user;
  };

  // can('invoice.reverse', 'MUM-01'): same rules as the server, for showing or hiding buttons.
  const can = (permission, branchCode = null) => {
    const scope = user?.permissions?.[permission];
    if (!scope) return false;
    return scope === 'all' || !branchCode || branchCode === user.branchCode;
  };

  const logout = async () => {
    await api.post('/auth/logout');
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, switchBranch, can, refresh: fetchMe }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
