export type Reading = {
  id: string
  date: string
  morning: number | null
  evening: number | null
  morning_time: string | null
  evening_time: string | null
  note: string
}

export type AuthSession = {
  access_token: string
  refresh_token: string
  expires_at?: number
  expires_in?: number
  user: { id: string; email?: string }
}

const SESSION_KEY = 'sugar-log-auth-session-v1'
const baseUrl = import.meta.env.VITE_SUPABASE_URL?.replace(/\/$/, '')
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const backendConfigured = Boolean(baseUrl && anonKey)

export function getStoredSession(): AuthSession | null {
  try {
    const value = localStorage.getItem(SESSION_KEY)
    return value ? JSON.parse(value) as AuthSession : null
  } catch {
    return null
  }
}

function storeSession(session: AuthSession | null) {
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session))
  else localStorage.removeItem(SESSION_KEY)
}

async function request<T>(path: string, init: RequestInit = {}, accessToken?: string): Promise<T> {
  if (!baseUrl || !anonKey) throw new Error('ยังไม่ได้ตั้งค่า Supabase')
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${accessToken || anonKey}`,
      'Content-Type': 'application/json',
      ...init.headers,
    },
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(payload?.msg || payload?.message || payload?.error_description || payload?.error || 'เชื่อมต่อระบบไม่สำเร็จ')
  return payload as T
}

export async function signIn(email: string, password: string): Promise<AuthSession> {
  const session = await request<AuthSession>('/auth/v1/token?grant_type=password', {
    method: 'POST', body: JSON.stringify({ email, password }),
  })
  storeSession(session)
  return session
}

export function signOut() {
  storeSession(null)
}

async function validSession(): Promise<AuthSession> {
  const session = getStoredSession()
  if (!session) throw new Error('กรุณาเข้าสู่ระบบอีกครั้ง')
  if (!session.expires_at || session.expires_at * 1000 > Date.now() + 60_000) return session
  const refreshed = await request<AuthSession>('/auth/v1/token?grant_type=refresh_token', {
    method: 'POST', body: JSON.stringify({ refresh_token: session.refresh_token }),
  })
  storeSession(refreshed)
  return refreshed
}

export async function fetchReadings(): Promise<Reading[]> {
  const session = await validSession()
  return request<Reading[]>('/rest/v1/sugar_readings?select=id,date,morning,evening,morning_time,evening_time,note&order=date.desc', {}, session.access_token)
}

export async function saveReading(reading: Omit<Reading, 'id'>): Promise<void> {
  const session = await validSession()
  await request('/rest/v1/sugar_readings?on_conflict=user_id,date', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ ...reading, user_id: session.user.id }),
  }, session.access_token)
}

export async function deleteReading(date: string): Promise<void> {
  const session = await validSession()
  await request(`/rest/v1/sugar_readings?date=eq.${encodeURIComponent(date)}&user_id=eq.${encodeURIComponent(session.user.id)}`, {
    method: 'DELETE', headers: { Prefer: 'return=minimal' },
  }, session.access_token)
}
