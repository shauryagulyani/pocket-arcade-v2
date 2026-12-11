import './simulator.js';

const maxBytes=180000;
const idPattern=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const headers={
  'Access-Control-Allow-Origin':'*',
  'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods':'POST, OPTIONS',
  'Cache-Control':'no-store'
};
const reply=(body,status=200)=>Response.json(body,{status,headers});

async function payload(request) {
  if(!request.body || Number(request.headers.get('content-length'))>maxBytes) return null;
  const reader=request.body.getReader();
  const decoder=new TextDecoder();
  let size=0, data='';
  try {
    for(;;) {
      const next=await reader.read();
      if(next.done) break;
      size+=next.value.byteLength;
      if(size>maxBytes) { await reader.cancel();return null; }
      data+=decoder.decode(next.value,{stream:true});
    }
    return JSON.parse(data+decoder.decode());
  } catch { return null; }
}

export function mtbVerificationHandler({identify,claim,finish}) {
  return async function verify(request) {
    if(request.method==='OPTIONS') return new Response(null,{status:204,headers});
    if(request.method!=='POST') return reply({message:'Use POST for race verification.'},405);
    const authorization=request.headers.get('Authorization');
    if(!authorization?.startsWith('Bearer ')) return reply({message:'Sign in to submit a verified race.'},401);
    try {
      const rider=await identify(authorization);
      if(!idPattern.test(rider ?? '')) return reply({message:'Sign in to submit a verified race.'},401);
      const input=await payload(request);
      const live=input?.mode==='live';
      if(!input || Object.keys(input).length!==(live?3:2) || (!live && Object.hasOwn(input,'mode')) || !idPattern.test(input.ticket ?? '') || !Array.isArray(input.controls))
        return reply({message:'Invalid race recording.'},400);
      const lease=await claim(rider,input.ticket,live);
      if(Number.isSafeInteger(lease.score)) return reply({score:lease.score});
      let result;
      try { result=globalThis.mtbDownhillCore.replayVerified(lease.track,lease.bike,input.controls); }
      catch(error) { return reply({message:error.message},422); }
      const {score,...replay}=result;
      const duration=live?Math.round(input.controls.reduce((ticks,packet)=>ticks+packet[0],0)*1000/globalThis.mtbDownhillCore.tickRate):null;
      return reply(await finish(rider,input.ticket,lease.lease,score,replay,live,duration));
    } catch(error) {
      return error.status===409 ? reply({message:error.message},409)
        : reply({message:'Race verification is unavailable. Retry your recording.'},503);
    }
  };
}
