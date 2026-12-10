// Biblioteca partilhada pelas Vercel Functions em /api/.
// NENHUM segredo vive aqui: tudo vem de variáveis de ambiente da Vercel.
// Ficheiros em api/_lib/ não viram rotas (prefixo "_" é ignorado pela Vercel).

import crypto from 'node:crypto'

export const SPREADSHEET_ID = '1tCYFeOmudsRTicGDeeTGI4NusEC91F8ifvraQkbRLWc'
export const SHEET_NAME = 'Página1'
// Colunas A:L — verificado na planilha real em 2026-12-10:
// A Nome completo | B Data de aniversário | C Tipo | D Nome do pai |
// E Nome da mãe | F Responsável principal | G Parentesco |
// H Data do cadastro | I WhatsApp do aluno / voluntário |
// J WhatsApp do responsável | K CEP | L Endereço
export const SHEET_RANGE = `'Página1'!A2:L1000`
export const SHEET_APPEND_RANGE = `'Página1'!A:L`

export const ADMIN_EMAILS = [
  { email: 'desousalimaoficial@gmail.com', name: 'Marcos' },
  { email: 'lourdesfotocartoriobeta@gmail.com', name: 'Lourdes' },
]

export const SESSION_TTL_MS = 12 * 60 * 60 * 1000 // 12 horas

export function adminByEmail(email) {
  return ADMIN_EMAILS.find((a) => a.email === (email || '').trim().toLowerCase()) || null
}

// ---------- erros com status HTTP ----------

export class ApiError extends Error {
  constructor(status, code, message, fieldErrors) {
    super(message)
    this.status = status
    this.code = code
    this.fieldErrors = fieldErrors || null
  }
}

export function configError(what) {
  return new ApiError(
    503,
    'BACKEND_NOT_CONFIGURED',
    `Backend não configurado: falta ${what} nas variáveis de ambiente da Vercel. ` +
      `Nenhum cadastro foi salvo. Veja o README (secção "Backend na Vercel") para configurar.`,
  )
}

// ---------- conta de serviço do Google (só via env vars) ----------

function serviceAccount() {
  const jsonRaw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON
  if (jsonRaw) {
    try {
      const parsed = JSON.parse(jsonRaw)
      if (parsed.client_email && parsed.private_key) {
        return { email: parsed.client_email, privateKey: parsed.private_key }
      }
    } catch {
      throw configError('GOOGLE_SERVICE_ACCOUNT_JSON (JSON inválido)')
    }
    throw configError('GOOGLE_SERVICE_ACCOUNT_JSON (falta client_email ou private_key)')
  }
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL
  const key = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY
  if (!email || !key) {
    throw configError('GOOGLE_SERVICE_ACCOUNT_EMAIL e GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY (ou GOOGLE_SERVICE_ACCOUNT_JSON)')
  }
  return { email, privateKey: key }
}

let cachedToken = null // { token, expiresAt }

function base64url(input) {
  return Buffer.from(input).toString('base64url')
}

async function getAccessToken() {
  if (cachedToken && Date.now() < cachedToken.expiresAt - 60_000) {
    return cachedToken.token
  }
  const { email, privateKey } = serviceAccount()
  const now = Math.floor(Date.now() / 1000)
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claims = base64url(
    JSON.stringify({
      iss: email,
      scope: 'https://www.googleapis.com/auth/spreadsheets',
      aud: 'https://oauth2.googleapis.com/token',
      exp: now + 3600,
      iat: now,
    }),
  )
  const signingInput = `${header}.${claims}`
  const key = privateKey.replace(/\\n/g, '\n')
  let signature
  try {
    signature = crypto.sign('RSA-SHA256', Buffer.from(signingInput), key)
  } catch {
    throw new ApiError(
      502,
      'GOOGLE_AUTH_FAILED',
      'A chave privada da conta de serviço é inválida. Confira GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY (ou GOOGLE_SERVICE_ACCOUNT_JSON) nas variáveis de ambiente da Vercel — a chave precisa estar completa, com os \\n no lugar das quebras de linha.',
    )
  }
  const jwt = `${signingInput}.${signature.toString('base64url')}`

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new ApiError(
      502,
      'GOOGLE_AUTH_FAILED',
      `Não foi possível autenticar na conta de serviço do Google (${res.status}). ` +
        `Confira o e-mail e a chave privada nas variáveis de ambiente. ${text.slice(0, 200)}`,
    )
  }
  const data = await res.json()
  cachedToken = { token: data.access_token, expiresAt: Date.now() + (data.expires_in || 3600) * 1000 }
  return cachedToken.token
}

