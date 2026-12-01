import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewOrder} from '../order.mjs';
import {menuCart} from '../server.mjs';

const requested=[1,2,3].map(id=>({p:{id,name:'Продукт '+id},quantity:2}));
const input={action:'check',cityName:'Москва',address:'Тестовая, 1'};
function lenta(stocks){
  const transfers=[];
  const connect=async()=>async(name,args)=>{
    if(name==='storefront_resolve_store') return {addressUsed:args.address,hubs:Object.keys(stocks).map(key=>({aliasId:Number(key),format:'super',address:'Тестовый магазин '+key}))};
    if(name==='storefront_product_details'){
      const {id,storeId}=args,stock=stocks[storeId][id-1];
      if(stock===undefined) throw Error('timeout');
      return {storeId,channel:'lo',item:{id,stock,price:25,priceRegular:30,priceType:'card'}};
    }
    assert.equal(name,'storefront_cart_link_create');
    transfers.push(args.items);
    return {link:'https://lenta.com/?share_id=fixture'};
  };
  return {connect,transfers};
}

test('Остатки отдельных точек не складываются. Частичный заказ требует явного выбора',async()=>{
  const options=lenta({11:[2,1,undefined],12:[0,0,2]});
  const run=patch=>reviewOrder('lenta',requested,{...input,...patch},options);
  const r=await run({});
  assert.deepEqual(r.rows.map(x=>x.status),['ready','short','unknown']);
  assert.equal(r.rows[1].available,1);
  assert.equal(r.hubId,11);assert.equal(r.total,6000);
  assert.equal((await run({card:true})).total,5000);
  const create={action:'create',revision:r.revision,hubId:r.hubId};
  assert.equal((await run(create)).url,undefined);
  const partial=await run({...create,partial:true});
  assert.ok(partial.url);assert.deepEqual(options.transfers,[[{id:1,quantity:2}]]);
});

test('Полная точка предпочтительнее. Изменение остатка перед передачей требует нового подтверждения',async()=>{
  const stocks={11:[2,1,1],12:[2,2,2]},options=lenta(stocks);
  const run=patch=>reviewOrder('lenta',requested,{...input,...patch},options);
  const r=await run({});assert.equal(r.hubId,12);
  stocks[12][0]=0;
  const second=await run({action:'create',revision:r.revision,hubId:r.hubId,partial:true});
  assert.equal(second.changed,true);assert.equal(second.url,undefined);
  assert.equal(second.rows[0].status,'absent');assert.deepEqual(options.transfers,[]);
});

test('ВкусВилл без входа показывает неизвестный остаток и передаёт список только для ручной проверки',async()=>{
  let calls=0;
  const connect=async()=>async(name,args)=>{
    calls++;assert.equal(name,'vkusvill_cart_link_create');assert.equal(args.products.length,3);
    return {link:'https://vkusvill.ru/mobile?basket&share=test'};
  };
  const run=patch=>reviewOrder('vkus',requested,{...input,...patch},{connect,canLogin:true});
  const r=await run({});assert.ok(r.manual && r.canLogin);
  assert(r.rows.every(x=>x.status==='unknown'));
  assert.equal((await run({action:'create',partial:true,revision:r.revision})).url,undefined);
  assert.equal(calls,0);
  assert.ok((await run({action:'handoff',revision:r.revision})).url);
  assert.equal(calls,1);
});

