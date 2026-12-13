// Injection token for the Better Auth instance. A plain class can be its own
// token, but `auth` is an object returned by a function, so it needs a name.
export const AUTH = Symbol('AUTH');

export const IS_PUBLIC_KEY = 'isPublic';
