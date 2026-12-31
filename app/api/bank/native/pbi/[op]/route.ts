// Read-only companion to Receiz's related/begin. No RP credential, recovery
// key, session or decrypted record passes through this adapter.
const endpoint = 'https://receiz.com/api/auth/'
const prefix = '/api/bank/native/pbi/'
const cookie = 'receiz_pbi_recovery'
const token = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/
const error = (status:number) => Response.json({ok:false},{status,headers:{'Cache-Control':'no-store'}})
async function recovery(request:Request, origin:string) {
  const url=new URL(request.url)
  if(process.env.RECEIZ_APP_RECOVERY !== '1' ||
    !['https://wildz.quest','https://continuum-receiz.vercel.app'].includes(origin) ||
    url.origin!==origin || request.headers.get('sec-fetch-site')!=='same-origin')return error(403)
  const finish = url.pathname===prefix+'finish' && request.method==='POST'
  const read = url.pathname===prefix+'identity-recovery' && request.method==='GET'
  if(!finish&&!read)return error(403)
  const headers=new Headers({Origin:origin, Accept:'application/json'})
  const output=new Headers({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'})
  let body:string|undefined
  try{
    if(finish){
      if(request.headers.get('origin')!==origin || url.search ||
        request.headers.get('content-type')!=='application/json')return error(403)
      const reader=request.body?.getReader()
      if(!reader)return error(400)
      const decoder=new TextDecoder('utf8',{fatal:true})
      let length=0
      body=''
      for(;;){
        const chunk=await reader.read()
        if(chunk.done)break
        if((length+=chunk.value.length)>32768){await reader.cancel();return error(413)}
        body+=decoder.decode(chunk.value,{stream:true})
      }
      body+=decoder.decode()
      const payload=JSON.parse(body)
      if(typeof payload?.challengeId!=='string'||!payload.assertion||
        Object.keys(payload).length!==2)return error(400)
      headers.set('Content-Type','application/json')
    }else{
      const q=url.searchParams
      if(!/^[\w-]{1,2048}$/.test(q.get('credentialId')||'') ||
        (q.has('part')&&!/^[a-f0-9]{64}$/.test(q.get('part')||'')) ||
        [...q.keys()].length!==(q.has('part')?2:1))return error(400)
      const value=(request.headers.get('cookie')||'').split(';').map(v=>v.trim())
        .find(v=>v.startsWith(cookie+'='))?.slice(cookie.length+1)
      if(!value||!token.test(value))return error(403)
      headers.set('Cookie',cookie+'='+value)
    }
    const upstream=await fetch(endpoint+(finish?'passkey/finish':'receiz-id/pbi-account/recovery'+url.search),
      {method:request.method,headers,body,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(45000)})
    if(!upstream.ok)return error(upstream.status===403?403:502)
    const data=await upstream.json()
    if(data.ok!==true)return error(403)
    if(finish){
      const value=upstream.headers.getSetCookie().find(v=>v.startsWith(cookie+'='))?.split(';')[0].slice(cookie.length+1)
      if(!value||!token.test(value)||typeof data.session?.uid!=='string')return error(403)
      output.set('Set-Cookie',cookie+'='+value+'; Path='+prefix+'identity-recovery; HttpOnly; Secure; SameSite=Strict; Max-Age=300')
      return Response.json({ok:true,session:{uid:data.session.uid}},{headers:output})
    }
    return Response.json({ok:true,recovery:data.recovery,bytes:data.bytes},{headers:output})
  }catch{return error(503)}
}

export function POST(request:Request) { return recovery(request,'https://wildz.quest') }
export function GET(request:Request) { return recovery(request,'https://wildz.quest') }
