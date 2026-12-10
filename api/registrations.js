// GET /api/registrations — lista pública (só nome, data e tipo).
// POST /api/registrations — criar um cadastro (público, com validação).
import {
  ApiError,
  appendRow,
  readAllRows,
  readBody,
  requireMethod,
  sendError,
  toPublicRecord,
} from './_lib/sheets.js'
import { assertNotDuplicate, validateRegistration } from './_lib/validate.js'

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const rows = await readAllRows()
      return res.status(200).json({ registrations: rows.map(toPublicRecord) })
    }

    requireMethod(req, res, ['POST'])
    const record = validateRegistration(readBody(req))
    const rows = await readAllRows()
    assertNotDuplicate(rows, record, null)
    const rowNumber = await appendRow(record)
    return res.status(201).json({ registration: toPublicRecord({ ...record, id: String(rowNumber) }) })
  } catch (err) {
    if (err instanceof ApiError && err.code === 'METHOD_NOT_ALLOWED') {
      return sendError(res, err)
    }
    return sendError(res, err)
  }
}
