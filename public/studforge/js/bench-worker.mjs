import {connections} from './technic-bench.mjs?v=3';
import {runBench} from './virtual-bench.mjs?v=5';

self.onmessage=async({data:{model,interior}})=>{
    try {
        if(model.reference) {
            self.postMessage({reference:connections(model.bricks)});
            return;
        }
        // Reuse the exact catalog and contact tests from the main viewer.
        self.window=self;
        await import('./parts-catalog.js?v=5');
        await import('./bond.js?v=3');
        await import('./build-contacts.js?v=5');
        await import('./structure.js?v=1');
        await import('./mechanics.js?v=2');
        const result=runBench(model,self,interior,progress=>self.postMessage({progress}));
        self.postMessage({result});
    } catch(e) {
        self.postMessage({error:e.message});
    }
};
