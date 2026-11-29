import {shops,matchesIngredient} from './catalog.mjs';
import {ingredients} from './recipes.mjs';
import initial from './initial.mjs';

const HALF_DAY=12*3600000, MAX_SNAPSHOT=3*86400000;
const cities={moscow:'Москва',petersburg:'Санкт-Петербург'};
const stockCacheKey=(city,shop)=>'catalog-v3:'+city+':'+shop.key;
async function dbRead(env,key){
  if(!env.DB) return null;
  const row=await env.DB.prepare('SELECT checked_at, payload FROM catalog_snapshots WHERE cache_key = ?').bind(key).first();
  return row?{time:row.checked_at,data:JSON.parse(row.payload)}:null;
}
async function dbWrite(env,key,time,data){
  if(!env.DB) throw Error('Хранилище недоступно');
  const result=await env.DB.prepare('INSERT INTO catalog_snapshots(cache_key, checked_at, payload) VALUES (?, ?, ?) ON CONFLICT(cache_key) DO UPDATE SET checked_at=excluded.checked_at,payload=excluded.payload WHERE excluded.checked_at>=catalog_snapshots.checked_at')
    .bind(key,time,JSON.stringify(data)).run();
  if(result?.success===false) throw Error('Не удалось сохранить каталог');
}
async function readSnapshot(env,city,shop){
  const cached=await dbRead(env,stockCacheKey(city,shop));
  const bundled=initial[city]?.find(s=>s.shop.key===shop.key);
  const chosen=cached && cached.time>=(bundled?.checkedAt??0)?cached.data:bundled;
  return chosen&&{...chosen,byIngredient:Object.fromEntries(Object.entries(chosen.byIngredient).map(([key,items])=>[
    key,items.filter(p=>matchesIngredient(p.name,key)),
  ]))};
}
function networkKey(key){return ['market','hyper'].includes(key)?'lenta':key;}
function networkInfo(city,shop){
  return {key:networkKey(shop.key),title:networkKey(shop.key)==='lenta'?'Лента':shop.title,
    area:cities[city],provider:shop.provider??'lenta',label:shop.provider==='leaflet'?'Каталог акций · Прошопер':'Онлайн-каталог'};
}
function mergeProduct(map,p){
  const prev=map.get(p.id);
  if(!prev || p.price<prev.price) map.set(p.id,p);
}
async function catalog(env,city,withOffers=false){
  const networks=new Map();
  const snapshots=await Promise.all(shops[city].map(shop=>readSnapshot(env,city,shop)));
  for(const [i,shop] of shops[city].entries()){
    const info=networkInfo(city,shop);
    if(!networks.has(info.key)) networks.set(info.key,{shop:info,groups:{},all:new Map(),checkedAt:null});
    const n=networks.get(info.key),s=snapshots[i];
    if(!s || Date.now()-s.checkedAt>MAX_SNAPSHOT || (s.validUntil && Date.now()>=s.validUntil)) continue;
    n.checkedAt=n.checkedAt?Math.min(n.checkedAt,s.checkedAt):s.checkedAt;
    const expose=p=>({...p,shop:info.key,checkedAt:p.checkedAt??s.checkedAt,stock:null});
    for(const [k,items] of Object.entries(s.byIngredient)){
      n.groups[k]??=new Map();
      for(const item of items){
        const p=expose({...item,ingredient:k,category:ingredients[k].name});
        if(Date.now()-p.checkedAt>MAX_SNAPSHOT || (p.validUntil && Date.now()>=p.validUntil)) continue;
        mergeProduct(n.groups[k],p);if(withOffers) mergeProduct(n.all,p);
      }
    }
    if(withOffers) for(const item of s.offers??[]){
      const p=expose(item);
      if(Date.now()-p.checkedAt>MAX_SNAPSHOT || (p.validUntil && Date.now()>=p.validUntil)) continue;
      if(!n.all.has(p.id)) mergeProduct(n.all,p);
    }
  }
  const all=[...networks.values()];
  const sources=all.map(n=>({...n.shop,checkedAt:n.checkedAt,status:!n.checkedAt?'unavailable':Date.now()-n.checkedAt>HALF_DAY?'cached':'live'}));
  if(withOffers) return {sources,products:all.flatMap(n=>[...n.all.values()])};
  return {sources,catalog:all.filter(n=>n.checkedAt).map(n=>({shop:n.shop,checkedAt:n.checkedAt,byIngredient:Object.fromEntries(Object.entries(n.groups).map(([k,v])=>[k,[...v.values()]]))})),refreshKeys:[]};
}
function sourceStatus(shop,s){return {status:Date.now()-s.checkedAt>HALF_DAY?'cached':'live'};}
async function productFromCatalog(env,city,key,id){
  const data=await catalog(env,city,true);
  const p=data.products.find(p=>p.id===id && p.shop===networkKey(key));
  if(!p) return null;
  const merchant=data.sources.find(s=>s.key===p.shop);
  const spec=ingredients[p.ingredient];
  return {...p,merchant,priceStatus:sourceStatus(merchant,p).status,nutritionReference:p.unit==='шт'?null:spec?.nutrition??null};
}
export async function api(request, env={}){
  const url=new URL(request.url);
  if(!url.pathname.startsWith('/api/')) return null;
  const city=url.searchParams.get('city')??'moscow';
  if(!Object.hasOwn(shops,city)) return Response.json({error:'Неизвестный город'},{status:400});
  const key=url.searchParams.get('shop');
  if(url.pathname==='/api/catalog/import') return importSnapshot(request,env,city,key);
  if(request.method!=='GET') return Response.json({error:'Требуется GET'},{status:405});
  const result=data=>Response.json(data,{headers:{'Cache-Control':'no-store'}});
  if(url.pathname==='/api/catalog') return result(await catalog(env,city));
  if(url.pathname==='/api/base') return result(await catalog(env,city,true));
  if(url.pathname==='/api/sync/status'){
    const sources=await Promise.all(shops[city].map(async shop=>{
      const row=await dbRead(env,stockCacheKey(city,shop));
      return {key:shop.key,checkedAt:row?.time??null};
    }));
    return result({city,sources});
  }
  if(url.pathname==='/api/product'){
    const product=await productFromCatalog(env,city,key,Number(url.searchParams.get('id')));
    return product?result(product):Response.json({error:'Товар не найден'},{status:404});
  }
  if(url.pathname==='/api/nutrition'){
    const ids=new Set((url.searchParams.get('ids')??'').split(',').slice(0,16).map(Number));
    const data=await catalog(env,city);
    const group=data.catalog.find(s=>s.shop.key===networkKey(key));
    const records=Object.values(group?.byIngredient??{}).flat().filter(p=>ids.has(p.id)).map(p=>[p.id,p.nutrition??null]);
    return result(Object.fromEntries(records));
  }
  return Response.json({error:'Страница не найдена'},{status:404});
}

