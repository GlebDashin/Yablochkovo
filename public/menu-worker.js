import {buildPlans} from '/planner.mjs';
self.onmessage=e=>{
  try{self.postMessage({version:e.data.version,result:buildPlans(e.data.settings)});}
  catch(err){self.postMessage({version:e.data.version,error:String(err.message)});}
};
