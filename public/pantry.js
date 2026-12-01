import {ingredients} from '../recipes.mjs';

const groups={
  'Фрукты и ягоды':['apple','banana','orange','berries'],
  'Овощи и грибы':['potato','carrot','tomato','cucumber','cabbage','onion','beet','broccoli','pepper','zucchini','mushroom'],
  'Молочные продукты':['milk','cottage','yogurt','sourcream','cheese'],
  'Мясо, рыба и яйца':['chicken','turkey','cod','tuna','eggs'],
  'Крупы, бобовые и макароны':['oats','rice','buckwheat','bulgur','couscous','lentils','beans','pasta'],
};
const gramsPerPiece={apple:150,banana:180,orange:180,potato:150,carrot:100,tomato:120,cucumber:120,
  cabbage:1000,onion:100,beet:150,pepper:160,zucchini:300,mushroom:20};
const limit=1_000_000;

export function inventoryQuantity(key,amount,unit){
  if(!Object.hasOwn(ingredients,key)) return 0;
  const nativeUnit=ingredients[key].unit??'г';
  const multiplier=unit===nativeUnit?1:unit==='шт'?gramsPerPiece[key]:null;
  const quantity=Math.round(amount*multiplier);
  return multiplier && Number.isFinite(quantity) && quantity>0 && quantity<=limit?quantity:0;
}

export function setupPantryDialog(dialog,apply){
  const form=dialog.querySelector('#inventory-form'),rows=dialog.querySelector('#inventory-rows');
  const fill=dialog.querySelector('#inventory-fill'),priority=dialog.querySelector('#inventory-priority');
  const format=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
  const fields=new Map();
  function populate(inventory){
    for(const [key,field] of fields){
      field.unit.value=ingredients[key].unit??'г';
      field.amount.value=inventory[key]??'';
      field.update();
    }
  }
  for(const [name,keys] of [...Object.entries(groups),['Остальное',Object.keys(ingredients).filter(key=>!Object.values(groups).some(keys=>keys.includes(key)))]]) {
    const section=document.createElement('details'),summary=document.createElement('summary');
    summary.textContent=name;section.append(summary);rows.append(section);
    for(const key of keys){
      const {name,unit:nativeUnit='г'}=ingredients[key];
      const row=document.createElement('div'),label=document.createElement('label');
      row.className='inventory-row';
      label.htmlFor='inventory-'+key;label.textContent=name;
      const amount=document.createElement('input');
      amount.id=label.htmlFor;amount.type='number';amount.min='0';amount.placeholder='0';
      const unit=document.createElement('select');
      unit.setAttribute('aria-label','Единица измерения — '+name);
      unit.add(new Option(nativeUnit,nativeUnit));
      if(gramsPerPiece[key]) unit.add(new Option('шт','шт'));
      else unit.disabled=true;
      const equivalent=document.createElement('output');
      equivalent.htmlFor=amount.id;
      function update(){
        const byPiece=Boolean(gramsPerPiece[key] && unit.value==='шт');
        amount.step=byPiece?'any':'1';amount.inputMode=byPiece?'decimal':'numeric';
        amount.max=String(byPiece?limit/gramsPerPiece[key]:limit);
        const quantity=inventoryQuantity(key,amount.valueAsNumber,unit.value);
        equivalent.value=byPiece?(quantity?'≈ '+format.format(quantity)+' г':'1 шт ≈ '+gramsPerPiece[key]+' г'):'';
      }
      amount.oninput=update;
      unit.onchange=()=>{
        const value=amount.valueAsNumber;
        if(value>0) amount.value=unit.value==='шт'?Math.round(value/gramsPerPiece[key]*100)/100:Math.round(value*gramsPerPiece[key]);
        update();
      };
      fields.set(key,{amount,unit,update});
      row.append(label,amount,unit,equivalent);section.append(row);
    }
  }
  form.onsubmit=e=>{
    e.preventDefault();
    const inventory={};
    for(const [key,field] of fields){
      const n=inventoryQuantity(key,field.amount.valueAsNumber,field.unit.value);
      if(n) inventory[key]=n;
    }
    dialog.close();
    apply(inventory,priority.checked);
  };
  return (inventory,usePantry,estimated)=>{
    populate(inventory);
    priority.checked=usePantry;
    fill.hidden=!estimated || !Object.keys(estimated).length;
    fill.onclick=()=>{
      populate(estimated);
      for(const section of rows.children) section.open=Boolean(section.querySelector('input:not(:placeholder-shown)'));
    };
    for(const [i,section] of [...rows.children].entries()) section.open=i===0 || Boolean(section.querySelector('input:not(:placeholder-shown)'));
    dialog.showModal();
  };
}
