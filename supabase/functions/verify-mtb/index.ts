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

async function rpc(fields: Record<string, unknown>, live: boolean, archive = false) {
  if(!base || !serviceRole) throw Error('Missing race service configuration');
  const response=await fetch(base+'/rest/v1/rpc/'+(archive?'arcade_v84_mtb_finish':live?'arcade_v83_mtb_verify':'arcade_v82_mtb_verify'),{method:'POST',headers:{
    apikey:serviceRole,Authorization:'Bearer '+serviceRole,'Content-Type':'application/json'
  },body:JSON.stringify(fields)});
  const result=await response.json();
  if(!response.ok) {
    if(archive && result.code==='PGRST202') {
      const {replay: _replay,...legacy}=fields;
      return rpc({action:'finish',...legacy},true);
    }
    if(result.code==='P0001') throw Object.assign(Error(result.message),{status:409});
    throw Error('Race database unavailable');
  }
  return result;
}

Deno.serve(mtbVerificationHandler({
  identify,
  claim:(rider: string,ticket: string,live: boolean)=>rpc({action:'claim',rider,ticket},live),
  finish:(rider: string,ticket: string,verification: string,elapsed_ms: number,replay: unknown,live: boolean,duration_ms: number|null)=>
    live?rpc({rider,ticket,verification,elapsed_ms,duration_ms,replay},true,true):
      rpc({action:'finish',rider,ticket,verification,elapsed_ms,replay},false)
}));
