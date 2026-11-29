import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getToken, setToken, setUnauthorizedHandler } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    if (!getToken()) return setReady(true);
    api
      .get('/auth/me')
      .then(setUser)
      .catch(() => setToken(null))
      .finally(() => setReady(true));
  }, [logout]);

  // Ouvre une session à partir d'une réponse { token, user } (connexion ou première installation)
  const startSession = ({ token, user }) => {
    setToken(token);
    setUser(user);
  };

  const login = async (username, password) => startSession(await api.post('/auth/login', { username, password }));

  return <AuthContext.Provider value={{ user, ready, login, logout, startSession }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
