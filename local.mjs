import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {api,createLentaCart,createVkusCart} from './server.mjs';
import {db,DB} from './storage.mjs';
import {invent,localModel} from './ollama.mjs';

const root=fileURLToPath(new URL('./',import.meta.url));
const portFlag=process.argv.indexOf('--port');
const port=Number(portFlag<0?(process.env.PORT??3000):process.argv[portFlag+1]),origin='http://127.0.0.1:'+port;
db.exec('CREATE TABLE IF NOT EXISTS chef_recipes(id TEXT PRIMARY KEY,payload TEXT NOT NULL)');
let sync=null,activeChef=false,lastResult=null;
function refresh(force=false){
  if(sync) return;
  sync=spawn(process.execPath,['sync.mjs',...(force?['--force']:[])],{cwd:root,stdio:'inherit'});
  sync.once('exit',code=>{lastResult={ok:code===0,finished:Date.now()};sync=null;});
  sync.once('error',err=>{lastResult={ok:false,finished:Date.now()};sync=null;console.error(err.message);});
}
const publicFiles=['index.html','base.html','product.html','base.js','app.js','product.js','styles.css','menu-worker.js','apple.png','bowl.jpg','meal-photos.jpg','dish-photos.js','meal-batches.jpg','meal-recipes.jpg','meal-ingredients.jpg'];
const assets=new Map(publicFiles.map(name=>['/'+name,'public/'+name]));
for(const file of ['recipes.mjs','chef.mjs','planner.mjs','batch.mjs']) assets.set('/'+file,file);
for(const [route,file] of [['/','index.html'],['/planner','index.html'],['/base','base.html'],['/product','product.html']]) assets.set(route,'public/'+file);
const mimes={html:'text/html; charset=utf-8',js:'application/javascript',mjs:'application/javascript',css:'text/css',jpg:'image/jpeg',png:'image/png'};
const quick=await readFile(new URL('./public/quick.js',import.meta.url),'utf8');
async function serve(req){
  if(!['127.0.0.1:'+port,'localhost:'+port].includes(req.headers.host)) return new Response(null,{status:403});
  const url=new URL(req.url,origin),path=url.pathname;
  if(req.method==='POST'){
    if(req.headers.origin!=='http://'+req.headers.host||!req.headers['content-type']?.startsWith('application/json')) return new Response(null,{status:403});
    if(path==='/api/cart/lenta' || path==='/api/cart/vkus'){
      try{
        let input='';
        for await(const chunk of req){input+=chunk;if(input.length>14000) return new Response(null,{status:413});}
        const {city,items}=JSON.parse(input);
        const createCart=path.endsWith('/vkus')?createVkusCart:createLentaCart;
        return Response.json({url:await createCart({DB},city,items)});
      }catch(err){return Response.json({error:err.message},{status:422});}
    }
    if(path==='/api/local/sync'){refresh(true);return Response.json({updating:true});}
    if(path==='/api/chef'){
      if(activeChef) return Response.json({error:'Повар уже готовит рецепт.'},{status:409});
      activeChef=true;
      try{
        let input='';for await(const chunk of req){input+=chunk;if(input.length>12000)return new Response(null,{status:413});}
        const recipe=await invent(JSON.parse(input));
        db.prepare('INSERT OR IGNORE INTO chef_recipes VALUES (?,?)').run(recipe.id,JSON.stringify(recipe));
        return Response.json(recipe);
      }catch(err){return Response.json({error:err.message},{status:422});}finally{activeChef=false;}
    }
    return new Response(null,{status:405});
  }
  if(req.method!=='GET') return new Response(null,{status:405});
  if(path==='/api/local/status') return Response.json({updating:!!sync,lastResult});
  if(path==='/api/chef/recipes') return Response.json(db.prepare('SELECT payload FROM chef_recipes ORDER BY rowid').all().map(r=>JSON.parse(r.payload)));
  if(path==='/api/chef/model') return Response.json({model:await localModel().catch(()=>null)});
  const routed=await api(new Request(url),{DB});
  if(routed) return routed;
  const file=assets.get(path);
  if(!file) return new Response(null,{status:404});
  let data=await readFile(new URL(file,import.meta.url));
  if(['/base.js','/app.js'].includes(path)) data=quick+'\n'+data.toString();
  return new Response(data,{headers:{'Content-Type':mimes[file.split('.').pop()],'Cache-Control':'no-cache'}});
}
const server=createServer(async(req,res)=>{
  try{const r=await serve(req);res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));}
  catch(err){console.error(err.message);res.writeHead(500);res.end('Ошибка локального приложения');}
});
server.on('error',err=>{console.error(err.code==='EADDRINUSE'?'Порт занят. Откройте '+origin+' или задайте другой PORT.':err.message);process.exitCode=1;});
let timer;
server.listen(port,'127.0.0.1',()=>{
  console.log('Яблочково · '+origin+' · Ctrl+C для остановки');
  refresh();timer=setInterval(()=>refresh(),15*60000);
  if(process.argv.includes('--open')){
    const command=process.platform==='win32'?['rundll32',['url.dll,FileProtocolHandler',origin]]:process.platform==='darwin'?['open',[origin]]:['xdg-open',[origin]];
    const launcher=spawn(command[0],command[1],{stdio:'ignore',detached:true});launcher.on('error',()=>console.log(origin));launcher.unref();
  }
});
function stop(){clearInterval(timer);sync?.kill();server.close();server.closeAllConnections();}
process.once('SIGINT',stop);process.once('SIGTERM',stop);
