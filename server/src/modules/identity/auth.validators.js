const { z } = require('zod');

const emptyToNull = (v) => (v === '' || v === undefined ? null : v);

const email = z.string().trim().toLowerCase().max(190, 'Use at most 190 characters').email('Enter a valid email address');
const password = z.string().min(1, 'Enter your password').max(200, 'Use at most 200 characters');
const fullName = z.string().trim().min(2, 'Enter your full name').max(120, 'Use at most 120 characters');
const phone = z.preprocess(
  emptyToNull,
  z.string().trim().regex(/^\+?[0-9][0-9 -]{5,18}$/, 'Enter a phone number like 01712345678 or +8801712345678').nullable(),
);

const registerBody = z.object({ fullName, email, password, phone: phone.optional() });
const loginBody = z.object({ email, password });
const forgotBody = z.object({ email });
const resetBody = z.object({ token: z.string().min(20).max(200), password });
const profileBody = z.object({
  fullName,
  phone: phone.optional(),
  preferredLanguage: z.enum(['en', 'bn']).default('en'),
});
const changePasswordBody = z.object({ currentPassword: password, newPassword: password });

module.exports = { registerBody, loginBody, forgotBody, resetBody, profileBody, changePasswordBody };