async function sheetsFetch(path, options = {}, retry = true) {
  const token = await getAccessToken()
  const res = await fetch(`https://sheets.googleapis.com/v4${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(options.headers || {}) },
  })
  if (res.status === 401 && retry) {
    cachedToken = null
    return sheetsFetch(path, options, false)
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new ApiError(
      502,
      'SHEETS_API_FAILED',
      `A planilha do Google respondeu com erro (${res.status}). ` +
        `Confira se a planilha foi partilhada com o e-mail da conta de serviço como Editor. ${text.slice(0, 200)}`,
    )
  }
  return res.json()
}

// ---------- linhas da planilha <-> registos ----------

export function isoToDisplay(iso) {
  const [y, m, d] = (iso || '').split('-')
  return y && m && d ? `${d}/${m}/${y}` : ''
}

export function displayToIso(display) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(display || '')
  if (!m) return ''
  return `${m[3]}-${m[2]}-${m[1]}`
}

function todayDisplay() {
  const now = new Date()
  return `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`
}

export function composeAddress(r) {
  const parts = [r.street, r.number].filter(Boolean).join(', ')
  return [parts, r.neighborhood, r.city].filter(Boolean).join(' - ')
}

export function parseAddress(address) {
  // Formato gravado por esta API: "Rua X, 100 - Bairro - Cidade"
  const m = /^(.+),\s*([^,]+?)\s*-\s*(.+?)\s*-\s*(.+)$/.exec((address || '').trim())
  if (m) {
    return { street: m[1].trim(), number: m[2].trim(), neighborhood: m[3].trim(), city: m[4].trim() }
  }
  return { street: (address || '').trim(), number: '', neighborhood: '', city: '' }
}

export function recordToRow(r) {
  return [
    r.studentName || '',
    isoToDisplay(r.birthday),
    r.personType === 'voluntario' ? 'Voluntário / Professor' : 'Aluno',
    r.fatherName || '',
    r.motherName || '',
    r.guardianName || '',
    r.kinship || '',
    todayDisplay(),
    r.studentWhatsApp || '',
    r.guardianWhatsApp || '',
    r.cep || '',
    composeAddress(r),
  ]
}

export function rowToRecord(cells, rowNumber) {
  const c = [...(cells || []), ...Array(12).fill('')]
  const personType = c[2] === 'Voluntário / Professor' ? 'voluntario' : 'aluno'
  const address = parseAddress(c[11])
  return {
    id: String(rowNumber),
    personType,
    studentName: c[0] || '',
    birthday: displayToIso(c[1]),
    fatherName: c[3] || '',
    motherName: c[4] || '',
    guardianName: c[5] || '',
    kinship: c[6] || '',
    createdAt: c[7] || '',
    studentWhatsApp: c[8] || '',
    guardianWhatsApp: c[9] || '',
    cep: c[10] || '',
    address: c[11] || '',
    street: address.street,
    number: address.number,
    neighborhood: address.neighborhood,
    city: address.city,
  }
}

// Lista pública: SÓ nome, data de aniversário e tipo — nunca contactos.
export function toPublicRecord(r) {
  return { id: r.id, personType: r.personType, studentName: r.studentName, birthday: r.birthday }
}

export async function readAllRows() {
  const data = await sheetsFetch(
    `/spreadsheets/${SPREADSHEET_ID}/values/${encodeURIComponent(SHEET_RANGE)}`,
  )
  const values = data.values || []
  return values.map((cells, i) => rowToRecord(cells, i + 2))
}

export async function appendRow(record) {
  const data = await sheetsFetch(
    `/spreadsheets/${SPREADSHEET_ID}/values/${encodeURIComponent(SHEET_APPEND_RANGE)}:append` +
      `?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    { method: 'POST', body: JSON.stringify({ values: [recordToRow(record)] }) },
  )
  const range = data?.updates?.updatedRange || ''
  const m = /!A(\d+):/.exec(range)
  if (m) return Number(m[1])
  // Sem o intervalo na resposta: a nova linha é a última da planilha.
  const rows = await readAllRows()
  return rows.length + 1
}

export async function updateRow(rowNumber, record) {
  const range = `'Página1'!A${rowNumber}:L${rowNumber}`
  await sheetsFetch(
    `/spreadsheets/${SPREADSHEET_ID}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
    { method: 'PUT', body: JSON.stringify({ values: [recordToRow(record)] }) },
  )
}

let cachedSheetId = null

async function getSheetId() {
  if (cachedSheetId !== null) return cachedSheetId
  const data = await sheetsFetch(`/spreadsheets/${SPREADSHEET_ID}?fields=sheets.properties`)
  const sheet = (data.sheets || []).find((s) => s.properties?.title === SHEET_NAME)
  cachedSheetId = sheet ? sheet.properties.sheetId : 0
  return cachedSheetId
}

export async function deleteRow(rowNumber) {
  const sheetId = await getSheetId()
  await sheetsFetch(`/spreadsheets/${SPREADSHEET_ID}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      requests: [
        {
          deleteDimension: {
            range: { sheetId, dimension: 'ROWS', startIndex: rowNumber - 1, endIndex: rowNumber },
          },
        },
      ],
    }),
  })
}

// ---------- autenticação de administrador (só via env vars) ----------

