// Shared default suggestion rules, not an automatic publication policy.
export const defaultPolicy=Object.freeze({watchDays:7,discountRules:Object.freeze([Object.freeze({days:1,percent:50}),Object.freeze({days:2,percent:30})])});
export function validateExpiryPolicy(policy){
 if(!Number.isSafeInteger(policy.watchDays)||policy.watchDays<0||!Array.isArray(policy.discountRules)||policy.discountRules.some(r=>!Number.isSafeInteger(r.days)||r.days<0||!Number.isInteger(r.percent)||r.percent<1||r.percent>100))throw Error("INVALID_POLICY");
}
export function expiryDiscountSuggestion(daysLeft,atRisk,policy=defaultPolicy){
 validateExpiryPolicy(policy);
 if(!Number.isSafeInteger(daysLeft)||daysLeft<0||daysLeft>policy.watchDays||!(atRisk>0))return null;
 return policy.discountRules.filter(r=>daysLeft<=r.days).sort((a,b)=>a.days-b.days)[0]?.percent??null;
}
