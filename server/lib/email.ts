/**
 * Envio de emails (recuperação da password) pela API do **Resend**.
 *
 * Variáveis de ambiente:
 * - `RESEND_API_KEY`: chave da API do Resend.
 * - `PM_EMAIL_REMETENTE`: remetente, ex.: `Personal Management <nao-responder@o-teu-dominio.pt>`
 *   (o domínio tem de estar verificado no Resend; sem ele, só o
 *   `onboarding@resend.dev` funciona, e apenas para o email da própria conta Resend).
 *
 * Sem `RESEND_API_KEY` (desenvolvimento/testes) o email não é enviado: fica no
 * registo do servidor. Os testes trocam o envio com `definirEnvioEmail`.
 */
export type Anexo = { nome: string; conteudo: Uint8Array }
export type Email = { para: string; assunto: string; texto: string; html: string; anexos?: Anexo[] }
export type EnvioEmail = (email: Email) => Promise<void>

const REMETENTE_PADRAO = 'Personal Management <onboarding@resend.dev>'

async function enviarResend(email: Email): Promise<void> {
  const chave = process.env.RESEND_API_KEY
  if (!chave) {
    console.info(`[email] RESEND_API_KEY não definida: email para ${email.para} não enviado.\n${email.texto}`)
    return
  }
  const resposta = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.PM_EMAIL_REMETENTE || REMETENTE_PADRAO,
      to: [email.para],
      subject: email.assunto,
      text: email.texto,
      html: email.html,
      ...(email.anexos?.length
        ? { attachments: email.anexos.map((a) => ({ filename: a.nome, content: Buffer.from(a.conteudo).toString('base64') })) }
        : {}),
    }),
  })
  if (!resposta.ok) {
    const detalhe = await resposta.text().catch(() => '')
    throw new Error(`Resend respondeu ${resposta.status}: ${detalhe.slice(0, 300)}`)
  }
}

let envio: EnvioEmail = enviarResend

/** Troca o envio (testes). Sem argumento repõe o Resend. */
export function definirEnvioEmail(novo?: EnvioEmail): void {
  envio = novo ?? enviarResend
}

export const enviarEmail = (email: Email): Promise<void> => envio(email)
