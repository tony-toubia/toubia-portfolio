// Integer USD cents. Prices and package presets are pilot assumptions.
export const parcels={
    mailer:{title:'Padded mailer',length:8,width:6,height:1,weight:4,sample:500},
    small:{title:'Small box',length:10,width:8,height:4,weight:16,sample:725},
    kit:{title:'Set box',length:16,width:12,height:8,weight:64,sample:1295},
};

export function fees(kind,items,shipping) {
    const percent=kind==='offer'?10:6;
    const tax=0, total=items+shipping+tax;
    const commission=Math.round(items*percent/100);
    const processing=Math.round(total*29/1000)+30;
    const proceeds=items-commission-processing;
    // A conservative illustration for one sale that month. Never book a
    // recurring account or grouped payout cost on each transaction.
    const monthly=200, payout=25+Math.round(Math.max(0,proceeds-monthly-25)/400);
    return {currency:'usd',version:1,items,shipping,tax,total,commission,percent,processing,proceeds,
        monthly,payout,singleSale:proceeds-monthly-payout};
}

export const deliveryIssues={
    missing:'Missing pieces',
    damaged:'Damaged items',
    wrong:'Wrong items',
    not_received:'Package not received',
};