test('ВкусВилл без входа ищет замену в каталоге и передаёт новую фасовку по кнопке',async()=>{
  const original={ingredient:'oats',needed:820,quantity:2,p:{id:1,name:'Хлопья овсяные 500 г',unit:'г',size:500}};
  const missing={ingredient:'carrot',needed:500,quantity:500,p:{id:null,name:'Морковь'},missingFromCatalog:true};
  const transfers=[];
  const run=patch=>reviewOrder('vkus',[original,missing],{...input,...patch},{connect:async(endpoint,token)=>{
    assert.equal(token,undefined);
    return async(name,args)=>{
      if(name==='vkusvill_products_search') return {items:[]};
      if(name==='vkusvill_product_analogs') return {products:[{id:2,name:'Хлопья овсяные 400 г'}]};
      if(name==='vkusvill_cart_link_create'){
        transfers.push(args.products);
        return {link:'https://vkusvill.ru/mobile?basket&share=test'};
      }
      assert.equal(name,'vkusvill_product_details');
      return {id:2,name:'Хлопья овсяные 400 г',unit:'шт',weight:{value:.4,unit:'кг'},price:{current:60,currency:'RUB'}};
    };
  }});
  const first=await run({});
  assert.equal(first.canReplace,true);
  const replacement=await run({action:'replace',ingredient:'oats',revision:first.revision});
  assert.deepEqual(replacement.replacements,{oats:2});
  assert.equal(replacement.rows[0].status,'estimate');
  assert.equal(replacement.rows[0].orderQuantity,3);
  assert.equal(replacement.estimateTotal,18000);
  assert.equal(replacement.total,0);
  const selection={replacements:replacement.replacements,revision:replacement.revision};
  assert.equal((await run({...selection,action:'create',partial:true})).url,undefined);
  assert.equal((await run({...selection,action:'handoff'})).url,undefined);
  assert.ok((await run({...selection,action:'handoff',partial:true})).url);
  assert.deepEqual(transfers,[[{id:2,q:3}]]);
});

test('Без числового остатка и при несовпадении магазина или артикула подтверждения нет',async()=>{
  const options=lenta({11:[null,null,null]});
  const connect=async()=>{
    const client=await options.connect();
    return async(name,args)=>{
      const data=await client(name,args);
      if(data.item && args.id===2) Object.assign(data,{storeId:12,item:{id:2,price:30,stock:9}});
      if(data.item && args.id===3) Object.assign(data.item,{id:333,stock:3});
      return data;
    };
  };
  const r=await reviewOrder('lenta',requested,input,{connect});
  assert(r.rows.every(x=>x.status==='unknown'));
});

test('Пропавший из каталога артикул остаётся видимым и не попадает в ссылку ВкусВилла',async()=>{
  const rows=[{...requested[0],missingFromCatalog:true}];
  const r=await reviewOrder('vkus',rows,input);
  assert.equal(r.rows[0].name,rows[0].p.name);assert.equal(r.rows[0].status,'unknown');
  assert.equal(r.manual,false);
});

test('Для новой фасовки пересчитывается число упаковок, для развеса учитывается доступный шаг',async()=>{
  const lines=[
    {p:{id:1,name:'Хлопья',size:500,unit:'г'},needed:900,quantity:2},
    {p:{id:2,name:'Яблоки',isWeight:true},quantity:950},
  ];
  const connect=async()=>async(name,{id})=>{
    if(name==='storefront_resolve_store') return {addressUsed:input.address,hubs:[{aliasId:1,address:'Магазин',format:'hyper'}]};
    const item=id===1?{id,package:'400 г',price:50,stock:2}:{id,isWeight:true,weightGrams:250,price:30,stock:3,saleLimit:{min:2,step:2,max:6}};
    return {item,storeId:1,channel:'lo'};
  };
  const r=await reviewOrder('lenta',lines,input,{connect});
  assert.deepEqual(r.rows.map(x=>[x.status,x.requested,x.available]),[['short',3,2],['short',950,500]]);
});

test('Лента заменяет отсутствующий товар аналогом и перепроверяет фасовку перед ссылкой',async()=>{
  const rows=[{p:{id:1,name:'Хлопья овсяные 500 г',size:500,unit:'г'},ingredient:'oats',needed:900,quantity:2}];
  const transfers=[];
  let stock=4;
  const options={connect:async()=>async(name,args)=>{
    if(name==='storefront_resolve_store') return {addressUsed:args.address,hubs:[{aliasId:11,format:'super'},{aliasId:12,format:'hyper'}]};
    if(name==='storefront_products_search'){
      assert.equal(args.storeId,11);
      return {storeId:11,items:[{id:2,name:'Хлопья овсяные 400 г'},{id:3,name:'Овсяные хлопья 500 г'}]};
    }
    if(name==='storefront_cart_link_create'){
      transfers.push(args.items);
      return {link:'https://lenta.com/?share_id=replaced'};
    }
    assert.equal(name,'storefront_product_details');
    assert.equal(args.storeId,11);
    const item=args.id===1?{id:1,name:rows[0].p.name,price:45,stock:0}:
      args.id===2?{id:2,name:'Хлопья овсяные 400 г',package:'400 г',price:39,stock}:
      {id:3,name:'Печенье овсяное 500 г',package:'500 г',price:30,stock:10};
    return {item,storeId:11,channel:'lo'};
  }};
  const replace=await reviewOrder('lenta',rows,{...input,action:'replace',hubId:11,ingredient:'oats'},options);
  assert.deepEqual(replace.replacements,{oats:2});
  assert.equal(replace.rows[0].replaced,rows[0].p.name);
  assert.equal(replace.rows[0].packSize,400);
  assert.equal(replace.rows[0].orderQuantity,3);
  assert.equal(replace.total,11700);
  assert.deepEqual(transfers,[]);
  const create={...input,action:'create',hubId:11,replacements:replace.replacements,revision:replace.revision};
  assert.match((await reviewOrder('lenta',rows,create,options)).url,/share_id=replaced/);
  assert.deepEqual(transfers,[[{id:2,quantity:3}]]);
  stock=2;
  const changed=await reviewOrder('lenta',rows,create,options);
  assert.equal(changed.changed,true);
  assert.equal(changed.url,undefined);
  assert.equal(changed.rows[0].status,'short');
  assert.equal(transfers.length,1);
});

