import { verifyToken } from '../utils/token.js';
import { unauthorized, forbidden } from '../utils/AppError.js';
import * as userModel from '../models/user.model.js';

export async function authenticate(req, _res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return next(unauthorized('Missing or malformed Authorization header'));
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return next(unauthorized('Authentication token is required'));
    }

    let decoded;
    try {
      decoded = verifyToken(token);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return next(unauthorized('Authentication token has expired', 'TOKEN_EXPIRED'));
      }
      return next(unauthorized('Invalid authentication token', 'INVALID_TOKEN'));
    }

    const user = await userModel.findById(decoded.sub);
    if (!user || !user.is_active) {
      return next(unauthorized('User account is inactive or no longer exists'));
    }

    // Check token version to enforce real logout invalidation
    if (decoded.tv !== undefined && Number(decoded.tv) !== Number(user.token_version || 0)) {
      return next(unauthorized('Session has been logged out. Please login again.', 'TOKEN_REVOKED'));
    }

    req.user = {
      id: user.id,
      full_name: user.full_name,
      username: user.username,
      email: user.email,
      phone: user.phone,
      role: user.role,
      is_active: Boolean(user.is_active),
      token_version: Number(user.token_version || 0),
    };

    return next();
  } catch (err) {
    return next(err);
  }
}

export function authorize(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(unauthorized('Authentication required'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(forbidden(`Access denied. Required role(s): ${allowedRoles.join(', ')}`));
    }
    return next();
  };
}
