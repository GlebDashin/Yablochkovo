import {buildStorePlans,findMacroAlternative} from '/shopping.mjs';
self.onmessage=e=>{
  try{
    const result=e.data.compareBudget?findMacroAlternative(e.data.settings,e.data.plan,e.data.minimum):buildStorePlans(e.data.settings);
    self.postMessage({version:e.data.version,result});
  }
  catch(err){self.postMessage({version:e.data.version,error:String(err.message)});}
};