test('ВкусВилл ищет подтверждённые аналоги и ингредиенты без сохранённого артикула',async()=>{
  let cart;
  const options={accessToken:'fixture-token',connect:async(endpoint,token)=>{
    assert.equal(token,'fixture-token');
    return async(name,args)=>{
      if(name==='vkusvill_products_search') return {items:args.q.includes('морковь')?[{id:9,name:'Морковь мытая'}]:[]};
      if(name==='vkusvill_product_analogs'){
        assert.equal(args.id,1);
        return {products:[{id:2,name:'Хлопья овсяные, 400 г'}]};
      }
      if(name==='vkusvill_cart_link_create'){
        cart=args.products;
        return {link:'https://vkusvill.ru/mobile?basket&share=replaced'};
      }
      assert.equal(name,'vkusvill_product_details');
      const {id}=args;
      if(id===9) return {id,name:'Морковь мытая',unit:'кг',price:{current:90,currency:'RUB'},available_quantity:2};
      return {id,name:'Хлопья овсяные, 400&nbsp;г',unit:'шт',weight:{value:.4,unit:'кг'},
        available_quantity:id===1?0:4,price:{current:65,currency:'RUB'}};
    };
  }};
  const items=[
    {id:1,name:'Хлопья овсяные',ingredient:'oats',needed:810,quantity:2},
    {id:null,ingredient:'carrot',needed:515,quantity:515},
  ];
  const shop={key:'vkus',id:1,provider:'vkus'};
  const now=Date.now();
  const offer={id:1,name:'Хлопья овсяные 500 г',size:500,unit:'г',price:8000,shop:'vkus'};
  const snapshot={shop,checkedAt:now,byIngredient:{oats:[offer]}};
  const DB={prepare(){return {bind(key){return {first(){return key.endsWith(':vkus')?{checked_at:now,payload:JSON.stringify(snapshot)}:null;}};}};}};
  const run=patch=>menuCart({DB},'vkus',{city:'moscow',items,...patch},options);
  const first=await run({action:'check'});
  assert.deepEqual(first.rows.map(row=>row.status),['absent','unknown']);
  const replaced=await run({action:'replace',revision:first.revision});
  assert.deepEqual(replaced.replacements,{oats:2,carrot:9});
  assert.deepEqual(replaced.rows.map(row=>[row.name,row.orderQuantity,row.bought]),[
    ['Хлопья овсяные, 400 г',3,3],['Морковь мытая',.52,520],
  ]);
  assert.equal(replaced.total,24180);
  assert.match((await run({action:'create',replacements:replaced.replacements,revision:replaced.revision})).url,/share=replaced/);
  assert.deepEqual(cart,[{id:2,q:3},{id:9,q:.52}]);
});