// Formato do hash (gerado por scripts/generate-admin-hash.js, NUNCA no repo):
//   pbkdf2:100000:<salt em hex>:<hash em hex>   (SHA-256, 32 bytes)
export function verifyPassword(password, stored) {
  if (!stored || typeof stored !== 'string') return false
  const parts = stored.split(':')
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false
  const iterations = Number(parts[1])
  if (!Number.isFinite(iterations) || iterations <= 0) return false
  const salt = Buffer.from(parts[2], 'hex')
  const expected = Buffer.from(parts[3], 'hex')
  if (!salt.length || !expected.length) return false
  const hash = crypto.pbkdf2Sync(password, salt, iterations, expected.length, 'sha256')
  return crypto.timingSafeEqual(hash, expected)
}

function hashEnvVarFor(email) {
  return email === 'desousalimaoficial@gmail.com'
    ? process.env.ADMIN_PASSWORD_HASH_MARCOS
    : process.env.ADMIN_PASSWORD_HASH_LOURDES
}

export function sessionSecret() {
  const secret = process.env.SESSION_SECRET
  if (!secret) throw configError('SESSION_SECRET')
  return secret
}

export function createSessionToken(admin) {
  const payload = {
    email: admin.email,
    name: admin.name,
    exp: Date.now() + SESSION_TTL_MS,
  }
  const encoded = base64url(JSON.stringify(payload))
  const sig = crypto.createHmac('sha256', sessionSecret()).update(encoded).digest('base64url')
  return `${encoded}.${sig}`
}

export function verifySessionToken(req) {
  const auth = req.headers?.authorization || req.headers?.Authorization || ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : ''
  if (!token) {
    throw new ApiError(401, 'UNAUTHORIZED', 'É preciso entrar como administrador para fazer isso.')
  }
  const [encoded, sig] = token.split('.')
  if (!encoded || !sig) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Sessão de administrador inválida. Entre de novo.')
  }
  let expected
  try {
    expected = crypto.createHmac('sha256', sessionSecret()).update(encoded).digest('base64url')
  } catch (e) {
    if (e instanceof ApiError) throw e
    throw new ApiError(401, 'UNAUTHORIZED', 'Sessão de administrador inválida. Entre de novo.')
  }
  const sigBuf = Buffer.from(sig)
  const expBuf = Buffer.from(expected)
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Sessão de administrador inválida. Entre de novo.')
  }
  let payload
  try {
    payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'))
  } catch {
    throw new ApiError(401, 'UNAUTHORIZED', 'Sessão de administrador inválida. Entre de novo.')
  }
  if (!payload.exp || Date.now() > payload.exp) {
    throw new ApiError(401, 'UNAUTHORIZED', 'A sessão de administrador expirou. Entre de novo.')
  }
  const admin = adminByEmail(payload.email)
  if (!admin) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Sessão de administrador inválida. Entre de novo.')
  }
  return admin
}

// Login: devolve { admin, token } ou lança ApiError.
// Se o hash desse admin ainda não foi configurado nas env vars, devolve 503
// com código ADMIN_PASSWORD_NOT_CONFIGURED (o admin ainda não definiu a senha).
export function loginAdmin(email, password) {
  const admin = adminByEmail(email)
  if (!admin) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Este e-mail não é de um administrador.')
  }
  const stored = hashEnvVarFor(admin.email)
  if (!stored) {
    throw new ApiError(
      503,
      'ADMIN_PASSWORD_NOT_CONFIGURED',
      `A senha de ${admin.name} ainda não foi configurada no servidor. ` +
        `Gere o hash da senha (scripts/generate-admin-hash.js) e coloque-o na variável ` +
        `${admin.email === 'desousalimaoficial@gmail.com' ? 'ADMIN_PASSWORD_HASH_MARCOS' : 'ADMIN_PASSWORD_HASH_LOURDES'} na Vercel, depois faça redeploy.`,
    )
  }
  if (!password || !verifyPassword(password, stored)) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Senha incorreta. Tente de novo.')
  }
  return { admin, token: createSessionToken(admin) }
}

// ---------- helpers HTTP ----------

export function readBody(req) {
  const body = req.body
  if (!body) return {}
  if (typeof body === 'string') {
    try {
      return JSON.parse(body)
    } catch {
      return {}
    }
  }
  return body
}

export function sendError(res, err) {
  if (err instanceof ApiError) {
    const body = { error: err.message, code: err.code }
    if (err.fieldErrors) body.fieldErrors = err.fieldErrors
    return res.status(err.status).json(body)
  }
  console.error(err)
  return res.status(500).json({ error: 'Erro interno do servidor. Tente de novo.', code: 'INTERNAL_ERROR' })
}

export function requireMethod(req, res, methods) {
  if (!methods.includes(req.method)) {
    res.setHeader('Allow', methods.join(', '))
    throw new ApiError(405, 'METHOD_NOT_ALLOWED', `Método ${req.method} não permitido aqui.`)
  }
}
