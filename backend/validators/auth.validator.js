import { body } from 'express-validator';

export const loginValidator = [
  body('username')
    .optional({ nullable: true })
    .isString()
    .trim(),
  body('email')
    .optional({ nullable: true })
    .isString()
    .trim(),
  body().custom((value) => {
    const hasUsername = typeof value.username === 'string' && value.username.trim().length > 0;
    const hasEmail = typeof value.email === 'string' && value.email.trim().length > 0;
    if (!hasUsername && !hasEmail) {
      throw new Error('Username or email is required');
    }
    return true;
  }),
  body('password').isString().notEmpty().withMessage('Password is required'),
];

export const changePasswordValidator = [
  body('current_password').isString().notEmpty().withMessage('Current password is required'),
  body('new_password')
    .isString()
    .isLength({ min: 6 })
    .withMessage('New password must be at least 6 characters')
    .custom((val, { req }) => {
      if (val === req.body.current_password) {
        throw new Error('New password must differ from current password');
      }
      return true;
    }),
];