// Only the in-process collector can reach this route.
async function importSnapshot(request,env,city,key){
  if(request.method!=='POST') return Response.json({error:'Требуется POST'},{status:405});
  if(request.headers.get('X-Catalog-Import')!=='1' || !request.headers.get('Content-Type')?.startsWith('application/json')) return Response.json({error:'Формат запроса'},{status:415});
  const shop=shops[city].find(s=>s.key===key);
  if(!shop) return Response.json({error:'Источник неизвестен'},{status:400});
  const input=await request.text();
  if(input.length>1600000) return Response.json({error:'Слишком большой каталог'},{status:413});
  let s;
  try{s=JSON.parse(input);}catch{return Response.json({error:'Неверный JSON'},{status:400});}
  const now=Date.now();
  const allowed=p=>p && Number.isSafeInteger(p.id) && p.id>0 && Number.isSafeInteger(p.price) && p.price>0 &&
    typeof p.name==='string' && p.name.length>0 && p.name.length<650 && p.shop===shop.key &&
    [p.image,p.url].every(u=>!u || (typeof u==='string' && /^https:\/\//.test(u))) &&
    (!p.nutrition || (Array.isArray(p.nutrition) && p.nutrition.length===4 && p.nutrition.every(n=>Number.isFinite(n)&&n>=0))) &&
    (!p.checkedAt || Number.isSafeInteger(p.checkedAt) && p.checkedAt<=s.checkedAt);
  if(!s || !Number.isSafeInteger(s.checkedAt) || s.checkedAt>now+60000 || s.checkedAt<now-HALF_DAY ||
     s.shop?.key!==key || !s.byIngredient || typeof s.byIngredient!=='object' || Array.isArray(s.byIngredient) ||
     (s.offers!==undefined && (!Array.isArray(s.offers) || !s.offers.every(allowed))) ||
     !Object.entries(s.byIngredient).every(([k,items])=>Object.hasOwn(ingredients,k) && Array.isArray(items) && items.every(p=>allowed(p)&&
        Number.isFinite(p.size)&&p.size>0&&p.unit===(ingredients[k].unit??'г'))) ||
     !(Object.values(s.byIngredient).some(v=>v.length) || s.offers?.length) ||
     (shop.provider==='leaflet' && (!Number.isSafeInteger(s.validUntil) || s.validUntil<=now))) return Response.json({error:'Каталог не прошёл проверку'},{status:422});
  s.shop=shop;
  const cacheKey=stockCacheKey(city,shop);
  const previous=await readSnapshot(env,city,shop);
  if(previous && previous.checkedAt<s.checkedAt && shop.provider!=='leaflet'){
    // A failed search omits its key; a successful empty search deliberately clears it.
    for(const [k,items] of Object.entries(previous.byIngredient)) if(!(k in s.byIngredient)){
      s.byIngredient[k]=items.map(p=>({...p,checkedAt:p.checkedAt??previous.checkedAt})).filter(p=>now-p.checkedAt<MAX_SNAPSHOT);
    }
  }
  await dbWrite(env,cacheKey,s.checkedAt,s);
  const row=await dbRead(env,cacheKey);
  if(!row || row.time<s.checkedAt) return Response.json({error:'Не подтверждена запись'},{status:503});
  return Response.json({city,shop:key,checkedAt:row.time,count:row.data.offers?.length??Object.values(row.data.byIngredient).flat().length});
}
