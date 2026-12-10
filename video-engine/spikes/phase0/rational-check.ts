import {q, add, sub, mul, div, toString, compare, parse} from './shared-sample/rational';
const r1 = add(q(3, 8), q(-5, 7));
const r2 = mul(q(-3, 4), add(q(2, 3), q(-5, 6)));
console.log(toString(r1), toString(r2), compare(q(1,3), q(2,6)), toString(div(q(-3,4), q(9,8))), toString(sub(parse('1/2'), parse('−3/4'))));
if (toString(r1) !== '\u221219/56') throw new Error('r1');
if (toString(r2) !== '1/8') throw new Error('r2');
if (toString(mul(q(-3,4), q(-1,6))) !== '1/8') throw new Error('step2');
