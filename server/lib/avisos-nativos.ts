/**
 * Avisos para a app Android (`android/`), pelo Firebase Cloud Messaging. Ao contrário das
 * notificações web, aqui o aviso acorda a app, que faz tocar o telemóvel como numa chamada.
 *
 * Precisa de `PM_FIREBASE_CONTA`: o JSON da conta de serviço do projeto Firebase (em claro
 * ou em base64). Sem ela, a app Android funciona mas não recebe avisos.
 */
import { createSign } from 'node:crypto'

/** Só texto: é o que o FCM aceita. */
export type DadosNativos = Record<string, string>
/** `'invalido'`: o telemóvel desinstalou a app ou mudou de registo. */
export type EnvioNativo = (token: string, dados: DadosNativos, duracaoS: number) => Promise<'enviado' | 'invalido'>

type ContaServico = { project_id: string; client_email: string; private_key: string }

function lerConta(): ContaServico | null {
  const bruto = process.env.PM_FIREBASE_CONTA?.trim()
  if (!bruto) return null
  try {
    const conta = JSON.parse(bruto.startsWith('{') ? bruto : Buffer.from(bruto, 'base64').toString('utf8')) as ContaServico
    if (conta.project_id && conta.client_email && conta.private_key) return conta
  } catch {
    // mensagem em baixo, sem mostrar o valor
  }
  console.error('[fcm] PM_FIREBASE_CONTA não é o JSON de uma conta de serviço.')
  return null
}

let acesso: { token: string; expira: number; email: string } | null = null

async function tokenDeAcesso(conta: ContaServico): Promise<string> {
  if (acesso && acesso.email === conta.client_email && acesso.expira > Date.now() + 60_000) return acesso.token
  const agora = Math.floor(Date.now() / 1000)
  const parte = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const pedido = `${parte({ alg: 'RS256', typ: 'JWT' })}.${parte({
    iss: conta.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: agora,
    exp: agora + 3600,
  })}`
  const assinatura = createSign('RSA-SHA256').update(pedido).sign(conta.private_key, 'base64url')
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${pedido}.${assinatura}` }),
    signal: AbortSignal.timeout(10_000),
  })
  if (!r.ok) throw new Error(`a Google recusou a conta de serviço (${r.status})`)
  const { access_token, expires_in } = (await r.json()) as { access_token: string; expires_in: number }
  acesso = { token: access_token, expira: Date.now() + expires_in * 1000, email: conta.client_email }
  return access_token
}

const enviarPorOmissao: EnvioNativo = async (token, dados, duracaoS) => {
  const conta = lerConta()
  if (!conta) throw new Error('falta PM_FIREBASE_CONTA')
  const r = await fetch(`https://fcm.googleapis.com/v1/projects/${conta.project_id}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await tokenDeAcesso(conta)}`, 'Content-Type': 'application/json' },
    // Sem `notification`: assim a app acorda e decide (toca, ou cala-se se já estiver aberta).
    body: JSON.stringify({ message: { token, data: dados, android: { priority: 'HIGH', ttl: `${duracaoS}s` } } }),
    signal: AbortSignal.timeout(10_000),
  })
  if (r.ok) return 'enviado'
  if (r.status === 404) return 'invalido'
  throw new Error(`o FCM respondeu ${r.status}`)
}
let enviar = enviarPorOmissao

/** Os testes trocam o envio (sem argumento, repõe o verdadeiro). */
export function definirEnvioNativo(fn?: EnvioNativo): void {
  enviar = fn ?? enviarPorOmissao
}

export const avisosNativosAtivos = (): boolean => enviar !== enviarPorOmissao || lerConta() !== null

export const enviarNativo: EnvioNativo = (token, dados, duracaoS) => enviar(token, dados, duracaoS)
