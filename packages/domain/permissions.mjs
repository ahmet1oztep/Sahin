// Roles and store scope / Yetki ve şube kapsamı / Rollen und Filialen.
// Actor must be supplied by a trusted authentication adapter, never the client.
const roles=Object.freeze({
 owner:["stock.read","analytics.read","stock.receive","stock.count","task.read","stock.move","stock.hold","stock.release","stock.dispose","stock.supplier_return","receipt.reject","receipt.close","stock.adjust","receipt.approve","incident.read","incident.manage","sale.record","sale.reconcile","campaign.propose","campaign.approve","campaign.publish","campaign.cancel","settings.manage","users.manage","audit.read","stores.manage"],
 manager:["stock.read","analytics.read","stock.receive","stock.count","task.read","stock.move","stock.hold","stock.release","stock.dispose","stock.supplier_return","receipt.reject","receipt.close","stock.adjust","receipt.approve","incident.read","incident.manage","sale.record","sale.reconcile","campaign.propose","campaign.approve","campaign.publish","campaign.cancel","settings.manage","audit.read"],
 warehouse:["stock.read","stock.receive","stock.count","task.read","stock.move","stock.hold"],
 cashier:["stock.read","sale.record"],
 auditor:["stock.read","analytics.read","audit.read","incident.read"]
});
export function can(actor,action,storeId){
 if(!actor||actor.active!==true||typeof actor.id!=="string"||!actor.id||typeof storeId!=="string"||!storeId)return false;
 if(!Object.hasOwn(roles,actor.role)||!roles[actor.role].includes(action))return false;
 return (actor.role==="owner"&&actor.allStores===true)||Array.isArray(actor.storeIds)&&actor.storeIds.includes(storeId);
}
export function requirePermission(actor,action,storeId){if(!can(actor,action,storeId))throw Error("FORBIDDEN");}
export function visibleStores(actor,stores){return stores.filter(s=>s.active===true&&can(actor,"stock.read",s.id));}
export function storeMode(stores){const active=stores.filter(s=>s.active===true);return {mode:active.length>1?"multi":"single",showSelector:active.length>1,defaultStoreId:active.length===1?active[0].id:null};}
