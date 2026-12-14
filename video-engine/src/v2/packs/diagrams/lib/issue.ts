// Issue helpers for `verify` functions (no React, so meta modules can import them).
import type {Issue} from '../../../types.ts';
export const err = (path: string, message: string): Issue => ({path, message, level: 'error'});
export const warn = (path: string, message: string): Issue => ({path, message, level: 'warning'});
