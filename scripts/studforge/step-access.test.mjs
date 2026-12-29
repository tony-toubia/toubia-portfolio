import test from 'node:test';
import assert from 'node:assert/strict';
import {checkAccess} from './step-access.mjs';

const manifest = {a:{name:'Plate  2 x  6'}, b:{name:'Plate  2 x  8'}, c:{name:'Plate  1 x  4'}};
const parts = [['3795',null,null,null,'a'], ['3034',null,null,null,'b'], ['3710',null,null,null,'c']];
const turned = [0,0,1,0,1,0,-1,0,0], straight = [1,0,0,0,1,0,0,0,1];
// Relative positions from Tree House 21318-1. A detached module becomes
// misleading if the viewer shows it on top of a previously placed support.
const below = [0,0,0,18.8,0,...turned,160,0], above = [1,0,0,19.6,-3,...turned,282,0];
const middle = [2,0,0,19.2,.5,...straight,283,0];
const check = bricks => checkAccess({parts, bricks}, manifest);

test('reports each part once, in displayed order, across multiple covered studs', () => {
    assert.deepEqual(check([middle, above, below]), [{step:3,part:'3710',above:2,below:1}]);
    assert.deepEqual(check([below, Object.assign([...above], {14:284}), middle]), []);
    assert.deepEqual(check([below, above, Object.assign([...middle], {14:282})]), []);
});

test('ignores unsupported shapes, side-mounted parts, decorative segments and clear paths', () => {
    for (const change of [{0:3}, {9:0}, {5:.707}, {2:4}, {4:2.5}, {3:19.6}]) {
        assert.deepEqual(check([below, above, Object.assign([...middle], change)]), []);
    }
    assert.deepEqual(checkAccess({bricks:[below, above, middle], parts:[...parts.slice(0,2),['3710',null,null,'segment','c']]}, manifest), []);
});
