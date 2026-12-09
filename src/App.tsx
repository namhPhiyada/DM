import { useEffect, useMemo, useState } from 'react'
import { AuthSession, backendConfigured, deleteReading, fetchReadings, getStoredSession, Reading, saveReading, signIn, signOut } from './backend'
const today = () => new Date().toISOString().slice(0, 10)

function displayDate(date: string) {
  const [year, month, day] = date.split('-')
  return `${day}/${month}/${year}`
}

export default function App() {
  const [session, setSession] = useState<AuthSession | null>(getStoredSession)
  const [readings, setReadings] = useState<Reading[]>([])
  const [loading, setLoading] = useState(Boolean(getStoredSession() && backendConfigured))
  const [date, setDate] = useState(today)
  const [morning, setMorning] = useState(() => readings.find(r => r.date === today())?.morning?.toString() || '')
  const [evening, setEvening] = useState(() => readings.find(r => r.date === today())?.evening?.toString() || '')
  const [morningTime, setMorningTime] = useState('')
  const [eveningTime, setEveningTime] = useState('')
  const [note, setNote] = useState(() => readings.find(r => r.date === today())?.note || '')
  const [message, setMessage] = useState('')
  const [savingPeriod, setSavingPeriod] = useState<'morning' | 'evening' | null>(null)
  const [historyFrom, setHistoryFrom] = useState('')
  const [historyTo, setHistoryTo] = useState('')
  const [view, setView] = useState<'today' | 'history' | 'stats'>('today')

  useEffect(() => {
    if (!session || !backendConfigured) { setLoading(false); return }
    let active = true
    setLoading(true)
    fetchReadings()
      .then(items => {
        if (!active) return
        setReadings(items)
        const reading = items.find(item => item.date === date)
        setMorning(reading?.morning?.toString() || '')
        setEvening(reading?.evening?.toString() || '')
        setMorningTime(reading?.morning_time || '')
        setEveningTime(reading?.evening_time || '')
        setNote(reading?.note || '')
      })
      .catch(error => { if (active) setMessage(error instanceof Error ? error.message : 'โหลดข้อมูลไม่สำเร็จ') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [session])

  const savePeriod = async (period: 'morning' | 'evening') => {
    const rawValue = period === 'morning' ? morning : evening
    const value = rawValue.trim() ? Number(rawValue) : null
    const periodLabel = period === 'morning' ? 'ช่วงเช้า' : 'ช่วงเย็น'
    if (value === null) { setMessage(`กรอกค่าน้ำตาล${periodLabel}ก่อนบันทึก`); return }
    if (value < 1 || value > 999) { setMessage('กรุณากรอกค่าระหว่าง 1 ถึง 999 mg/dL'); return }
    const existing = readings.find(reading => reading.date === date)
    setSavingPeriod(period)
    try {
      await saveReading({
        date,
        morning: period === 'morning' ? value : existing?.morning ?? null,
        evening: period === 'evening' ? value : existing?.evening ?? null,
        morning_time: period === 'morning' ? morningTime || null : existing?.morning_time || null,
        evening_time: period === 'evening' ? eveningTime || null : existing?.evening_time || null,
        note: note.trim(),
      })
      setReadings(await fetchReadings())
      setMessage(`บันทึก${periodLabel}เรียบร้อยแล้ว`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'บันทึกไม่สำเร็จ')
    } finally {
      setSavingPeriod(null)
    }
  }

  const edit = (reading: Reading) => {
    setDate(reading.date); setMorning(reading.morning?.toString() || ''); setEvening(reading.evening?.toString() || ''); setMorningTime(reading.morning_time || ''); setEveningTime(reading.evening_time || ''); setNote(reading.note); setView('today')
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
    const csv = ['วันที่,เวลาเช้า,ค่าน้ำตาลเช้า (mg/dL),เวลาเย็น,ค่าน้ำตาลเย็น (mg/dL),หมายเหตุ', ...readings.map(r => [r.date, r.morning_time || '', r.morning ?? '', r.evening_time || '', r.evening ?? '', r.note].map(v => `"${String(v).replaceAll('"', '""')}"`).join(','))].join('\n')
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
  const filteredReadings = useMemo(() => readings.filter(reading =>
    (!historyFrom || reading.date >= historyFrom) && (!historyTo || reading.date <= historyTo),
  ), [readings, historyFrom, historyTo])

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
          <div className="form-heading">
            <div><p className="eyebrow">DAILY ENTRY</p><h2>บันทึกประจำวัน</h2></div>
            <label className="date-field">วันที่<input type="date" value={date} max={today()} onChange={e => {
              const nextDate = e.target.value
              const reading = readings.find(item => item.date === nextDate)
              setDate(nextDate)
              setMorning(reading?.morning?.toString() || '')
              setEvening(reading?.evening?.toString() || '')
              setMorningTime(reading?.morning_time || '')
              setEveningTime(reading?.evening_time || '')
              setNote(reading?.note || '')
              setMessage('')
            }} /></label>
          </div>
          <div className="reading-grid">
            <div className="reading-panel morning-panel">
              <div className="reading-panel-heading"><span className="period-mark">AM</span><div><h3>ช่วงเช้า</h3><span>หลังตื่นนอน</span></div></div>
              <label className="time-field">เวลา<input type="time" value={morningTime} onChange={e => setMorningTime(e.target.value)} /></label>
              <label className="value-field">ค่าน้ำตาล<div className="input-wrap"><input inputMode="decimal" type="number" min="1" max="999" placeholder="120" value={morning} onChange={e => setMorning(e.target.value)} /><small>mg/dL</small></div></label>
              <button className="save-period" disabled={savingPeriod !== null} onClick={() => savePeriod('morning')}>{savingPeriod === 'morning' ? 'กำลังบันทึก...' : 'บันทึกช่วงเช้า'}</button>
            </div>
            <div className="reading-panel evening-panel">
              <div className="reading-panel-heading"><span className="period-mark">PM</span><div><h3>ช่วงเย็น</h3><span>ก่อนหรือหลังอาหาร</span></div></div>
              <label className="time-field">เวลา<input type="time" value={eveningTime} onChange={e => setEveningTime(e.target.value)} /></label>
              <label className="value-field">ค่าน้ำตาล<div className="input-wrap"><input inputMode="decimal" type="number" min="1" max="999" placeholder="140" value={evening} onChange={e => setEvening(e.target.value)} /><small>mg/dL</small></div></label>
              <button className="save-period" disabled={savingPeriod !== null} onClick={() => savePeriod('evening')}>{savingPeriod === 'evening' ? 'กำลังบันทึก...' : 'บันทึกช่วงเย็น'}</button>
            </div>
          </div>
          <label className="note-field">หมายเหตุ<textarea rows={2} placeholder="อาหาร ยา หรือกิจกรรมที่เกี่ยวข้อง" value={note} onChange={e => setNote(e.target.value)} /></label>
          {message && <p className="form-message" role="status">{message}</p>}
        </section>

        <section>
          <div className="section-heading"><h2>ล่าสุด</h2><button onClick={() => setView('history')}>ดูทั้งหมด</button></div>
          <div className="record-list">
            {readings.length === 0 ? <div className="empty">ยังไม่มีข้อมูล เริ่มบันทึกได้เลย</div> : readings.slice(0, 4).map(r => (
              <article className="record" key={r.id} onClick={() => edit(r)}>
                <time className="date-badge" dateTime={r.date}><strong>{displayDate(r.date)}</strong></time>
                <ReadingValues reading={r} />
                {r.note && <p className="note">{r.note}</p>}
              </article>
            ))}
          </div>
        </section>
      </>}

      {view === 'history' && <section>
        <div className="section-heading"><h2>ประวัติทั้งหมด</h2><span>{filteredReadings.length}{historyFrom || historyTo ? ` / ${readings.length}` : ''} รายการ</span></div>
        <div className="history-filters">
          <label>ตั้งแต่วันที่<input type="date" value={historyFrom} max={historyTo || today()} onChange={event => setHistoryFrom(event.target.value)} /></label>
          <label>ถึงวันที่<input type="date" value={historyTo} min={historyFrom || undefined} max={today()} onChange={event => setHistoryTo(event.target.value)} /></label>
          {(historyFrom || historyTo) && <button className="clear-filters" onClick={() => { setHistoryFrom(''); setHistoryTo('') }}>ล้างตัวกรอง</button>}
        </div>
        <div className="record-list">
          {filteredReadings.map(r => <article className="record history-record" key={r.id}>
            <button className="record-main" onClick={() => edit(r)}><time className="date-badge" dateTime={r.date}><strong>{displayDate(r.date)}</strong></time><ReadingValues reading={r} /></button>
            <button className="delete" onClick={() => remove(r.date)} aria-label="ลบ">×</button>
            {r.note && <p className="note full-note">{r.note}</p>}
          </article>)}
          {readings.length === 0 && <div className="empty">ไม่มีประวัติข้อมูล</div>}
          {readings.length > 0 && filteredReadings.length === 0 && <div className="empty">ไม่พบรายการในช่วงวันที่เลือก</div>}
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

function ReadingValues({ reading }: { reading: Reading }) {
  return <div className="record-values"><div><span>เช้า</span><strong>{reading.morning ?? '—'}</strong>{reading.morning_time && <small>{reading.morning_time}</small>}</div><div><span>เย็น</span><strong>{reading.evening ?? '—'}</strong>{reading.evening_time && <small>{reading.evening_time}</small>}</div></div>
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
