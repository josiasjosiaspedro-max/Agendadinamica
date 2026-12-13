// Server-only transactional email transport. Do not log keys, links or message bodies.
export function brevoMailer(key, from, request=(url,options)=>globalThis.fetch(url,options)) {
  const match = String(from || '').trim().match(/^(?:(.*?)\s*<([^<>]+)>|([^<>]+))$/)
  const email = (match?.[2] || match?.[3] || '').trim()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Configure MAIL_FROM com um remetente Brevo verificado.')
  const sender = {email,name:match?.[1]?.trim() || 'Fluyr+'}
  return {
    async sendMail(message) {
      let result
      try { result = await request('https://api.brevo.com/v3/smtp/email',{
        // Manual redirects are supported on the pinned Workers compatibility date.
        // Never follow a redirect carrying the secret API key.
        method:'POST',redirect:'manual',signal:AbortSignal.timeout(12000),
        headers:{'api-key':String(key).trim(),'content-type':'application/json',accept:'application/json'},
        body:JSON.stringify({sender,to:[{email:message.to}],subject:message.subject,htmlContent:message.html,textContent:message.text})
      }) } catch (cause) {
        const reason = ['TypeError','TimeoutError','AbortError','RangeError'].includes(cause?.name) ? cause.name : 'TransportError'
        console.error('Fluyr mail transport',reason)
        throw Object.assign(new Error('Não foi possível conectar ao serviço de e-mail. Tente reenviar a confirmação em instantes.'),{status:503,code:'MAIL_TRANSPORT'})
      }
      if (!result.ok) {
        console.error('Fluyr mail provider HTTP',result.status)
        throw Object.assign(new Error('O serviço de e-mail recusou temporariamente o envio. Tente reenviar a confirmação em instantes.'),{status:503,code:'MAIL_PROVIDER_'+result.status})
      }
      const data=await result.json()
      if (!data.messageId) throw Object.assign(new Error('O serviço de e-mail não confirmou o envio. Tente novamente.'),{status:503,code:'MAIL_NO_ACK'})
      return {messageId:data.messageId}
    }
  }
}