test('Вход ВкусВилла привязан к браузеру, к адресу возврата и к одноразовому PKCE',async t=>{
  const {createHash}=await import('node:crypto');
  const {createVkusAuth}=await import('../vkus-login.mjs');
  const {login:vkusLogin,token:vkusToken}=createVkusAuth({mode:'personal',clientId:'fixture',clientSecret:'fixture'});
  const origin='http://127.0.0.1:3000',anonymous={headers:{}};
  const start=await vkusLogin(anonymous,new URL('/api/vkus/login',origin),origin);
  const redirect=new URL(start.headers.get('Location')),params=redirect.searchParams;
  assert.equal(params.get('scope'),'catalog.search');
  const cb=new URL(params.get('redirect_uri'));cb.searchParams.set('code','sample');cb.searchParams.set('state',params.get('state'));
  const cookie=start.headers.get('Set-Cookie').split(';')[0],buyer={headers:{cookie}};
  assert.equal((await vkusLogin(anonymous,cb,origin)).status,400);
  assert.equal((await vkusLogin(buyer,cb,'http://localhost:3000')).status,503);
  t.mock.method(globalThis,'fetch',async(url,{body})=>{
    assert.equal(url,'https://oauth.vkusvill.ru/oauth2/token');
    assert.equal(body.get('client_id'),'fixture');
    assert.equal(body.get('client_secret'),'fixture');
    assert.equal(createHash('sha256').update(body.get('code_verifier')).digest('base64url'),params.get('code_challenge'));
    return Response.json({access_token:'test-user-only',expires_in:1000});
  });
  assert.equal((await vkusLogin(buyer,cb,origin)).status,200);
  assert.equal(vkusToken(buyer,origin),'test-user-only');assert.equal(vkusToken(anonymous,origin),undefined);
  assert.equal(vkusToken(buyer,'http://localhost:3000'),undefined);
  assert.equal((await vkusLogin(buyer,cb,origin)).status,400);
});

test('Личные ключи не включают общий вход, публичный список работает без OAuth',async()=>{
  const {createVkusAuth}=await import('../vkus-login.mjs');
  const keys={clientId:'fixture',clientSecret:'fixture'};
  const origin='https://menu.example';
  const disabled=createVkusAuth(keys);
  assert.equal(disabled.available('http://127.0.0.1:3000'),false);
  assert.equal((await disabled.login({headers:{}},new URL('/api/vkus/login',origin),origin)).status,503);
  const personal=createVkusAuth({...keys,mode:'personal'});
  assert.equal(personal.available('http://127.0.0.1:3000'),true);
  assert.equal(personal.available(origin),false);
  assert.equal(personal.available('http://192.168.1.10:3000'),false);
  assert.equal(createVkusAuth({...keys,mode:'personal',redirectUri:origin+'/api/vkus/callback'}).available(origin),false);
  let transfers=0;
  const options={connect:async(endpoint,token)=>{
    assert.equal(token,undefined);
    return async name=>{assert.equal(name,'vkusvill_cart_link_create');transfers++;return {link:'https://vkusvill.ru/mobile?basket&share=public'};};
  }};
  const review=await reviewOrder('vkus',requested,input,options);
  assert.equal(review.canLogin,false);assert.equal(review.manual,true);
  const cart=await reviewOrder('vkus',requested,{...input,action:'handoff',revision:review.revision},options);
  assert.equal(cart.url,'https://vkusvill.ru/mobile?basket&share=public');assert.equal(transfers,1);
});

test('Общий OAuth хранит токены разных покупателей в отдельных сессиях',async t=>{
  const {createVkusAuth}=await import('../vkus-login.mjs');
  const origin='https://menu.example';
  const auth=createVkusAuth({mode:'multiuser',clientId:'approved-client',clientSecret:'fixture',redirectUri:origin+'/api/vkus/callback'});
  assert.equal(auth.available(origin),true);
  t.mock.method(globalThis,'fetch',async(url,{body,headers})=>{
    assert.equal(headers?.Authorization,undefined);
    assert.equal(body.get('client_id'),'approved-client');
    return Response.json({access_token:'token-'+body.get('code'),expires_in:1000});
  });
  const buyers=[];
  for(const name of ['alice','bob']){
    const start=await auth.login({headers:{}},new URL('/api/vkus/login',origin),origin);
    assert.match(start.headers.get('Set-Cookie'),/; Secure/);
    const buyer={headers:{cookie:start.headers.get('Set-Cookie').split(';')[0]}};
    const cb=new URL('/api/vkus/callback',origin);
    cb.searchParams.set('state',new URL(start.headers.get('Location')).searchParams.get('state'));
    cb.searchParams.set('code',name);
    assert.equal((await auth.login(buyer,cb,origin)).status,200);
    buyers.push(buyer);
  }
  assert.equal(auth.token(buyers[0],origin),'token-alice');
  assert.equal(auth.token(buyers[1],origin),'token-bob');
  assert.equal(auth.token({headers:{}},origin),undefined);
});
