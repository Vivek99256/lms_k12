// A package folder with its own package.json, imported by relative path (not through node_modules).
export const lcm = (a: number, b: number): number => { let x = a, y = b; while (y) [x, y] = [y, x % y]; return (a / x) * b; };
export const packageName = '@spike/mathcore';
