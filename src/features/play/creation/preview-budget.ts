import type {CreationCompileContext,CreationCompileResult,CreationPlan,CreationResourceQuote} from './compiler';
import type {CreationDefinition,CreationResourceBudget} from './types';
import {groundCreationCompileContext} from './ground-placement';

// A full compiler page has 2,730 vertices, each with XYZ positions and
// normals. Bound the actual clone size instead of counting scalar entries.
export function smallPlacement(plan:CreationPlan) {
  return plan.chunks.length<=2 && plan.nodeWork.length<=24 &&
    plan.chunks.reduce((n,c)=>n+c.positions.byteLength+c.normals.byteLength,0)<=128*1024;
}

/** Empty text remains editable; only finite, nonnegative integer allocations commit. */
export function editCreationBudget(text:string,owned:number):{text:string;amount:number}|null {
 if(text==='')return {text:'',amount:0};
 if(!/^\d+$/.test(text))return null;
 const value=Number(text);if(!Number.isSafeInteger(value))return null;
 const amount=Math.min(value,Math.max(0,Math.floor(owned)));
 return {text:String(amount),amount};
}
export function creationQuote(result:CreationCompileResult):CreationResourceQuote|undefined {
 return result.status==='ready'?{definitionDigest:result.plan.definitionDigest,requiredResources:result.plan.requiredResources,requiredWork:result.plan.requiredWork}:result.quote;
}
/** Compile with the real owned ceiling, then bind the final plan to its exact
 * automatic allocation. Manual ceilings are never increased. No draft changes. */
export async function compileCreationPreview(input:{definition:CreationDefinition;context:CreationCompileContext;owned:CreationResourceBudget;mode:'automatic'|'manual';current:()=>boolean;bindAutomaticBudget?:boolean;compile:(definition:CreationDefinition,context:CreationCompileContext,options:{bindAutomaticBudget:boolean})=>Promise<CreationCompileResult>}):Promise<{result:CreationCompileResult;budget:CreationResourceBudget}|null> {
 const context=groundCreationCompileContext(input.definition,input.context,'surface-preview');
 const budget=input.mode==='automatic'?input.owned:Object.fromEntries(Object.entries(input.context.budget).map(([kind,amount])=>[kind,Math.min(amount,input.owned[kind]||0)]));
 const bindAutomaticBudget=input.mode==='automatic'&&input.bindAutomaticBudget===true;
 let result=await input.compile(input.definition,{...context,budget},{bindAutomaticBudget});if(!input.current())return null;
 const quote=creationQuote(result);
 if(input.mode==='manual'||!quote)return {result,budget};
 const allocated=Object.fromEntries(Object.entries(quote.requiredResources).map(([kind,amount])=>[kind,Math.min(amount,input.owned[kind]||0)]));
 if(!bindAutomaticBudget&&result.status==='ready'&&JSON.stringify(budget)!==JSON.stringify(allocated)){
  result=await input.compile(input.definition,{...context,budget:allocated},{bindAutomaticBudget:false});if(!input.current())return null;
 }
 return {result,budget:allocated};
}
