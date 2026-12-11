import { useEffect, useMemo, useRef, useState } from 'react'

const ADMIN_SESSION_KEY = 'turma-mais-radical-admin-token-v1'
const KINSHIPS = ['Pai', 'Mãe', 'Avó', 'Avô', 'Tia', 'Tio', 'Irmã', 'Irmão', 'Outro']
const MONTHS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
]
const MONTHS_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
const PAGE_SIZE = 10

// ---------- backend (Vercel Functions + planilha do Google) ----------
// Os cadastros ficam na planilha "Aniversariantes - Turma Mais Radical"
// e passam pelo servidor (/api/*). Nada de localStorage: o que é salvo
// aqui aparece em qualquer aparelho. Nenhuma senha, token ou credencial
// está (nem pode estar) neste código — os segredos vivem nas variáveis
// de ambiente da Vercel (ver README).
const ADMIN_EMAILS = [
  { email: 'desousalimaoficial@gmail.com', name: 'Marcos' },
  { email: 'lourdesfotocartoriobeta@gmail.com', name: 'Lourdes' },
]
const adminByEmail = (email) =>
  ADMIN_EMAILS.find((a) => a.email === (email || '').trim().toLowerCase())

async function api(path, { method = 'GET', body, token } = {}) {
  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`
  let res
  try {
    res = await fetch(path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new Error('Não foi possível falar com o servidor. Confira a conexão e tente de novo.')
  }
  let data = {}
  try {
    data = await res.json()
  } catch {
    data = {}
  }
  if (!res.ok) {
    const err = new Error(data.error || 'Erro do servidor. Tente de novo.')
    err.status = res.status
    err.code = data.code || ''
    err.fieldErrors = data.fieldErrors || null
    throw err
  }
  return data
}

// Sessão do admin: só o token assinado pelo servidor, guardado na aba.
// O token expira em 12h (validado no servidor); o nome/e-mail vêm do
// próprio token, sem confiar em nada guardado no navegador.
function loadAdminSession() {
  try {
    const token = sessionStorage.getItem(ADMIN_SESSION_KEY)
    if (!token) return null
    const payload = JSON.parse(atob(token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/')))
    if (!payload.exp || Date.now() > payload.exp) return null
    const admin = adminByEmail(payload.email)
    return admin ? { email: admin.email, name: admin.name, token } : null
  } catch {
    return null
  }
}

function saveAdminToken(token) {
  try {
    sessionStorage.setItem(ADMIN_SESSION_KEY, token)
  } catch {
    // sem sessão persistida: o login vale só nesta aba
  }
}

function clearAdminToken() {
  try {
    sessionStorage.removeItem(ADMIN_SESSION_KEY)
  } catch {
    // nada para remover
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
  const [registrations, setRegistrations] = useState([])
  const [listLoading, setListLoading] = useState(true)
  const [backendError, setBackendError] = useState('')
  const [form, setForm] = useState(emptyForm)
  const [errors, setErrors] = useState({})
  const [warning, setWarning] = useState('')
  const [success, setSuccess] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [search, setSearch] = useState('')
  const [monthFilter, setMonthFilter] = useState(0) // 0 = Todos, 1..12 = mês
  const [listPage, setListPage] = useState(1)
  const [showFullAgenda, setShowFullAgenda] = useState(false)
  const [deleteId, setDeleteId] = useState(null)

  // ---------- admin ----------
  const [admin, setAdmin] = useState(loadAdminSession)
  const [showAdminLogin, setShowAdminLogin] = useState(false)
  const [adminStep, setAdminStep] = useState('email') // email | password
  const [adminEmail, setAdminEmail] = useState('')
  const [adminPassword, setAdminPassword] = useState('')
  const [adminError, setAdminError] = useState('')
  const [adminBusy, setAdminBusy] = useState(false)
  const adminLoginRef = useRef(null)

  // ---------- carregar a lista do servidor ----------
  // A lista pública traz só nome, data e tipo. Quando um admin entra,
  // a lista completa (com WhatsApp/CEP/endereço) é carregada de novo.
  const loadPublicList = async () => {
    setListLoading(true)
    setBackendError('')
    try {
      const data = await api('/api/registrations')
      setRegistrations(Array.isArray(data.registrations) ? data.registrations : [])
    } catch (err) {
      setRegistrations([])
      setBackendError(
        err.code === 'BACKEND_NOT_CONFIGURED'
          ? 'O backend ainda não foi configurado (falta a conta de serviço do Google nas variáveis de ambiente da Vercel). Nenhum cadastro foi perdido: assim que configurar, a lista volta. Veja o README.'
          : err.message || 'Não foi possível carregar a lista. Tente recarregar a página.',
      )
    } finally {
      setListLoading(false)
    }
  }

  const loadAdminList = async (token) => {
    try {
      const data = await api('/api/admin/registrations', { token })
      setRegistrations(Array.isArray(data.registrations) ? data.registrations : [])
      setBackendError('')
    } catch (err) {
      // Se a lista de admin falhar (ex.: sessão expirada), volta a pública.
      setAdmin(null)
      clearAdminToken()
      loadPublicList()
      setBackendError(err.message || 'A sessão de administrador expirou. Entre de novo.')
    }
  }

  useEffect(() => {
    if (admin?.token) loadAdminList(admin.token)
    else loadPublicList()
    // só na montagem
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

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
  }

  function startAdminSession(adminInfo, token) {
    const session = { ...adminInfo, token }
    setAdmin(session)
    saveAdminToken(token)
    setShowAdminLogin(false)
    setAdminEmail('')
    setAdminPassword('')
    setAdminError('')
    loadAdminList(token)
  }

  function handleAdminEmailSubmit(e) {
    e.preventDefault()
    const found = adminByEmail(adminEmail)
    if (!found) {
      setAdminError('Este e-mail não é de um administrador. Só Marcos e Lourdes podem entrar.')
      return
    }
    setAdminStep('password')
    setAdminError('')
    setAdminPassword('')
  }

  async function handleAdminPasswordSubmit(e) {
    e.preventDefault()
    const found = adminByEmail(adminEmail)
    if (!found) {
      setAdminError('Este e-mail não é de um administrador.')
      return
    }
    if (adminPassword.length < 8) {
      setAdminError('A senha precisa ter ao menos 8 caracteres.')
      return
    }
    setAdminBusy(true)
    setAdminError('')
    try {
      const data = await api('/api/admin/login', {
        method: 'POST',
        body: { email: found.email, password: adminPassword },
      })
      startAdminSession(data.admin, data.token)
      setSuccess(`Bem-vindo(a), ${found.name}! Você entrou como administrador.`)
    } catch (err) {
      if (err.code === 'ADMIN_PASSWORD_NOT_CONFIGURED') {
        setAdminError(
          'A senha deste administrador ainda não foi configurada no servidor. ' +
            'Gere o hash da senha (scripts/generate-admin-hash.js) e coloque-o na variável de ambiente da Vercel, depois faça redeploy.',
        )
      } else {
        setAdminError(err.message || 'Não foi possível entrar. Tente de novo.')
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
    clearAdminToken()
    setSuccess('Você saiu da área do administrador.')
    loadPublicList()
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

  async function handleSubmit(e) {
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

    try {
      if (editingId) {
        await api(`/api/registrations/${editingId}`, {
          method: 'PUT',
          body: record,
          token: admin.token,
        })
        setSuccess('Cadastro realizado com sucesso! 🎉🎉🎉')
      } else {
        await api('/api/registrations', { method: 'POST', body: record })
        setSuccess('Cadastro realizado com sucesso! 🎉🎉🎉')
      }
      setForm(emptyForm)
      setEditingId(null)
      setErrors({})
      if (admin?.token) await loadAdminList(admin.token)
      else await loadPublicList()
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err) {
      // O cadastro NÃO foi salvo: mostra o erro e não diz que salvou.
      if (err.fieldErrors) {
        const next = { ...err.fieldErrors }
        if (err.code === 'DUPLICATE') next.duplicate = err.message
        setErrors(next)
      } else if (err.code === 'DUPLICATE') {
        setErrors({ duplicate: err.message })
      } else {
        setErrors({ duplicate: err.message || 'Não foi possível salvar. Tente de novo.' })
      }
    }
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

  async function confirmDelete(id) {
    if (!admin) return
    try {
      await api(`/api/registrations/${id}`, { method: 'DELETE', token: admin.token })
      setDeleteId(null)
      setSuccess('Cadastro removido.')
      await loadAdminList(admin.token)
    } catch (err) {
      setDeleteId(null)
      setErrors({ duplicate: err.message || 'Não foi possível remover. Tente de novo.' })
    }
  }

  const filtered = useMemo(() => {
    const q = stripAccents(search)
    let list = registrations
    if (monthFilter > 0) {
      list = list.filter((r) => Number(r.birthday.split('-')[1]) === monthFilter)
    }
    if (q) {
      list = list.filter((r) => stripAccents(r.studentName).includes(q))
    }
    return [...list].sort((a, b) => {
      const ma = Number(a.birthday.split('-')[1])
      const mb = Number(b.birthday.split('-')[1])
      if (ma !== mb) return ma - mb
      const da = Number(a.birthday.split('-')[2])
      const db = Number(b.birthday.split('-')[2])
      return da - db || a.studentName.localeCompare(b.studentName, 'pt-BR')
    })
  }, [registrations, search, monthFilter])

  // Volta para a página 1 sempre que a busca ou o filtro de mês mudar.
  useEffect(() => {
    setListPage(1)
  }, [search, monthFilter])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(listPage, totalPages)
  const paginated = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  // Páginas numeradas: mostra todas quando são poucas; com muitas,
  // mostra a primeira, a última e uma janela ao redor da atual.
  const pageNumbers = useMemo(() => {
    if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1)
    const pages = new Set([1, totalPages, safePage - 1, safePage, safePage + 1])
    return [...pages].filter((p) => p >= 1 && p <= totalPages).sort((a, b) => a - b)
  }, [totalPages, safePage])

  const allUpcoming = useMemo(
    () =>
      registrations
        .map((r) => ({ ...r, next: nextBirthday(r.birthday) }))
        .sort((a, b) => a.next.days - b.next.days),
    [registrations],
  )

  const upcoming = useMemo(() => allUpcoming.slice(0, 5), [allUpcoming])

  // Indicadores com os dados reais: só alunos contam como "Alunos
  // cadastrados"; voluntários/professores não entram nesse total.
  const totalStudents = useMemo(
    () => registrations.filter((r) => !isVolunteer(r)).length,
    [registrations],
  )
  const birthdaysThisMonth = useMemo(() => {
    const currentMonth = new Date().getMonth() + 1
    return registrations.filter((r) => Number(r.birthday.split('-')[1]) === currentMonth).length
  }, [registrations])

  const byMonth = useMemo(() => {
    const groups = {}
    paginated.forEach((r) => {
      const month = Number(r.birthday.split('-')[1])
      if (!groups[month]) groups[month] = []
      groups[month].push(r)
    })
    return Object.keys(groups)
      .map(Number)
      .sort((a, b) => a - b)
      .map((month) => ({ month, items: groups[month] }))
  }, [paginated])

  const isVol = form.personType === 'voluntario'

  return (
    <div className="page">
      <div className="confetti" aria-hidden="true">
        <span>🎈</span><span>🎉</span><span>🎈</span><span>🎊</span><span>🎈</span><span>🎉</span>
      </div>

      <header className="hero">
        <img
          className="hero-image"
          src="/header-turma-mais-radical-amizade-1600.webp"
          alt="Ilustração Amizade Radical em Cores: jovens sorrindo da Turma Mais Radical"
          width="1600"
          height="533"
        />
        <p className="hero-eyebrow">Turma Mais Radical</p>
        <h1>Cadastro de Alunos</h1>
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
            Só Marcos e Lourdes entram aqui. A senha é verificada no servidor
            (ela é a senha que cada um configurou nas variáveis de ambiente da
            Vercel — veja o README). Se a senha ainda não foi configurada, o
            login avisa.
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
                {`Entrando como ${adminEmail}.`}
              </p>
              <label>
                {'Senha*'}
                <input
                  type="password"
                  value={adminPassword}
                  autoComplete="current-password"
                  placeholder="Mínimo 8 caracteres"
                  onChange={(e) => setAdminPassword(e.target.value)}
                />
              </label>
              <div className="actions">
                <button type="submit" className="btn-primary" disabled={adminBusy}>
                  {adminBusy ? 'Aguarde…' : 'Entrar'}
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
              <legend>Quem está sendo cadastrado?*</legend>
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

        <section className="indicators" aria-label="Indicadores da turma">
          <div className="indicator">
            <span className="indicator-icon" aria-hidden="true">👥</span>
            <span className="indicator-number">{totalStudents}</span>
            <span className="indicator-label">Alunos cadastrados</span>
          </div>
          <div className="indicator">
            <span className="indicator-icon" aria-hidden="true">📅</span>
            <span className="indicator-number">{birthdaysThisMonth}</span>
            <span className="indicator-label">Aniversariantes este mês</span>
          </div>
        </section>

        <div className="birthday-panels">
        <section className="card upcoming">
          <h2>Próximos aniversários</h2>
          <p className="hint">Os 5 mais próximos.</p>
          {upcoming.length === 0 ? (
            <p className="empty">Nenhum aniversário cadastrado ainda.</p>
          ) : (
            <div className="upcoming-list">
              {upcoming.map((r) => (
                <div key={r.id} className="upcoming-item">
                  <span className="upcoming-date-badge">
                    <strong>{String(r.next.date.getDate()).padStart(2, '0')}</strong>
                    <span>{MONTHS_SHORT[r.next.date.getMonth()]}</span>
                  </span>
                  <span className="upcoming-info">
                    <strong>{r.studentName}</strong>
                    {isVolunteer(r) && (
                      <span className="badge-volunteer">Voluntário / Professor</span>
                    )}
                    <span>
                      {r.next.days === 0
                        ? 'É hoje! 🎉'
                        : r.next.days === 1
                          ? 'em 1 dia'
                          : `em ${r.next.days} dias`}
                      {!isVolunteer(r) && <> · faz {r.next.age} anos</>}
                    </span>
                  </span>
                  {r.next.days === 0 && (
                    <span className="badge-today">✓ Hoje</span>
                  )}
                </div>
              ))}
            </div>
          )}
          {allUpcoming.length > 5 && (
            <div className="actions" style={{ marginTop: 14 }}>
              <button type="button" className="btn-primary" onClick={() => setShowFullAgenda(true)}>
                📅 Ver agenda completa →
              </button>
            </div>
          )}
        </section>

        <section className="card list-card">
          <h2>Lista de aniversariantes</h2>
          <p className="hint">Consulte por nome ou mês.</p>
          {backendError && (
            <p className="alert alert-warning" role="alert">{backendError}</p>
          )}
          {listLoading ? (
            <p className="hint">Carregando a lista de aniversariantes…</p>
          ) : (
            <>
          <p className="hint">
            {registrations.length === 0
              ? 'A lista começa vazia — cadastre o primeiro aniversariante acima.'
              : `${filtered.length} ${filtered.length === 1 ? 'aniversariante encontrado' : 'aniversariantes encontrados'} · ${registrations.length} ${registrations.length === 1 ? 'cadastro' : 'cadastros'} no total.`}
          </p>

          <input
            type="search"
            className="search"
            value={search}
            placeholder="Buscar aniversariante…"
            aria-label="Buscar aniversariante pelo nome"
            onChange={(e) => setSearch(e.target.value)}
          />

          <div className="month-filters" role="group" aria-label="Filtrar por mês">
            <button
              type="button"
              className={`month-chip ${monthFilter === 0 ? 'selected' : ''}`}
              onClick={() => setMonthFilter(0)}
            >
              Todos
            </button>
            {MONTHS_SHORT.map((short, i) => (
              <button
                key={short}
                type="button"
                className={`month-chip ${monthFilter === i + 1 ? 'selected' : ''}`}
                onClick={() => setMonthFilter(i + 1)}
              >
                {short}
              </button>
            ))}
          </div>

          {filtered.length === 0 && registrations.length > 0 && (
            <p className="empty">Nenhuma pessoa encontrada com essa busca.</p>
          )}

          {byMonth.map(({ month, items }) => (
            <div key={month} className="month-group">
              <h3>{MONTHS[month - 1]} <span className="month-count">{items.length} {items.length === 1 ? 'pessoa' : 'pessoas'}</span></h3>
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
                      {!vol && admin && r.guardianName && (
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

          {filtered.length > PAGE_SIZE && (
            <nav className="pagination" aria-label="Paginação da lista de aniversariantes">
              <button
                type="button"
                className="page-btn"
                disabled={safePage === 1}
                onClick={() => setListPage(safePage - 1)}
                aria-label="Página anterior"
              >
                ‹
              </button>
              {pageNumbers.map((p, i) => (
                <span key={p}>
                  {i > 0 && pageNumbers[i - 1] !== p - 1 && <span className="page-ellipsis">…</span>}
                  <button
                    type="button"
                    className={`page-btn ${p === safePage ? 'current' : ''}`}
                    aria-current={p === safePage ? 'page' : undefined}
                    onClick={() => setListPage(p)}
                  >
                    {p}
                  </button>
                </span>
              ))}
              <button
                type="button"
                className="page-btn"
                disabled={safePage === totalPages}
                onClick={() => setListPage(safePage + 1)}
                aria-label="Próxima página"
              >
                ›
              </button>
            </nav>
          )}
            </>
          )}
        </section>
        </div>

        {showFullAgenda && (
          <div className="agenda-overlay" role="dialog" aria-modal="true" aria-label="Agenda completa de aniversários" onClick={() => setShowFullAgenda(false)}>
            <section className="card agenda-modal" onClick={(e) => e.stopPropagation()}>
              <h2>Agenda completa</h2>
              <p className="hint">Todos os próximos aniversários, do mais próximo ao mais distante.</p>
              <div className="upcoming-list">
                {allUpcoming.map((r) => (
                  <div key={r.id} className="upcoming-item">
                    <span className="upcoming-date-badge">
                      <strong>{String(r.next.date.getDate()).padStart(2, '0')}</strong>
                      <span>{MONTHS_SHORT[r.next.date.getMonth()]}</span>
                    </span>
                    <span className="upcoming-info">
                      <strong>{r.studentName}</strong>
                      {isVolunteer(r) && (
                        <span className="badge-volunteer">Voluntário / Professor</span>
                      )}
                      <span>
                        {r.next.days === 0
                          ? 'É hoje! 🎉'
                          : r.next.days === 1
                            ? 'em 1 dia'
                            : `em ${r.next.days} dias`}
                        {!isVolunteer(r) && <> · faz {r.next.age} anos</>}
                      </span>
                    </span>
                    {r.next.days === 0 && (
                      <span className="badge-today">✓ Hoje</span>
                    )}
                  </div>
                ))}
              </div>
              <div className="actions" style={{ marginTop: 16 }}>
                <button type="button" className="btn-primary" onClick={() => setShowFullAgenda(false)}>
                  Fechar
                </button>
              </div>
            </section>
          </div>
        )}
      </main>

      <footer>
        <p>
          Turma Mais Radical · Os cadastros ficam guardados na planilha do
          Google “Aniversariantes - Turma Mais Radical” e valem em qualquer
          aparelho. Editar e remover só para administradores logados.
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
