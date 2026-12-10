// GET /api/admin/registrations — lista completa (só admin logado).
// Devolve TODOS os campos, incluindo WhatsApp, CEP e endereço.
// A lista pública (/api/registrations) nunca devolve esses campos.
import { ApiError, readAllRows, sendError, verifySessionToken } from '../_lib/sheets.js'

export default async function handler(req, res) {
  try {
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET')
      throw new ApiError(405, 'METHOD_NOT_ALLOWED', `Método ${req.method} não permitido aqui.`)
    }
    verifySessionToken(req)
    const rows = await readAllRows()
    return res.status(200).json({ registrations: rows })
  } catch (err) {
    return sendError(res, err)
  }
}
