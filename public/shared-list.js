const status=document.getElementById('shared-list-status');
const root=document.getElementById('shared-list-items');
const token=location.hash.slice(1),key='yablochkovo-shared-'+token;

async function load(){
  if(!/^[a-zA-Z0-9_-]{32}$/.test(token)) throw Error('Откройте полную ссылку на список покупок.');
  const response=await fetch('/api/list/shared/'+token);
  if(!response.ok) throw Error('Срок действия ссылки истёк или список не найден.');
  const {items}=await response.json();
  let marked={};
  try{marked=JSON.parse(localStorage.getItem(key))??{};}catch{}
  const groups=new Map();
  items.forEach((item,index)=>{
    if(!groups.has(item.store)) groups.set(item.store,[]);
    groups.get(item.store).push({...item,index});
  });
  for(const [store,lines] of groups){
    const section=document.createElement('section'),heading=document.createElement('h2');
    heading.textContent=store||'Продукты';
    section.append(heading);
    for(const {name,quantity,checked,index} of lines){
      const row=document.createElement('label'),box=document.createElement('input');
      const product=document.createElement('span'),count=document.createElement('strong');
      box.type='checkbox';box.checked=marked[index]??checked;
      box.onchange=()=>{
        marked[index]=box.checked;
        try{localStorage.setItem(key,JSON.stringify(marked));}catch{}
      };
      product.textContent=name;count.textContent=quantity;
      row.append(box,product,count);section.append(row);
    }
    root.append(section);
  }
  status.textContent='Отмечайте купленные продукты. Галочки сохраняются в этом браузере.';
}
load().catch(err=>{status.textContent=err.message;});
