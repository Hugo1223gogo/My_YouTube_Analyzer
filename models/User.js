/**
 * User schema for chatapp (raw MongoDB, no Mongoose).
 * Documents are stored in db.collection('users').
 */
const userSchema = {
  username: { type: String, required: true },
  password: { type: String, required: true },
  firstName: { type: String, required: true },
  lastName: { type: String, required: true },
  email: { type: String, required: false },
  createdAt: { type: String, required: false },
};

/**
 * Validates that firstName and lastName are present non-empty strings.
 * @param {{ firstName?: string, lastName?: string }} obj
 * @returns {{ valid: boolean, error?: string }}
 */
function validateNames(obj) {
  const fn = typeof obj.firstName === 'string' ? obj.firstName.trim() : '';
  const ln = typeof obj.lastName === 'string' ? obj.lastName.trim() : '';
  if (!fn) return { valid: false, error: 'First name required' };
  if (!ln) return { valid: false, error: 'Last name required' };
  return { valid: true };
}

module.exports = {
  userSchema,
  validateNames,
};
