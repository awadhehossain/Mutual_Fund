// Role helpers. A user can hold several roles (userRoles table), so checks look for one role
// in the list rather than comparing a single value.

const ROLES = ['INVESTOR', 'ADMIN', 'FUND_MANAGER', 'ORGANIZER', 'EXPERT'];

const hasRole = (user, role) => Boolean(user && Array.isArray(user.roles) && user.roles.includes(role));
const hasAnyRole = (user, roles) => roles.some((r) => hasRole(user, r));
const isAdmin = (user) => hasRole(user, 'ADMIN');

module.exports = { ROLES, hasRole, hasAnyRole, isAdmin };
