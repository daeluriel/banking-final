import { verifyToken } from "../services/authService.js";

export function authenticate(req, res, next) {
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer "))
    return res.status(401).json({ error: "Token manquant ou invalide." });
  const payload = verifyToken(auth.split(" ")[1]);
  if (!payload)
    return res.status(401).json({ error: "Token expiré ou invalide." });
  req.user = payload;
  next();
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== "admin")
    return res.status(403).json({ error: "Accès refusé. Droits administrateur requis." });
  next();
}
