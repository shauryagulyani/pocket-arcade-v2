import { mtbVerificationHandler } from './handler.mjs';

const base=Deno.env.get('SUPABASE_URL');
const publicKey=Deno.env.get('SUPABASE_ANON_KEY');
const serviceRole=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

async function identify(authorization: string) {
  if(!base || !publicKey) throw Error('Missing Auth configuration');
  const response=await fetch(base+'/auth/v1/user',{headers:{apikey:publicKey,Authorization:authorization}});
  if(response.status===401 || response.status===403) return null;
  if(!response.ok) throw Error('Auth unavailable');
  return (await response.json()).id;
}

async function rpc(fields: Record<string, unknown>) {
  if(!base || !serviceRole) throw Error('Missing race service configuration');
  const response=await fetch(base+'/rest/v1/rpc/arcade_v82_mtb_verify',{method:'POST',headers:{
    apikey:serviceRole,Authorization:'Bearer '+serviceRole,'Content-Type':'application/json'
  },body:JSON.stringify(fields)});
  const result=await response.json();
  if(!response.ok) {
    if(result.code==='P0001') throw Object.assign(Error(result.message),{status:409});
    throw Error('Race database unavailable');
  }
  return result;
}

Deno.serve(mtbVerificationHandler({
  identify,
  claim:(rider: string,ticket: string)=>rpc({action:'claim',rider,ticket}),
  finish:(rider: string,ticket: string,verification: string,elapsed_ms: number,replay: unknown)=>
    rpc({action:'finish',rider,ticket,verification,elapsed_ms,replay})
}));
