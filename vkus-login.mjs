import {createHash,randomBytes} from 'node:crypto';

const nonce=()=>randomBytes(32).toString('base64url');
const sessionCookie='orchard_vkus';
const noCache={'Cache-Control':'no-store','Referrer-Policy':'no-referrer'};
const callback='/api/vkus/callback';
export function createVkusAuth({mode='disabled',clientId,clientSecret,redirectUri='http://127.0.0.1:3000/api/vkus/callback'}={}){
const sessions=new Map();
function available(origin){
  if(!clientId || !clientSecret || !['personal','multiuser'].includes(mode)) return false;
  try{
    const url=new URL(redirectUri);
    if(url.href!==origin+callback || !['http:','https:'].includes(url.protocol)) return false;
    return mode==='multiuser' || ['127.0.0.1','localhost','[::1]'].includes(url.hostname);
  }catch{return false;}
}

function session(req){
  const cookie=req.headers.cookie?.split(/;\s*/).find(c=>c.startsWith(sessionCookie+'='));
  const key=cookie?.slice(sessionCookie.length+1),s=sessions.get(key);
  if(s && s.until>Date.now()) return s;
  sessions.delete(key);
}
function token(req,origin){
  if(!available(origin)) return;
  const s=session(req);
  if(s?.redirect===origin+callback) return s.token;
}

async function login(req,url,origin){
  if(!available(origin)) return new Response('Передайте список в корзину ВкусВилла и войдите на сайте магазина.',{status:503,headers:{...noCache,'Content-Type':'text/plain; charset=utf-8'}});
  const redirect=origin+callback;
  if(url.pathname==='/api/vkus/login'){
    for(const [key,s] of sessions) if(s.until<=Date.now()) sessions.delete(key);
    const key=nonce(),state=nonce(),verifier=nonce();
    const auth=new URL('https://oauth.vkusvill.ru/oauth2/auth');
    auth.search=new URLSearchParams({response_type:'code',client_id:clientId,redirect_uri:redirect,
      scope:'catalog.search',state,code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url')});
    sessions.set(key,{state,verifier,redirect,until:Date.now()+10*60000});
    return new Response(null,{status:303,headers:{...noCache,Location:auth.href,'Set-Cookie':sessionCookie+'='+key+'; Path=/; HttpOnly; SameSite=Lax'+(origin.startsWith('https:')?'; Secure':'')}});
  }
  const s=session(req),code=url.searchParams.get('code');
  if(!code || !s?.verifier || s.redirect!==redirect || url.searchParams.get('state')!==s.state){
    return new Response('Вход не подтверждён. Вернитесь к меню и попробуйте снова.',{status:400,headers:noCache});
  }
  const verifier=s.verifier;
  delete s.verifier;delete s.state;
  try{
    const response=await fetch('https://oauth.vkusvill.ru/oauth2/token',{method:'POST',signal:AbortSignal.timeout(10000),
      body:new URLSearchParams({grant_type:'authorization_code',code,code_verifier:verifier,redirect_uri:redirect,
        client_id:clientId,client_secret:clientSecret})});
    const data=await response.json();
    if(!response.ok || !data.access_token || !(data.expires_in>0)) throw Error();
    s.token=data.access_token;s.until=Date.now()+Math.min(data.expires_in,86400)*1000;
    return new Response('ВкусВилл подключён. Вернитесь во вкладку с меню и нажмите «Проверить наличие».',{headers:{...noCache,'Content-Type':'text/plain; charset=utf-8'}});
  }catch{return new Response('Не удалось подключить ВкусВилл. Повторите вход со страницы меню.',{status:502,headers:noCache});}
}
return {available,token,login};
}

const auth=createVkusAuth({mode:process.env.VKUS_AUTH_MODE,clientId:process.env.VKUS_CLIENT_ID,
  clientSecret:process.env.VKUS_CLIENT_SECRET,redirectUri:process.env.VKUS_REDIRECT_URI});
export const vkusLoginAvailable=auth.available,vkusToken=auth.token,vkusLogin=auth.login;
