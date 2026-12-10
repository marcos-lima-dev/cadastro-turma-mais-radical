import { useEffect, useMemo, useRef, useState } from 'react'

const STORAGE_KEY = 'turma-mais-radical-registrations-v1'
const ADMIN_ACCOUNTS_KEY = 'turma-mais-radical-admins-v1'
const ADMIN_SESSION_KEY = 'turma-mais-radical-admin-session-v1'
const ADMIN_SESSION_MS = 12 * 60 * 60 * 1000 // 12 horas
const KINSHIPS = ['Pai', 'Mãe', 'Avó', 'Avô', 'Tia', 'Tio', 'Irmã', 'Irmão', 'Outro']
const MONTHS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
]

// ---------- administradores (login individual) ----------
// ATENÇÃO — limitação desta versão standalone (sem servidor): o bloqueio
// de edição/remoção é feito só no navegador (client-side). A senha fica
// guardada apenas como hash com salt no localStorage DESTE navegador, e
// um usuário com conhecimento técnico poderia contornar a trava no
// navegador. A versão feita no Muse tem a trava também no servidor.
// Nenhuma senha, token ou credencial está (nem pode estar) neste código.
const ADMIN_EMAILS = [
  { email: 'desousalimaoficial@gmail.com', name: 'Marcos' },
  { email: 'lourdesfotocartoriobeta@gmail.com', name: 'Lourdes' },
]
const adminByEmail = (email) =>
  ADMIN_EMAILS.find((a) => a.email === (email || '').trim().toLowerCase())

// SHA-256 via Web Crypto (https/localhost); com fallback para um hash
// simples com salt caso o Web Crypto não esteja disponível.
async function sha256Hex(text) {
  if (window.crypto && window.crypto.subtle) {
    const buf = await window.crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(text),
    )
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
  }
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')
}

