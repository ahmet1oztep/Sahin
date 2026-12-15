// Synthetic preview data; never use as production stock.
export const lots = [
 {id:"L001",name:"Süt 1 L",barcode:"DEMO-001",stock:20,days:2,price:40},
 {id:"L002",name:"Süt 1 L",barcode:"DEMO-001",stock:35,days:7,price:40},
 {id:"L003",name:"Yoğurt 500 g",barcode:"DEMO-002",stock:14,days:1,price:65},
 {id:"L004",name:"Tam buğday ekmeği",barcode:"DEMO-003",stock:8,days:0,price:35},
 {id:"L005",name:"Meyve suyu",barcode:"DEMO-004",stock:0,days:2,price:30},
 {id:"L006",name:"Peynir",barcode:"DEMO-005",stock:12,days:-1,price:120}
];
export function offer(lot) {
 if (!Number.isInteger(lot.days)||!Number.isInteger(lot.stock)||lot.stock<=0||lot.days<0) return null;
 const discount=lot.days<=1?50:lot.days<=3?25:lot.days<=7?10:0;
 if (!discount) return null;
 const cents=Math.round(lot.price*100);
 return {discount,price:Math.round(cents*(100-discount)/100)/100};
}
