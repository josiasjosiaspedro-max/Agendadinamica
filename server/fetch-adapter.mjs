// Adapt a Fetch request to the small HTTP surface used by the shared application.
export async function invokeApplication(app, incoming, address='unknown') {
  const url=new URL(incoming.url)
  const request={
    method:incoming.method,url:url.pathname+url.search,
    headers:Object.fromEntries(incoming.headers),socket:{remoteAddress:address},
    async *[Symbol.asyncIterator]() {
      if (!incoming.body) return
      const reader=incoming.body.getReader()
      try { for (;;) { const {value,done}=await reader.read(); if(done)break; yield Buffer.from(value) } }
      finally { await reader.cancel().catch(()=>{});reader.releaseLock() }
    }
  }
  const headers=new Headers()
  let status=200,body=null,ended=false
  const response={
    headersSent:false,
    setHeader(key,value){headers.set(key,String(value))},
    appendHeader(key,value){headers.append(key,String(value))},
    writeHead(code,values={}){status=code;for(const [k,v] of Object.entries(values))headers.set(k,String(v));this.headersSent=true},
    end(value){body=value??null;ended=true;this.headersSent=true}
  }
  await app.handle(request,response)
  if(!ended)throw Error('Resposta incompleta')
  return new Response([204,205,304].includes(status)||incoming.method==='HEAD'?null:body,{status,headers})
}