function loadAdminAccounts() {
  try {
    const parsed = JSON.parse(localStorage.getItem(ADMIN_ACCOUNTS_KEY) || '{}')
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function saveAdminAccounts(accounts) {
  try {
    localStorage.setItem(ADMIN_ACCOUNTS_KEY, JSON.stringify(accounts))
  } catch {
    // armazenamento indisponível
  }
}

function loadAdminSession() {
  try {
    const session = JSON.parse(localStorage.getItem(ADMIN_SESSION_KEY) || 'null')
    if (!session || !session.email || !session.expiresAt) return null
    if (Date.now() > session.expiresAt) return null
    const admin = adminByEmail(session.email)
    return admin ? { email: admin.email, name: admin.name } : null
  } catch {
    return null
  }
}

// ---------- validação ----------

const stripAccents = (s) =>
  (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

const normalizeName = (s) => (s || '').trim().replace(/\s+/g, ' ')

const NAME_RE = /^[A-Za-zÀ-ÖØ-öø-ÿ'’-]+(?: [A-Za-zÀ-ÖØ-öø-ÿ'’-]+)+$/

function isValidName(value) {
  const name = normalizeName(value)
  return name.length >= 3 && name.length <= 120 && NAME_RE.test(name)
}

function nameError(value, label) {
  const name = normalizeName(value)
  if (!name) return `${label} é obrigatório.`
  if (name.length < 3) return `${label} precisa ter ao menos 3 caracteres.`
  if (name.length > 120) return `${label} precisa ter no máximo 120 caracteres.`
  if (!NAME_RE.test(name)) {
    return `${label} precisa ter nome e sobrenome, só com letras, acentos, espaço, apóstrofo ou hífen.`
  }
  return ''
}

function maskDateInput(value) {
  const digits = (value || '').replace(/\D/g, '').slice(0, 8)
  if (digits.length <= 2) return digits
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`
}

function maskWhatsAppInput(value) {
  const digits = (value || '').replace(/\D/g, '').slice(0, 11)
  if (digits.length <= 2) return digits.length ? `(${digits}` : ''
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`
  if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
}

function whatsappError(value, label) {
  const digits = (value || '').replace(/\D/g, '')
  if (!digits) return `${label} é obrigatório.`
  if (digits.length !== 11) {
    return `${label} precisa ter DDD + 9 dígitos, ex.: (21) 99999-9999.`
  }
  const ddd = Number(digits.slice(0, 2))
  if (ddd < 11 || ddd > 99) return `${label} precisa de um DDD válido (11 a 99).`
  if (digits[2] !== '9') {
    return `${label} precisa ser um celular com 9 na frente, ex.: (21) 99999-9999.`
  }
  return ''
}

function maskCepInput(value) {
  const digits = (value || '').replace(/\D/g, '').slice(0, 8)
  if (digits.length <= 5) return digits
  return `${digits.slice(0, 5)}-${digits.slice(5)}`
}

function cepError(value) {
  const digits = (value || '').replace(/\D/g, '')
  if (!digits) return 'CEP é obrigatório.'
  if (digits.length !== 8) return 'CEP precisa ter 8 dígitos, ex.: 25220-000.'
  if (digits === '00000000') return 'CEP inválido.'
  return ''
}

function requiredTextError(value, label, maxLength = 120) {
  const text = (value || '').trim()
  if (!text) return `${label} é obrigatório.`
  if (text.length > maxLength) return `${label} precisa ter no máximo ${maxLength} caracteres.`
  return ''
}

// Retorna { iso, day, month, year } ou { error }
// Alunos: ano de 1996 em diante (janela de 30 anos). Voluntários são
// adultos: sem a janela de 30 anos, só data real e não futura.
function parseBirthday(display, personType = 'aluno') {
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(display || '')) {
    return { error: 'Use o formato dia/mês/ano, por exemplo 25/12/2015.' }
  }
  const day = Number(display.slice(0, 2))
  const month = Number(display.slice(3, 5))
  const year = Number(display.slice(6, 10))
  if (personType === 'aluno' && year < 1996) {
    return { error: 'O ano precisa ser de 1996 em diante.' }
  }
  if (personType === 'voluntario' && year < 1900) {
    return { error: 'O ano precisa ser de 1900 em diante.' }
  }
  if (month < 1 || month > 12) {
    return { error: 'O mês precisa ser de 01 a 12.' }
  }
  // Checagem de data real: compara os componentes (rejeita 31/02 e 29/02 em ano não bissexto)
  const built = new Date(year, month - 1, day)
  if (
    built.getFullYear() !== year ||
    built.getMonth() !== month - 1 ||
    built.getDate() !== day
  ) {
    return { error: 'Essa data não existe. Confira o dia e o mês.' }
  }
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  if (built > today) {
    return { error: 'A data de aniversário não pode ser no futuro.' }
  }
  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  return { iso, day, month, year }
}

function displayToIso(display, personType) {
  return parseBirthday(display, personType)
}

function isoToDisplay(iso) {
  if (!iso) return ''
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

function nextBirthday(iso) {
  const [, m, d] = iso.split('-').map(Number)
  const birthYear = Number(iso.split('-')[0])
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  let next = new Date(today.getFullYear(), m - 1, d)
  // 29/02 em ano não bissexto: comemora em 28/02
  if (m === 2 && d === 29 && next.getMonth() !== 1) {
    next = new Date(today.getFullYear(), 1, 28)
  }
  if (next < today) {
    next = new Date(today.getFullYear() + 1, m - 1, d)
    if (m === 2 && d === 29 && next.getMonth() !== 1) {
      next = new Date(today.getFullYear() + 1, 1, 28)
    }
  }
  const days = Math.round((next - today) / 86400000)
  return { date: next, days, age: next.getFullYear() - birthYear }
}

// ---------- armazenamento local ----------

function loadRegistrations() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

// Registros antigos (só de alunos) não têm personType: valem como aluno.
const personTypeOf = (r) => (r.personType === 'voluntario' ? 'voluntario' : 'aluno')
const isVolunteer = (r) => personTypeOf(r) === 'voluntario'

const emptyForm = {
  personType: 'aluno',
  studentName: '',
  birthday: '',
  fatherName: '',
  motherName: '',
  guardianName: '',
  kinship: '',
  studentWhatsApp: '',
  guardianWhatsApp: '',
  cep: '',
  street: '',
  number: '',
  neighborhood: '',
  city: '',
}

export default function App() {
  const [registrations, setRegistrations] = useState(loadRegistrations)
  const [form, setForm] = useState(emptyForm)
  const [errors, setErrors] = useState({})
  const [warning, setWarning] = useState('')
  const [success, setSuccess] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [search, setSearch] = useState('')
  const [deleteId, setDeleteId] = useState(null)

  // ---------- admin ----------
  const [admin, setAdmin] = useState(loadAdminSession)
  const [showAdminLogin, setShowAdminLogin] = useState(false)
  const [adminStep, setAdminStep] = useState('email') // email | setup | password
  const [adminEmail, setAdminEmail] = useState('')
  const [adminPassword, setAdminPassword] = useState('')
  const [adminPasswordConfirm, setAdminPasswordConfirm] = useState('')
  const [adminError, setAdminError] = useState('')
  const [adminBusy, setAdminBusy] = useState(false)
  const adminLoginRef = useRef(null)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(registrations))
    } catch {
      // armazenamento indisponível: a lista só vale nesta sessão
    }
  }, [registrations])

  useEffect(() => {
    if (showAdminLogin && !admin && adminLoginRef.current) {
      adminLoginRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
      const emailInput = document.getElementById('admin-email')
      if (emailInput) emailInput.focus()
    }
  }, [showAdminLogin, admin])

  const openAdminLogin = () => {
    setShowAdminLogin(true)
    setAdminStep('email')
    setAdminError('')
    setAdminPassword('')
    setAdminPasswordConfirm('')
  }

  function startAdminSession(adminInfo) {
    setAdmin(adminInfo)
    try {
      localStorage.setItem(
        ADMIN_SESSION_KEY,
        JSON.stringify({ email: adminInfo.email, expiresAt: Date.now() + ADMIN_SESSION_MS }),
      )
    } catch {
      // sem sessão persistida: o login vale só nesta aba
    }
    setShowAdminLogin(false)
    setAdminEmail('')
    setAdminPassword('')
    setAdminPasswordConfirm('')
    setAdminError('')
  }

  function handleAdminEmailSubmit(e) {
    e.preventDefault()
    const found = adminByEmail(adminEmail)
    if (!found) {
      setAdminError('Este e-mail não é de um administrador. Só Marcos e Lourdes podem entrar.')
      return
    }
    const accounts = loadAdminAccounts()
    setAdminStep(accounts[found.email] ? 'password' : 'setup')
    setAdminError('')
    setAdminPassword('')
    setAdminPasswordConfirm('')
  }

  async function handleAdminPasswordSubmit(e) {
    e.preventDefault()
    const found = adminByEmail(adminEmail)
    if (!found) {
      setAdminError('Este e-mail não é de um administrador.')
      return
    }
    setAdminBusy(true)
    setAdminError('')
    try {
      const accounts = loadAdminAccounts()
      if (adminStep === 'setup') {
        if (accounts[found.email]) {
          setAdminError('A senha deste administrador já foi definida. Use o login com senha.')
          setAdminStep('password')
          return
        }
        if (adminPassword.length < 8) {
          setAdminError('A senha precisa ter ao menos 8 caracteres.')
          return
        }
        if (adminPassword !== adminPasswordConfirm) {
          setAdminError('As senhas não conferem. Digite a mesma senha nos dois campos.')
          return
        }
        const salt = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
        const hash = await sha256Hex(`${salt}:${adminPassword}`)
        accounts[found.email] = { salt, hash }
        saveAdminAccounts(accounts)
        startAdminSession(found)
        setSuccess(`Bem-vindo(a), ${found.name}! Você entrou como administrador.`)
      } else {
        const account = accounts[found.email]
        if (!account) {
          setAdminError('A senha deste administrador ainda não foi definida. Volte e crie sua senha.')
          setAdminStep('setup')
          return
        }
        const hash = await sha256Hex(`${account.salt}:${adminPassword}`)
        if (hash !== account.hash) {
          setAdminError('Senha incorreta. Tente de novo.')
          return
        }
        startAdminSession(found)
        setSuccess(`Bem-vindo(a), ${found.name}! Você entrou como administrador.`)
      }
    } finally {
      setAdminBusy(false)
    }
  }

  function handleAdminLogout() {
    setAdmin(null)
    setEditingId(null)
    setForm(emptyForm)
    setDeleteId(null)
    try {
      localStorage.removeItem(ADMIN_SESSION_KEY)
    } catch {
      // sem sessão para remover
    }
    setSuccess('Você saiu da área do administrador.')
  }

  const setField = (key, value) => {
    let masked = value
    if (key === 'birthday') masked = maskDateInput(value)
    if (key === 'studentWhatsApp' || key === 'guardianWhatsApp') masked = maskWhatsAppInput(value)
    if (key === 'cep') masked = maskCepInput(value)
    setForm((f) => ({ ...f, [key]: masked }))
    setErrors((e) => ({ ...e, [key]: '' }))
    setSuccess('')
  }

  const setPersonType = (personType) => {
    setForm((f) => ({ ...f, personType }))
    // Limpa erros dos campos que somem / aparecem na troca de tipo.
    setErrors((e) => ({
      ...e,
      fatherName: '',
      motherName: '',
      guardianName: '',
      kinship: '',
      guardianWhatsApp: '',
    }))
    setWarning('')
    setSuccess('')
  }

  function validate() {
    const nextErrors = {}
    const isVol = form.personType === 'voluntario'
    const nameLabel = isVol ? 'Nome completo' : 'Nome completo do aluno'
    const studentErr = nameError(form.studentName, nameLabel)
    if (studentErr) nextErrors.studentName = studentErr

    const parsed = displayToIso(form.birthday, form.personType)
    if (parsed.error) nextErrors.birthday = parsed.error

    // WhatsApp: do aluno (ou do próprio voluntário) e do responsável (só aluno)
    const studentWaErr = whatsappError(
      form.studentWhatsApp,
      isVol ? 'WhatsApp' : 'WhatsApp do aluno',
    )
    if (studentWaErr) nextErrors.studentWhatsApp = studentWaErr

    if (!isVol) {
      const guardianWaErr = whatsappError(form.guardianWhatsApp, 'WhatsApp do responsável')
      if (guardianWaErr) nextErrors.guardianWhatsApp = guardianWaErr
    }

    // CEP e endereço: obrigatórios para os dois tipos
    const cepErr = cepError(form.cep)
    if (cepErr) nextErrors.cep = cepErr
    const streetErr = requiredTextError(form.street, 'Rua / avenida')
    if (streetErr) nextErrors.street = streetErr
    const numberErr = requiredTextError(form.number, 'Número', 20)
    if (numberErr) nextErrors.number = numberErr
    const neighborhoodErr = requiredTextError(form.neighborhood, 'Bairro')
    if (neighborhoodErr) nextErrors.neighborhood = neighborhoodErr
    const cityErr = requiredTextError(form.city, 'Cidade')
    if (cityErr) nextErrors.city = cityErr

    if (!isVol) {
      if (form.fatherName.trim()) {
        const err = nameError(form.fatherName, 'Nome completo do pai')
        if (err) nextErrors.fatherName = err
      }
      if (form.motherName.trim()) {
        const err = nameError(form.motherName, 'Nome completo da mãe')
        if (err) nextErrors.motherName = err
      }

      const guardianErr = nameError(form.guardianName, 'Nome completo do responsável principal')
      if (guardianErr) nextErrors.guardianName = guardianErr

      if (!form.kinship) nextErrors.kinship = 'Escolha o parentesco do responsável.'
    }

    // Duplicata: mesma pessoa (sem acento/maiúscula) + mesma data — exceto o registro em edição
    if (!nextErrors.studentName && !nextErrors.birthday && parsed.iso) {
      const key = `${stripAccents(form.studentName)}|${parsed.iso}`
      const dup = registrations.some(
        (r) => r.id !== editingId && `${stripAccents(r.studentName)}|${r.birthday}` === key,
      )
      if (dup) {
        nextErrors.duplicate =
          'Essa pessoa já está cadastrada com essa data de aniversário. Confira a lista abaixo ou edite o cadastro existente.'
      }
    }

    setErrors(nextErrors)

    // Aviso de incoerência (não bloqueia, só para alunos): parentesco Pai/Mãe
    // e nome do responsável diferente do nome do pai/mãe informado.
    let warn = ''
    if (!isVol) {
      const guardianKey = stripAccents(form.guardianName)
      if (form.kinship === 'Pai' && form.fatherName.trim() && guardianKey !== stripAccents(form.fatherName)) {
        warn = 'Atenção: o parentesco é Pai, mas o nome do responsável é diferente do nome do pai informado. Confira antes de salvar.'
      }
      if (form.kinship === 'Mãe' && form.motherName.trim() && guardianKey !== stripAccents(form.motherName)) {
        warn = 'Atenção: o parentesco é Mãe, mas o nome do responsável é diferente do nome da mãe informada. Confira antes de salvar.'
      }
    }
    setWarning(warn)

    return { ok: Object.keys(nextErrors).length === 0, parsed }
  }

  function handleSubmit(e) {
    e.preventDefault()
    // Edição só para administrador logado.
    if (editingId && !admin) {
      setErrors({ duplicate: 'Somente um administrador logado pode editar cadastros.' })
      return
    }
    const { ok, parsed } = validate()
    if (!ok || !parsed.iso) return

    const isVol = form.personType === 'voluntario'
    const record = {
      id: editingId || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      personType: form.personType,
      studentName: normalizeName(form.studentName),
      birthday: parsed.iso,
      fatherName: isVol ? '' : normalizeName(form.fatherName),
      motherName: isVol ? '' : normalizeName(form.motherName),
      guardianName: isVol ? '' : normalizeName(form.guardianName),
      kinship: isVol ? '' : form.kinship,
      studentWhatsApp: form.studentWhatsApp,
      guardianWhatsApp: isVol ? '' : form.guardianWhatsApp,
      cep: form.cep,
      street: form.street.trim(),
      number: form.number.trim(),
      neighborhood: form.neighborhood.trim(),
      city: form.city.trim(),
    }

    if (editingId) {
      setRegistrations((list) => list.map((r) => (r.id === editingId ? record : r)))
      setSuccess(`Cadastro de ${record.studentName} atualizado!`)
    } else {
      setRegistrations((list) => [...list, record])
      setSuccess(`Cadastro de ${record.studentName} salvo!`)
    }
    setForm(emptyForm)
    setEditingId(null)
    setErrors({})
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function startEdit(reg) {
    if (!admin) return
    setForm({
      personType: personTypeOf(reg),
      studentName: reg.studentName,
      birthday: isoToDisplay(reg.birthday),
      fatherName: reg.fatherName || '',
      motherName: reg.motherName || '',
      guardianName: reg.guardianName || '',
      kinship: reg.kinship || '',
      studentWhatsApp: reg.studentWhatsApp || '',
      guardianWhatsApp: reg.guardianWhatsApp || '',
      cep: reg.cep || '',
      street: reg.street || '',
      number: reg.number || '',
      neighborhood: reg.neighborhood || '',
      city: reg.city || '',
    })
    setEditingId(reg.id)
    setErrors({})
    setWarning('')
    setSuccess('')
    setDeleteId(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function cancelEdit() {
    setForm(emptyForm)
    setEditingId(null)
    setErrors({})
    setWarning('')
  }

  function confirmDelete(id) {
    if (!admin) return
    setRegistrations((list) => list.filter((r) => r.id !== id))
    setDeleteId(null)
    setSuccess('Cadastro removido.')
  }

  const filtered = useMemo(() => {
    const q = stripAccents(search)
    const list = q
      ? registrations.filter((r) => stripAccents(r.studentName).includes(q))
      : registrations
    return [...list].sort((a, b) => {
      const ma = Number(a.birthday.split('-')[1])
      const mb = Number(b.birthday.split('-')[1])
      if (ma !== mb) return ma - mb
      const da = Number(a.birthday.split('-')[2])
      const db = Number(b.birthday.split('-')[2])
      return da - db || a.studentName.localeCompare(b.studentName, 'pt-BR')
    })
  }, [registrations, search])

  const upcoming = useMemo(
    () =>
      registrations
        .map((r) => ({ ...r, next: nextBirthday(r.birthday) }))
        .sort((a, b) => a.next.days - b.next.days)
        .slice(0, 5),
    [registrations],
  )

  const byMonth = useMemo(() => {
    const groups = {}
    filtered.forEach((r) => {
      const month = Number(r.birthday.split('-')[1])
      if (!groups[month]) groups[month] = []
      groups[month].push(r)
    })
    return Object.keys(groups)
      .map(Number)
      .sort((a, b) => a - b)
      .map((month) => ({ month, items: groups[month] }))
  }, [filtered])

  const isVol = form.personType === 'voluntario'

  return (
    <div className="page">
      <div className="confetti" aria-hidden="true">
        <span>🎈</span><span>🎉</span><span>🎈</span><span>🎊</span><span>🎈</span><span>🎉</span>
      </div>

      <header className="hero">
        <img
          className="hero-image"
          src="/header-turma-mais-radical-1600.webp"
          alt="Ilustração de jovens sorrindo da Turma Mais Radical, com estrelas coloridas"
          width="1600"
          height="511"
        />
        <p className="hero-eyebrow">Turma Mais Radical</p>
        <h1>Cadastro de Pais e Responsáveis</h1>
        <p className="hero-sub">
          Preencha os dados do aluno e do responsável — ou cadastre-se como
          voluntário/professor — para montar a lista de aniversariantes da
          turma. É rapidinho!
        </p>
      </header>

      {admin && (
        <p className="alert alert-success admin-banner" role="status">
          Você entrou como administrador: {admin.name} ({admin.email})
          {' '}
          <button type="button" className="btn-ghost" onClick={handleAdminLogout}>
            Sair
          </button>
        </p>
      )}

      {showAdminLogin && !admin && (
        <section className="card admin-login" id="admin-login" ref={adminLoginRef}>
          <h2>Área do administrador</h2>
          <p className="hint">
            Só Marcos e Lourdes entram aqui. Cada um define a própria senha na
            primeira entrada (mínimo 8 caracteres).
          </p>
          {adminError && <p className="alert alert-error" role="alert">{adminError}</p>}
          {adminStep === 'email' && (
            <form onSubmit={handleAdminEmailSubmit} noValidate>
              <label>
                E-mail do administrador*
                <input
                  id="admin-email"
                  type="email"
                  value={adminEmail}
                  placeholder="Seu e-mail de administrador"
                  onChange={(e) => setAdminEmail(e.target.value)}
                />
              </label>
              <div className="actions">
                <button type="submit" className="btn-primary">Continuar</button>
                <button type="button" className="btn-ghost" onClick={() => setShowAdminLogin(false)}>
                  Voltar
                </button>
              </div>
            </form>
          )}
          {adminStep !== 'email' && (
            <form onSubmit={handleAdminPasswordSubmit} noValidate>
              <p className="hint">
                {adminStep === 'setup'
                  ? `Primeira entrada de ${adminEmail}: crie sua senha.`
                  : `Entrando como ${adminEmail}.`}
              </p>
              <label>
                {adminStep === 'setup' ? 'Crie sua senha*' : 'Senha*'}
                <input
                  type="password"
                  value={adminPassword}
                  autoComplete={adminStep === 'setup' ? 'new-password' : 'current-password'}
                  placeholder="Mínimo 8 caracteres"
                  onChange={(e) => setAdminPassword(e.target.value)}
                />
              </label>
              {adminStep === 'setup' && (
                <label>
                  Repita a senha*
                  <input
                    type="password"
                    value={adminPasswordConfirm}
                    autoComplete="new-password"
                    placeholder="Digite a mesma senha"
                    onChange={(e) => setAdminPasswordConfirm(e.target.value)}
                  />
                </label>
              )}
              <div className="actions">
                <button type="submit" className="btn-primary" disabled={adminBusy}>
                  {adminBusy
                    ? 'Aguarde…'
                    : adminStep === 'setup'
                      ? 'Criar senha e entrar'
                      : 'Entrar'}
                </button>
                <button type="button" className="btn-ghost" onClick={() => setAdminStep('email')}>
                  Trocar e-mail
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      <main>
        <section className="card form-card">
          <h2>{editingId ? 'Editar cadastro' : 'Novo cadastro'}</h2>
          <p className="hint">Os campos com * são obrigatórios.</p>

          {success && <p className="alert alert-success" role="status">{success}</p>}
          {errors.duplicate && <p className="alert alert-error" role="alert">{errors.duplicate}</p>}
          {warning && <p className="alert alert-warning" role="alert">{warning}</p>}

          <form onSubmit={handleSubmit} noValidate>
            <fieldset className="type-choice">
              <legend>Quem está se cadastrando?*</legend>
              <label className={`type-option ${form.personType === 'aluno' ? 'selected' : ''}`}>
                <input
                  type="radio"
                  name="personType"
                  value="aluno"
                  checked={form.personType === 'aluno'}
                  onChange={() => setPersonType('aluno')}
                />
                <span>
                  <strong>Aluno</strong>
                  <small>Cadastro feito pelos pais ou responsáveis</small>
                </span>
              </label>
              <label className={`type-option ${form.personType === 'voluntario' ? 'selected' : ''}`}>
                <input
                  type="radio"
                  name="personType"
                  value="voluntario"
                  checked={form.personType === 'voluntario'}
                  onChange={() => setPersonType('voluntario')}
                />
                <span>
                  <strong>Voluntário / Professor</strong>
                  <small>Cadastro feito por ele mesmo</small>
                </span>
              </label>
            </fieldset>

            {isVol && (
              <p className="hint">Cadastro do voluntário ou professor, feito por ele mesmo.</p>
            )}

            <label>
              {isVol ? 'Nome completo*' : 'Nome completo do aluno*'}
              <input
                type="text"
                value={form.studentName}
                maxLength={120}
                placeholder={isVol ? 'Ex.: Carlos Eduardo Lima' : 'Ex.: Ana Souza Lima'}
                onChange={(e) => setField('studentName', e.target.value)}
              />
              {errors.studentName && <span className="field-error">{errors.studentName}</span>}
            </label>

            <label>
              {isVol ? 'Data de aniversário*' : 'Data de aniversário do aluno*'}
              <input
                type="text"
                inputMode="numeric"
                value={form.birthday}
                maxLength={10}
                placeholder={isVol ? 'dd/mm/aaaa — ex.: 12/03/1985' : 'dd/mm/aaaa — ex.: 25/12/2015'}
                onChange={(e) => setField('birthday', e.target.value)}
              />
              {errors.birthday && <span className="field-error">{errors.birthday}</span>}
            </label>

            <label>
              {isVol ? 'WhatsApp*' : 'WhatsApp do aluno*'}
              <input
                type="tel"
                inputMode="numeric"
                value={form.studentWhatsApp}
                maxLength={15}
                placeholder="(21) 99999-9999"
                onChange={(e) => setField('studentWhatsApp', e.target.value)}
              />
              {errors.studentWhatsApp && <span className="field-error">{errors.studentWhatsApp}</span>}
            </label>

            {!isVol && (
              <>
                <label>
                  WhatsApp do responsável principal*
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={form.guardianWhatsApp}
                    maxLength={15}
                    placeholder="(21) 99999-9999"
                    onChange={(e) => setField('guardianWhatsApp', e.target.value)}
                  />
                  {errors.guardianWhatsApp && <span className="field-error">{errors.guardianWhatsApp}</span>}
                </label>

                <div className="row">
                  <label>
                    Nome completo do pai
                    <input
                      type="text"
                      value={form.fatherName}
                      maxLength={120}
                      placeholder="Opcional"
                      onChange={(e) => setField('fatherName', e.target.value)}
                    />
                    {errors.fatherName && <span className="field-error">{errors.fatherName}</span>}
                  </label>

                  <label>
                    Nome completo da mãe
                    <input
                      type="text"
                      value={form.motherName}
                      maxLength={120}
                      placeholder="Opcional"
                      onChange={(e) => setField('motherName', e.target.value)}
                    />
                    {errors.motherName && <span className="field-error">{errors.motherName}</span>}
                  </label>
                </div>

                <label>
                  Nome completo do responsável principal*
                  <input
                    type="text"
                    value={form.guardianName}
                    maxLength={120}
                    placeholder="Quem é o responsável pelo aluno"
                    onChange={(e) => setField('guardianName', e.target.value)}
                  />
                  {errors.guardianName && <span className="field-error">{errors.guardianName}</span>}
                </label>

                <label>
                  Parentesco do responsável*
                  <select value={form.kinship} onChange={(e) => setField('kinship', e.target.value)}>
                    <option value="" disabled>Selecione…</option>
                    {KINSHIPS.map((k) => (
                      <option key={k} value={k}>{k}</option>
                    ))}
                  </select>
                  {errors.kinship && <span className="field-error">{errors.kinship}</span>}
                </label>
              </>
            )}

            <fieldset className="address-group">
              <legend>Endereço*</legend>
              <div className="row">
                <label>
                  CEP*
                  <input
                    type="text"
                    inputMode="numeric"
                    value={form.cep}
                    maxLength={9}
                    placeholder="25220-000"
                    onChange={(e) => setField('cep', e.target.value)}
                  />
                  {errors.cep && <span className="field-error">{errors.cep}</span>}
                </label>
                <label>
                  Cidade*
                  <input
                    type="text"
                    value={form.city}
                    maxLength={120}
                    placeholder="Ex.: Duque de Caxias"
                    onChange={(e) => setField('city', e.target.value)}
                  />
                  {errors.city && <span className="field-error">{errors.city}</span>}
                </label>
              </div>
              <div className="row">
                <label>
                  Rua / avenida*
                  <input
                    type="text"
                    value={form.street}
                    maxLength={120}
                    placeholder="Ex.: Rua das Flores"
                    onChange={(e) => setField('street', e.target.value)}
                  />
                  {errors.street && <span className="field-error">{errors.street}</span>}
                </label>
                <label>
                  Número*
                  <input
                    type="text"
                    value={form.number}
                    maxLength={20}
                    placeholder="Ex.: 100"
                    onChange={(e) => setField('number', e.target.value)}
                  />
                  {errors.number && <span className="field-error">{errors.number}</span>}
                </label>
              </div>
              <label>
                Bairro*
                <input
                  type="text"
                  value={form.neighborhood}
                  maxLength={120}
                  placeholder="Ex.: Centro"
                  onChange={(e) => setField('neighborhood', e.target.value)}
                />
                {errors.neighborhood && <span className="field-error">{errors.neighborhood}</span>}
              </label>
            </fieldset>

            <div className="actions">
              <button type="submit" className="btn-primary">
                {editingId ? 'Salvar alterações' : 'Cadastrar aniversariante'}
              </button>
              {editingId && (
                <button type="button" className="btn-ghost" onClick={cancelEdit}>
                  Cancelar
                </button>
              )}
            </div>
          </form>
        </section>

        {upcoming.length > 0 && (
          <section className="card upcoming">
            <h2>Próximos aniversários</h2>
            <div className="upcoming-list">
              {upcoming.map((r) => (
                <div key={r.id} className="upcoming-item">
                  <strong>{r.studentName}</strong>
                  {isVolunteer(r) && (
                    <span className="badge-volunteer">Voluntário / Professor</span>
                  )}
                  <span>
                    {r.next.days === 0
                      ? 'é hoje!'
                      : r.next.days === 1
                        ? 'em 1 dia'
                        : `em ${r.next.days} dias`}
                    {!isVolunteer(r) && <> · faz {r.next.age} anos</>}
                  </span>
                  <span className="upcoming-date">
                    {String(r.next.date.getDate()).padStart(2, '0')}/
                    {String(r.next.date.getMonth() + 1).padStart(2, '0')}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="card list-card">
          <h2>Lista de aniversariantes</h2>
          <p className="hint">
            {registrations.length === 0
              ? 'A lista começa vazia — cadastre o primeiro aniversariante acima.'
              : `${registrations.length} ${registrations.length === 1 ? 'cadastro' : 'cadastros'} · organizados por mês.`}
          </p>

          <input
            type="search"
            className="search"
            value={search}
            placeholder="Buscar pelo nome…"
            onChange={(e) => setSearch(e.target.value)}
          />

          {filtered.length === 0 && registrations.length > 0 && (
            <p className="empty">Nenhuma pessoa encontrada com essa busca.</p>
          )}

          {byMonth.map(({ month, items }) => (
            <div key={month} className="month-group">
              <h3>{MONTHS[month - 1]}</h3>
              {items.map((r) => {
                const [y, m, d] = r.birthday.split('-')
                const next = nextBirthday(r.birthday)
                const vol = isVolunteer(r)
                return (
                  <article key={r.id} className="reg">
                    <div className="reg-main">
                      <strong>{r.studentName}</strong>
                      {vol && (
                        <span className="badge-volunteer">Voluntário / Professor</span>
                      )}
                      <span className="reg-date">
                        {d}/{m}{!vol && <> · faz {next.age} anos</>}
                      </span>
                      {!vol && (
                        <span className="reg-meta">
                          Responsável: {r.guardianName} ({r.kinship})
                          {r.fatherName ? ` · Pai: ${r.fatherName}` : ''}
                          {r.motherName ? ` · Mãe: ${r.motherName}` : ''}
                        </span>
                      )}
                      {admin && (
                        <span className="reg-meta">
                          WhatsApp: {r.studentWhatsApp}
                          {!vol && r.guardianWhatsApp ? ` · WhatsApp do responsável: ${r.guardianWhatsApp}` : ''}
                          {r.cep ? ` · CEP ${r.cep}` : ''}
                          {r.street ? ` · ${r.street}, ${r.number} - ${r.neighborhood} - ${r.city}` : ''}
                        </span>
                      )}
                    </div>
                    {admin && (
                      <div className="reg-actions">
                        <button type="button" onClick={() => startEdit(r)}>Editar</button>
                        {deleteId === r.id ? (
                          <>
                            <button type="button" className="danger" onClick={() => confirmDelete(r.id)}>
                              Confirmar remoção
                            </button>
                            <button type="button" onClick={() => setDeleteId(null)}>Cancelar</button>
                          </>
                        ) : (
                          <button type="button" className="danger" onClick={() => setDeleteId(r.id)}>
                            Remover
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          ))}
        </section>
      </main>

      <footer>
        <p>
          Turma Mais Radical · Os cadastros ficam salvos neste navegador
          (localStorage). Para compartilhar a lista entre aparelhos, conecte um
          backend no futuro — veja o README.
        </p>
        <p>
          <button type="button" className="footer-admin-link" onClick={openAdminLogin}>
            Área do administrador
          </button>
        </p>
      </footer>
    </div>
  )
}
