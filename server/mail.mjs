// Server-only transactional email transport. Do not log keys, links or message bodies.
export function brevoMailer(key, from, request=fetch) {
  const match = String(from || '').trim().match(/^(?:(.*?)\s*<([^<>]+)>|([^<>]+))$/)
  const email = (match?.[2] || match?.[3] || '').trim()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Configure MAIL_FROM com um remetente Brevo verificado.')
  const sender = {email,name:match?.[1]?.trim() || 'Fluyr+'}
  return {
    async sendMail(message) {
      const result = await request('https://api.brevo.com/v3/smtp/email',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
        headers:{'api-key':key,'content-type':'application/json',accept:'application/json'},
        body:JSON.stringify({sender,to:[{email:message.to}],subject:message.subject,htmlContent:message.html})
      })
      if (!result.ok) throw new Error('Serviço de e-mail indisponível (HTTP '+result.status+').')
      const data=await result.json()
      if (!data.messageId) throw new Error('Serviço de e-mail não confirmou o aceite.')
      return {messageId:data.messageId}
    }
  }
}
