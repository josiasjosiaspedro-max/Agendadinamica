import test from 'node:test'
import assert from 'node:assert/strict'
import { invokeApplication } from '../server/fetch-adapter.mjs'
test('Fetch adapter forwards body, cookies and status',async()=>{
  const app={async handle(req,res){
    assert.equal(req.method,'POST');assert.equal(req.url,'/api/test?q=1');assert.equal(req.headers.cookie,'a=b')
    const chunks=[];for await(const p of req)chunks.push(p)
    assert.equal(Buffer.concat(chunks).toString(),'{"a":1}')
    res.appendHeader('Set-Cookie','a=1; HttpOnly')
    res.appendHeader('Set-Cookie','b=2; HttpOnly')
    res.writeHead(201,{'Content-Type':'application/json'});res.end('{"ok":true}')
  }}
  const response=await invokeApplication(app,new Request('https://test.example/api/test?q=1',{method:'POST',body:'{"a":1}',headers:{cookie:'a=b'}}))
  assert.equal(response.status,201);assert.equal(response.headers.getSetCookie().length,2);assert.deepEqual(await response.json(),{ok:true})
})
test('Fetch adapter emits empty 304 responses',async()=>{
  const res=await invokeApplication({handle(req,res){res.writeHead(304,{ETag:'"a"'});res.end()}},new Request('https://test.example/api/records'))
  assert.equal(res.status,304);assert.equal(await res.text(),'')
})
