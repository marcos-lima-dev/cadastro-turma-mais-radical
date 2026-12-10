// Validação server-side dos cadastros — espelha a validação do formulário.
// Rejeita no servidor o que o formulário também rejeita no navegador.
import { ApiError } from './sheets.js'

const stripAccents = (s) =>
  (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

const normalizeName = (s) => (s || '').trim().replace(/\s+/g, ' ')

const NAME_RE = /^[A-Za-zÀ-ÖØ-öø-ÿ'’-]+(?: [A-Za-zÀ-ÖØ-öø-ÿ'’-]+)+$/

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

function whatsappError(value, label) {
  const digits = (value || '').replace(/\D/g, '')
  if (!digits) return `${label} é obrigatório.`
  if (digits.length !== 11) return `${label} precisa ter DDD + 9 dígitos, ex.: (21) 99999-9999.`
  const ddd = Number(digits.slice(0, 2))
  if (ddd < 11 || ddd > 99) return `${label} precisa de um DDD válido (11 a 99).`
  if (digits[2] !== '9') return `${label} precisa ser um celular com 9 na frente, ex.: (21) 99999-9999.`
  return ''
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

// Data de aniversário em ISO (aaaa-mm-dd). Alunos: ano >= 1996. Voluntários: >= 1900.
function birthdayError(iso, personType) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return 'Data de aniversário inválida.'
  const [year, month, day] = iso.split('-').map(Number)
  if (personType === 'aluno' && year < 1996) return 'O ano precisa ser de 1996 em diante.'
  if (personType === 'voluntario' && year < 1900) return 'O ano precisa ser de 1900 em diante.'
  const built = new Date(year, month - 1, day)
  if (built.getFullYear() !== year || built.getMonth() !== month - 1 || built.getDate() !== day) {
    return 'Essa data não existe. Confira o dia e o mês.'
  }
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  if (built > today) return 'A data de aniversário não pode ser no futuro.'
  return ''
}

const KINSHIPS = ['Pai', 'Mãe', 'Avó', 'Avô', 'Tia', 'Tio', 'Irmã', 'Irmão', 'Outro']

// Valida um registo vindo do cliente e devolve-o normalizado.
// Lança ApiError(400) com fieldErrors quando algo está errado.
export function validateRegistration(input) {
  const personType = input.personType === 'voluntario' ? 'voluntario' : 'aluno'
  const isVol = personType === 'voluntario'
  const errors = {}

  const nameLabel = isVol ? 'Nome completo' : 'Nome completo do aluno'
  const studentErr = nameError(input.studentName, nameLabel)
  if (studentErr) errors.studentName = studentErr

  const bdErr = birthdayError(input.birthday, personType)
  if (bdErr) errors.birthday = bdErr

  const waErr = whatsappError(input.studentWhatsApp, isVol ? 'WhatsApp' : 'WhatsApp do aluno')
  if (waErr) errors.studentWhatsApp = waErr

  if (!isVol) {
    const gwaErr = whatsappError(input.guardianWhatsApp, 'WhatsApp do responsável')
    if (gwaErr) errors.guardianWhatsApp = gwaErr
  }

  const cepErr = cepError(input.cep)
  if (cepErr) errors.cep = cepErr
  const streetErr = requiredTextError(input.street, 'Rua / avenida')
  if (streetErr) errors.street = streetErr
  const numberErr = requiredTextError(input.number, 'Número', 20)
  if (numberErr) errors.number = numberErr
  const neighborhoodErr = requiredTextError(input.neighborhood, 'Bairro')
  if (neighborhoodErr) errors.neighborhood = neighborhoodErr
  const cityErr = requiredTextError(input.city, 'Cidade')
  if (cityErr) errors.city = cityErr

  if (!isVol) {
    if ((input.fatherName || '').trim()) {
      const err = nameError(input.fatherName, 'Nome completo do pai')
      if (err) errors.fatherName = err
    }
    if ((input.motherName || '').trim()) {
      const err = nameError(input.motherName, 'Nome completo da mãe')
      if (err) errors.motherName = err
    }
    const guardianErr = nameError(input.guardianName, 'Nome completo do responsável principal')
    if (guardianErr) errors.guardianName = guardianErr
    if (!input.kinship) errors.kinship = 'Escolha o parentesco do responsável.'
    else if (!KINSHIPS.includes(input.kinship)) errors.kinship = 'Parentesco inválido.'
  }

  if (Object.keys(errors).length > 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Alguns campos estão inválidos. Confira e tente de novo.', errors)
  }

  return {
    personType,
    studentName: normalizeName(input.studentName),
    birthday: input.birthday,
    fatherName: isVol ? '' : normalizeName(input.fatherName),
    motherName: isVol ? '' : normalizeName(input.motherName),
    guardianName: isVol ? '' : normalizeName(input.guardianName),
    kinship: isVol ? '' : input.kinship,
    studentWhatsApp: (input.studentWhatsApp || '').trim(),
    guardianWhatsApp: isVol ? '' : (input.guardianWhatsApp || '').trim(),
    cep: (input.cep || '').trim(),
    street: (input.street || '').trim(),
    number: (input.number || '').trim(),
    neighborhood: (input.neighborhood || '').trim(),
    city: (input.city || '').trim(),
  }
}

// Duplicata: mesma pessoa (sem acento/maiúscula) + mesma data de aniversário.
export function assertNotDuplicate(rows, record, excludeId) {
  const key = `${stripAccents(record.studentName)}|${record.birthday}`
  const dup = rows.some(
    (r) => String(r.id) !== String(excludeId || '') && `${stripAccents(r.studentName)}|${r.birthday}` === key,
  )
  if (dup) {
    throw new ApiError(
      409,
      'DUPLICATE',
      'Essa pessoa já está cadastrada com essa data de aniversário. Confira a lista ou edite o cadastro existente.',
    )
  }
}
