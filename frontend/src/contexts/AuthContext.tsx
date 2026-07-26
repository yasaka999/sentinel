import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import * as authApi from '../api/auth'

const TOKEN_KEY = 'sentinel_jwt'
const USERNAME_KEY = 'sentinel_username'

interface AuthState {
  token: string | null
  username: string | null
  loading: boolean
}

interface AuthContextValue extends AuthState {
  login: (username: string, password: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    token: localStorage.getItem(TOKEN_KEY),
    username: localStorage.getItem(USERNAME_KEY),
    loading: true,
  })
  const navigate = useNavigate()

  useEffect(() => {
    if (state.token) {
      authApi
        .getMe()
        .then((user) => {
          setState({ token: state.token, username: user.username, loading: false })
        })
        .catch(() => {
          localStorage.removeItem(TOKEN_KEY)
          localStorage.removeItem(USERNAME_KEY)
          setState({ token: null, username: null, loading: false })
          navigate('/login', { replace: true })
        })
    } else {
      setState((prev) => ({ ...prev, loading: false }))
    }
  }, [])

  const login = useCallback(async (username: string, password: string) => {
    const res = await authApi.login({ username, password })
    localStorage.setItem(TOKEN_KEY, res.access_token)
    localStorage.setItem(USERNAME_KEY, res.username)
    setState({ token: res.access_token, username: res.username, loading: false })
    navigate('/', { replace: true })
  }, [navigate])

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(USERNAME_KEY)
    setState({ token: null, username: null, loading: false })
    navigate('/login', { replace: true })
  }, [navigate])

  return (
    <AuthContext.Provider value={{ ...state, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be inside AuthProvider')
  return ctx
}
