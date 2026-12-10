import { useEffect, useMemo, useState } from 'react'

const STORAGE_KEY = 'turma-mais-radical-registrations-v1'
const KINSHIPS = ['Pai', 'Mãe', 'Avó', 'Avô', 'Tia', 'Tio', 'Irmã', 'Irmão', 'Outro']
const MONTHS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
]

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
  teachingArea: '',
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

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(registrations))
    } catch {
      // armazenamento indisponível: a lista só vale nesta sessão
    }
  }, [registrations])

  const setField = (key, value) => {
    setForm((f) => ({ ...f, [key]: key === 'birthday' ? maskDateInput(value) : value }))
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
      teachingArea: '',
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

    if (isVol) {
      const area = (form.teachingArea || '').trim()
      if (!area) nextErrors.teachingArea = 'Escreva a área que você ensina.'
      else if (area.length < 2) nextErrors.teachingArea = 'A área precisa ter ao menos 2 caracteres.'
      else if (area.length > 80) nextErrors.teachingArea = 'A área precisa ter no máximo 80 caracteres.'
    } else {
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
      teachingArea: isVol ? (form.teachingArea || '').trim() : '',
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
    setForm({
      personType: personTypeOf(reg),
      studentName: reg.studentName,
      birthday: isoToDisplay(reg.birthday),
      fatherName: reg.fatherName || '',
      motherName: reg.motherName || '',
      guardianName: reg.guardianName || '',
      kinship: reg.kinship || '',
      teachingArea: reg.teachingArea || '',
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

            {isVol ? (
              <label>
                Área que ensina*
                <input
                  type="text"
                  value={form.teachingArea}
                  maxLength={80}
                  placeholder="Ex.: Matemática, Português…"
                  onChange={(e) => setField('teachingArea', e.target.value)}
                />
                {errors.teachingArea && <span className="field-error">{errors.teachingArea}</span>}
              </label>
            ) : (
              <>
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
                        : `em ${r.next.days} dias`}{' '}
                    · faz {r.next.age} anos
                  </span>
                  {isVolunteer(r) && r.teachingArea && (
                    <span className="upcoming-area">Ensina: {r.teachingArea}</span>
                  )}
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
                        {d}/{m} · faz {next.age} anos
                      </span>
                      {vol ? (
                        <span className="reg-meta">Ensina: {r.teachingArea}</span>
                      ) : (
                        <span className="reg-meta">
                          Responsável: {r.guardianName} ({r.kinship})
                          {r.fatherName ? ` · Pai: ${r.fatherName}` : ''}
                          {r.motherName ? ` · Mãe: ${r.motherName}` : ''}
                        </span>
                      )}
                    </div>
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
      </footer>
    </div>
  )
}
