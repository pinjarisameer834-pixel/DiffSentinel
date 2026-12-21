import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  fetchCurrentUser,
  loginUser,
  logoutUser,
  signupUser,
} from '../api.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [booting, setBooting] = useState(true)

  useEffect(() => {
    let active = true
    fetchCurrentUser()
      .then((next) => {
        if (active) setUser(next)
      })
      .finally(() => {
        if (active) setBooting(false)
      })
    return () => {
      active = false
    }
  }, [])

  const signup = useCallback(async (payload) => {
    const next = await signupUser(payload)
    setUser(next)
    return next
  }, [])

  const login = useCallback(async (payload) => {
    const next = await loginUser(payload)
    setUser(next)
    return next
  }, [])

  const logout = useCallback(async () => {
    await logoutUser()
    setUser(null)
  }, [])

  const value = useMemo(
    () => ({
      user,
      booting,
      isAuthenticated: Boolean(user),
      signup,
      login,
      logout,
    }),
    [user, booting, signup, login, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
