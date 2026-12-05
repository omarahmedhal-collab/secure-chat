/*
 * middleware/auth.js
 * ------------------------------------------------------------
 * Middleware = a function that runs BEFORE a route handler. It can let the
 * request continue (next()) or stop it with an error response.
 *
 *   router.delete("/:id", requireLogin, requirePermission("delete_any_message"), handler)
 *                         \__________/  \_____________________________________/
 *                          1. logged in?        2. allowed to do this?
 *
 * Authentication = WHO are you?  (requireLogin, given)
 * Authorization  = WHAT are you allowed to do?  (requirePermission, your work)
 *
 * RBAC (Role-Based Access Control): users get a ROLE, roles get PERMISSIONS,
 * and every protected route asks for ONE permission name.
 */

const userModel = require("../models/userModel");

/*
 * GIVEN: requireLogin
 * Lets the request continue only if the user logged in (your login route
 * must save req.session.user = { id, username, role }).
 * Otherwise answers 401 Unauthorized.
 */
function requireLogin(req, res, next) {
  if (!req.session || !req.session.user) {
    return res.status(401).json({ error: "please log in first" });
  }
  next();
}

/*
 * hasPermission(userPermissions, required)
 *   userPermissions: an array of names, e.g. ["read_messages", "send_message"]
 *   required:        one name, e.g. "delete_any_message"
 *   Return true or false. It must return false (not crash) if userPermissions
 *   is missing or is not an array.
 *   This is a "pure" function (no database), so it is easy to unit test.
 */
function hasPermission(userPermissions, required) {
  return Array.isArray(userPermissions) && userPermissions.includes(required);
}

/*
 * requirePermission(permission)
 *   Returns a middleware. Inside it:
 *     1. Load the user's permissions FROM THE DATABASE:
 *          await userModel.getUserPermissions(req.session.user.id)
 *        (Do not trust anything the browser sends about its own role.)
 *     2. If hasPermission(...) is false, answer 403 Forbidden:
 *          return res.status(403).json({ error: "you do not have permission to do this" });
 *     3. Otherwise call next().
 *
 *   Fail closed: a missing permission denies access; database errors reach
 *   the server error handler without calling the protected handler.
 */
function requirePermission(permission) {
  return async (req, res, next) => {
    try {
      if (!req.session || !req.session.user) {
        return res.status(401).json({ error: "please log in first" });
      }
      // Reload permissions so demotions take effect without another login.
      const permissions = await userModel.getUserPermissions(req.session.user.id);
      if (!hasPermission(permissions, permission)) {
        return res.status(403).json({ error: "you do not have permission to do this" });
      }
      next();
    } catch (err) {
      next(err); // send errors to the error handler in server.js
    }
  };
}

module.exports = { requireLogin, hasPermission, requirePermission };
