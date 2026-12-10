// Gera o hash da senha de um administrador, para colar na variável de
// ambiente da Vercel (ADMIN_PASSWORD_HASH_MARCOS ou
// ADMIN_PASSWORD_HASH_LOURDES). Rode LOCALMENTE, no seu computador:
//
//   node scripts/generate-admin-hash.js
//
// O script pede a senha sem mostrá-la na tela e imprime UMA linha com o
// hash. Copie essa linha para a variável de ambiente na Vercel e faça
// redeploy. NUNCA cole a senha nem o hash no GitHub, no chat ou no código:
// o hash é um segredo (quem o tiver pode tentar quebrá-lo offline).
// Formato: pbkdf2:100000:<salt em hex>:<hash em hex> (SHA-256, 32 bytes).
import crypto from 'node:crypto'

function askHidden(question) {
  return new Promise((resolve) => {
    process.stdout.write(question)
    const stdin = process.stdin
    stdin.setRawMode(true)
    stdin.resume()
    stdin.setEncoding('utf8')
    let value = ''
    stdin.on('data', (ch) => {
      if (ch === '\n' || ch === '\r' || ch === '\u0004') {
        stdin.setRawMode(false)
        stdin.pause()
        process.stdout.write('\n')
        resolve(value)
      } else if (ch === '\u0003') {
        process.exit(1)
      } else if (ch === '\u007f') {
        value = value.slice(0, -1)
      } else {
        value += ch
      }
    })
  })
}

const password = await askHidden('Digite a senha do administrador (mínimo 8 caracteres, não aparece na tela): ')
if (!password || password.length < 8) {
  console.error('A senha precisa ter ao menos 8 caracteres.')
  process.exit(1)
}
const salt = crypto.randomBytes(16)
const hash = crypto.pbkdf2Sync(password, salt, 100000, 32, 'sha256')
console.log('')
console.log('Cole esta linha na variável de ambiente correspondente na Vercel:')
console.log(`pbkdf2:100000:${salt.toString('hex')}:${hash.toString('hex')}`)
console.log('')
console.log('Marcos  -> ADMIN_PASSWORD_HASH_MARCOS')
console.log('Lourdes -> ADMIN_PASSWORD_HASH_LOURDES')
