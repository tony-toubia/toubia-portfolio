// Reviewed correspondences only. Source indexes are zero based, before visual
// fragments are condensed. Printed numbers and PDF pages are one based.
// Each row is [first source index, PDF page, printed steps in source order].
// A repeated number represents several guide actions for one printed step.
export const references={
    '10214-1':['cf6c8174d560','6146168',[[0,2,[1]],[1,3,[2]]]],
    '10240-1':['a20951eeccc0','6052406',[[63,5,[1,2,3,4]],[67,6,[5,5,5,5,5,5,5]]]],
    '10252-1':['0f03711f3f71','6208510',[[0,3,[1,2]],[2,4,[3,4,5]]]],
    '10256-1':['70a793d608a5','6226649',[[255,50,[67,68]],[257,51,[69,70]],[259,52,[71,72]],[261,53,[73,74]],[263,54,[75,76]]]],
    '10297-1':['194e70342693','6442574',[[0,7,[1]]]],
    '21309-1':['1ef3f886b786','6207578',[[0,29,[1,2,3,3,3,3]],[6,30,[4,5,5,6,6,6,6]]]],
    '21318-1':['af2c55b4aba3','6294836',[[0,19,[1]],[1,20,[2,3]],[418,149,[245,246]],[420,150,[247,248,249]]]],
    '75948-1':['1d4378465475','6282798',[[0,7,[1,2,3,4,5]]]],
    '75969-1':['0f3f4e573f60','6325886',[[0,7,[1,2]],[2,8,[3,4]]]],
};

export function manualMatch(plan,index) {
    const ref=references[plan.id];
    if(!ref||ref[0]!==plan.revision) return;
    const i=plan.original[index];
    for(const [start,page,steps] of ref[2]) {
        const number=steps[i-start];
        if(!number) continue;
        const url='https://assets.prod.dbix.i.lego.com/pdf/'+plan.id.split('-')[0]+'/'+ref[1]+'.pdf#page='+page;
        const underside=plan.id==='21318-1'&&[248,249].includes(number);
        return {url,page,number,underside};
    }
}
