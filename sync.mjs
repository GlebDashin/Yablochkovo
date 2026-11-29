import {shops,lookupShop,lookupProduct,openMcp} from './catalog.mjs';
import {api} from './server.mjs';
import {DB} from './storage.mjs';
async function dispatch(path,body){
  const req=new Request('http://localhost'+path,body?{method:'POST',headers:{'Content-Type':'application/json','X-Catalog-Import':'1'},body:JSON.stringify(body)}:{});
  const res=await api(req,{DB});
  if(!res.ok) throw Error('SQLite: '+res.status);
  return res.json();
}
async function enrich(snap,client){
  if(!client && snap.shop.provider!=='fix') return;
  const products=[...new Set(Object.values(snap.byIngredient).map(group=>group[0]).filter(Boolean))];
  let index=0,failed=0;
  async function lane(){
    while(index<products.length && failed<4){
      const p=products[index++];
      try{
        const info=await lookupProduct(snap.shop,p.id,client);
        if(info.nutrition) p.nutrition=info.nutrition;
        if(info.nutritionBasis) p.nutritionBasis=info.nutritionBasis;
      }catch{failed++;}
    }
  }
  await Promise.all([lane(),lane(),lane()]);
}
let session;
const client=()=>session??=openMcp().catch(()=>null);
const selected=process.argv.filter(v=>v.startsWith('--source=')).map(v=>v.slice(9));
const queue=[];
for(const [city,list] of Object.entries(shops)){
  const status=await dispatch('/api/sync/status?city='+city);
  for(const shop of list){
    if(selected.length&&!selected.includes(shop.key)) continue;
    const last=status.sources.find(s=>s.key===shop.key)?.checkedAt;
    if(last && Date.now()-last<12*3600000 && !process.argv.includes('--force')) continue;
    queue.push({city,shop});
  }
}
async function run(){
  while(queue.length){
    const {city,shop}=queue.shift();
    try{
      const mcp=shop.provider?null:await client();
      const snap=await lookupShop(shop,mcp);
      if(!shop.provider || shop.provider==='fix') await enrich(snap,mcp);
      const saved=await dispatch('/api/catalog/import?'+new URLSearchParams({city,shop:shop.key}),snap);
      if(saved.checkedAt<snap.checkedAt || !(saved.count>0)) throw Error('Запись не подтверждена');
      console.log(city,shop.key,saved.count,new Date(saved.checkedAt).toISOString());
    }catch(e){console.error(city,shop.key,e.message);process.exitCode=1;}
  }
}
await Promise.all([run(),run(),run()]);
