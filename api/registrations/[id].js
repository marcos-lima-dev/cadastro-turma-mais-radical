// PUT /api/registrations/:id — editar um cadastro (só admin logado).
// DELETE /api/registrations/:id — remover um cadastro (só admin logado).
// O :id é o número da linha na planilha (a lista é sempre recarregada
// depois de cada operação, por isso a renumeração após remover não afeta
// ninguém: nenhum cliente guarda o id entre recarregamentos).
import {
  ApiError,
  deleteRow,
  readAllRows,
  readBody,
  sendError,
  toPublicRecord,
  updateRow,
  verifySessionToken,
} from '../_lib/sheets.js'
import { assertNotDuplicate, validateRegistration } from '../_lib/validate.js'

export default async function handler(req, res) {
  try {
    verifySessionToken(req)
    const id = String(req.query?.id || '')
    const rowNumber = Number(id)
    if (!id || !Number.isInteger(rowNumber) || rowNumber < 2) {
      throw new ApiError(400, 'INVALID_ID', 'Cadastro não encontrado.')
    }

    if (req.method === 'PUT') {
      const record = validateRegistration(readBody(req))
      const rows = await readAllRows()
      const existing = rows.find((r) => String(r.id) === id)
      if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Cadastro não encontrado.')
      assertNotDuplicate(rows, record, id)
      await updateRow(rowNumber, record)
      return res.status(200).json({ registration: toPublicRecord({ ...record, id }) })
    }

    if (req.method === 'DELETE') {
      const rows = await readAllRows()
      if (!rows.some((r) => String(r.id) === id)) {
        throw new ApiError(404, 'NOT_FOUND', 'Cadastro não encontrado.')
      }
      await deleteRow(rowNumber)
      return res.status(200).json({ ok: true })
    }

    res.setHeader('Allow', 'PUT, DELETE')
    throw new ApiError(405, 'METHOD_NOT_ALLOWED', `Método ${req.method} não permitido aqui.`)
  } catch (err) {
    return sendError(res, err)
  }
}
