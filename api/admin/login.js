// POST /api/admin/login — login de administrador.
// Corpo: { email, password }. Devolve { token, admin: { email, name } }.
// A senha é verificada no servidor contra o hash da variável de ambiente
// (ADMIN_PASSWORD_HASH_MARCOS ou ADMIN_PASSWORD_HASH_LOURDES). Se o hash
// ainda não foi configurado, devolve 503 com ADMIN_PASSWORD_NOT_CONFIGURED.
import { loginAdmin, readBody, requireMethod, sendError } from '../_lib/sheets.js'

export default async function handler(req, res) {
  try {
    requireMethod(req, res, ['POST'])
    const { email, password } = readBody(req)
    const { admin, token } = loginAdmin(email, password)
    return res.status(200).json({ token, admin: { email: admin.email, name: admin.name } })
  } catch (err) {
    return sendError(res, err)
  }
}
