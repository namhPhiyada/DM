import { useEffect, useMemo, useState } from 'react'
import { AuthSession, backendConfigured, deleteReading, fetchReadings, getStoredSession, Reading, saveReading, signIn, signOut } from './backend'
const today = () => new Date().toISOString().slice(0, 10)

function displayDate(date: string) {
  return new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: '2-digit' }).format(new Date(`${date}T12:00:00`))
}

export default function App() {
  const [session, setSession] = useState<AuthSession | null>(getStoredSession)
  const [readings, setReadings] = useState<Reading[]>([])
  const [loading, setLoading] = useState(Boolean(getStoredSession() && backendConfigured))
  const [date, setDate] = useState(today)
  const [morning, setMorning] = useState(() => readings.find(r => r.date === today())?.morning?.toString() || '')
  const [evening, setEvening] = useState(() => readings.find(r => r.date === today())?.evening?.toString() || '')
  const [note, setNote] = useState(() => readings.find(r => r.date === today())?.note || '')
  const [message, setMessage] = useState('')
  const [view, setView] = useState<'today' | 'history' | 'stats'>('today')

  useEffect(() => {
    if (!session || !backendConfigured) { setLoading(false); return }
    let active = true
    setLoading(true)
    fetchReadings()
      .then(items => { if (active) setReadings(items) })
      .catch(error => { if (active) setMessage(error instanceof Error ? error.message : 'โหลดข้อมูลไม่สำเร็จ') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [session])

  const save = async () => {
    const m = morning.trim() ? Number(morning) : null
    const e = evening.trim() ? Number(evening) : null
    if (m === null && e === null) { setMessage('กรอกค่าอย่างน้อยหนึ่งช่วงก่อนบันทึก'); return }
    if ((m !== null && (m < 1 || m > 999)) || (e !== null && (e < 1 || e > 999))) { setMessage('กรุณากรอกค่าระหว่าง 1 ถึง 999 mg/dL'); return }
    try {
      await saveReading({ date, morning: m, evening: e, note: note.trim() })
      setReadings(await fetchReadings())
      setMessage('บันทึกเรียบร้อยแล้ว')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'บันทึกไม่สำเร็จ')
    }
  }

  const edit = (reading: Reading) => {
    setDate(reading.date); setMorning(reading.morning?.toString() || ''); setEvening(reading.evening?.toString() || ''); setNote(reading.note); setView('today')
    setMessage('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const remove = async (dateToRemove: string) => {
    if (!confirm('ลบข้อมูลของวันที่นี้?')) return
    try {
      await deleteReading(dateToRemove)
      setReadings(await fetchReadings())
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'ลบข้อมูลไม่สำเร็จ')
    }
  }

  const exportCsv = () => {
    const csv = ['วันที่,เช้า,เย็น,หมายเหตุ', ...readings.map(r => [r.date, r.morning ?? '', r.evening ?? '', r.note].map(v => `"${String(v).replaceAll('"', '""')}"`).join(','))].join('\n')
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a'); link.href = url; link.download = 'sugar-log.csv'; link.click(); URL.revokeObjectURL(url)
  }

  const stats = useMemo(() => {
    const values = readings.flatMap(r => [r.morning, r.evening].filter((v): v is number => v !== null))
    return {
      count: values.length,
      average: values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : 0,
      latest: values.length ? values[0] : 0,
    }
  }, [readings])

  const chartData = readings.slice(0, 14).reverse()

  if (!backendConfigured) return <BackendSetup />
  if (!session) return <AuthPanel onAuthenticated={setSession} />
  if (loading) return <main className="app"><p className="loading-message">กำลังโหลดข้อมูลของคุณ...</p></main>

  return (
    <main className="app">
      <header>
        <div><p className="eyebrow">{session.user.email || 'บัญชีของฉัน'}</p><h1>บันทึกน้ำตาล</h1></div>
        <div className="header-actions"><button className="icon-button" onClick={exportCsv} aria-label="ส่งออก CSV">↓</button><button className="text-button" onClick={() => { signOut(); setSession(null); setReadings([]) }}>ออกจากระบบ</button></div>
      </header>

      {view === 'today' && <>
        <section className="card form-card">
          <label>วันที่<input type="date" value={date} max={today()} onChange={e => {
            const next = e.target.value; setDate(next)
            const found = readings.find(r => r.date === next)
            setMorning(found?.morning?.toString() || ''); setEvening(found?.evening?.toString() || ''); setNote(found?.note || '')
            setMessage('')
          }} /></label>
          <div className="reading-grid">
            <label><span>เช้า</span><div className="input-wrap"><input inputMode="decimal" type="number" min="1" max="999" placeholder="120" value={morning} onChange={e => setMorning(e.target.value)} /><small>mg/dL</small></div></label>
            <label><span>เย็น</span><div className="input-wrap"><input inputMode="decimal" type="number" min="1" max="999" placeholder="140" value={evening} onChange={e => setEvening(e.target.value)} /><small>mg/dL</small></div></label>
          </div>
          <label>หมายเหตุ<textarea rows={2} placeholder="เช่น อาหารหรือยา" value={note} onChange={e => setNote(e.target.value)} /></label>
          <button className="primary" onClick={save}>บันทึกข้อมูล</button>
          {message && <p className="form-message" role="status">{message}</p>}
        </section>

        <section>
          <div className="section-heading"><h2>ล่าสุด</h2><button onClick={() => setView('history')}>ดูทั้งหมด</button></div>
          <div className="record-list">
            {readings.length === 0 ? <div className="empty">ยังไม่มีข้อมูล เริ่มบันทึกได้เลย</div> : readings.slice(0, 4).map(r => (
              <article className="record" key={r.id} onClick={() => edit(r)}>
                <div className="date-badge"><strong>{new Date(`${r.date}T12:00:00`).getDate()}</strong><span>{new Intl.DateTimeFormat('th-TH', { month: 'short' }).format(new Date(`${r.date}T12:00:00`))}</span></div>
                <div className="record-values"><div><span>เช้า</span><strong>{r.morning ?? '—'}</strong></div><div><span>เย็น</span><strong>{r.evening ?? '—'}</strong></div></div>
                {r.note && <p className="note">{r.note}</p>}
              </article>
            ))}
          </div>
        </section>
      </>}

      {view === 'history' && <section>
        <div className="section-heading"><h2>ประวัติทั้งหมด</h2><span>{readings.length} รายการ</span></div>
        <div className="record-list">
          {readings.map(r => <article className="record history-record" key={r.id}>
            <button className="record-main" onClick={() => edit(r)}><div className="date-badge"><strong>{new Date(`${r.date}T12:00:00`).getDate()}</strong><span>{displayDate(r.date).replace(/\d/g, '')}</span></div><div className="record-values"><div><span>เช้า</span><strong>{r.morning ?? '—'}</strong></div><div><span>เย็น</span><strong>{r.evening ?? '—'}</strong></div></div></button>
            <button className="delete" onClick={() => remove(r.date)} aria-label="ลบ">×</button>
            {r.note && <p className="note full-note">{r.note}</p>}
          </article>)}
          {readings.length === 0 && <div className="empty">ไม่มีประวัติข้อมูล</div>}
        </div>
      </section>}

      {view === 'stats' && <section>
        <h2>ภาพรวม</h2>
        <div className="stats-grid"><div><span>เฉลี่ย</span><strong>{stats.average || '—'}</strong><small>mg/dL</small></div><div><span>บันทึก</span><strong>{stats.count}</strong><small>ครั้ง</small></div></div>
        <div className="card chart-card"><h3>แนวโน้ม 14 วันล่าสุด</h3><Chart data={chartData} /></div>
      </section>}

      <nav className="bottom-nav">
        <button className={view === 'today' ? 'active' : ''} onClick={() => setView('today')}><b>＋</b><span>บันทึก</span></button>
        <button className={view === 'history' ? 'active' : ''} onClick={() => setView('history')}><b>▤</b><span>ประวัติ</span></button>
        <button className={view === 'stats' ? 'active' : ''} onClick={() => setView('stats')}><b>⌁</b><span>สรุป</span></button>
      </nav>
    </main>
  )
}

function BackendSetup() {
  return <main className="app setup-screen"><p className="eyebrow">ต้องตั้งค่าก่อนใช้งาน</p><h1>เชื่อมต่อฐานข้อมูล</h1><p>สร้างโปรเจกต์ Supabase ฟรี แล้วทำตามขั้นตอนนี้เพื่อเปิดใช้งานบัญชีและซิงก์ข้อมูลข้ามอุปกรณ์</p><ol><li>คัดลอกไฟล์ <code>.env.example</code> เป็น <code>.env</code></li><li>ใส่ Project URL และ anon key จาก Supabase ในไฟล์ <code>.env</code></li><li>รันคำสั่งใน <code>supabase/schema.sql</code> ผ่านหน้า SQL Editor ของโปรเจกต์</li><li>เริ่มแอปใหม่หลังบันทึกค่า</li></ol><p className="privacy-note">อย่าใส่ service role key ในแอป หรือเผยแพร่ไฟล์ <code>.env</code></p></main>
}

function AuthPanel({ onAuthenticated }: { onAuthenticated: (session: AuthSession) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setBusy(true)
    setMessage('')
    try {
      onAuthenticated(await signIn(email.trim(), password))
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'ดำเนินการไม่สำเร็จ')
    } finally {
      setBusy(false)
    }
  }

  return <main className="app auth-screen"><header><div><p className="eyebrow">บัญชีส่วนตัว</p><h1>บันทึกน้ำตาล</h1></div></header><section className="card auth-card"><label>อีเมล<input type="email" autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} placeholder="name@example.com" /></label><label>รหัสผ่าน<input type="password" autoComplete="current-password" minLength={6} value={password} onChange={event => setPassword(event.target.value)} placeholder="รหัสผ่าน" /></label><button className="primary" disabled={busy || !email || password.length < 6} onClick={submit}>{busy ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ'}</button>{message && <p className="form-message" role="status">{message}</p>}</section><p className="privacy-note">เข้าสู่ระบบด้วยบัญชีเจ้าของที่สร้างไว้ใน Supabase</p></main>
}

function Chart({ data }: { data: Reading[] }) {
  const points = data.flatMap((r, i) => [r.morning, r.evening].filter((v): v is number => v !== null).map(v => ({ i, v })))
  if (!points.length) return <div className="empty">ข้อมูลยังไม่พอแสดงกราฟ</div>
  const max = Math.max(180, ...points.map(p => p.v)); const min = Math.min(60, ...points.map(p => p.v));
  const width = 300, height = 150, pad = 10
  const morning = data.map((r, i) => r.morning === null ? null : `${pad + i * ((width - pad * 2) / Math.max(data.length - 1, 1))},${height - pad - ((r.morning - min) / (max - min)) * (height - pad * 2)}`).filter(Boolean).join(' ')
  const evening = data.map((r, i) => r.evening === null ? null : `${pad + i * ((width - pad * 2) / Math.max(data.length - 1, 1))},${height - pad - ((r.evening - min) / (max - min)) * (height - pad * 2)}`).filter(Boolean).join(' ')
  return <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="กราฟระดับน้ำตาล"><line x1="10" y1="140" x2="290" y2="140"/><polyline className="morning-line" points={morning}/><polyline className="evening-line" points={evening}/></svg>
}
