import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { findByEmail } from "./userService.js";

const SECRET_KEY = process.env.SECRET_KEY || "inf352-banking-secret-2024";

export async function login({ email, password }) {
  if (!email || !password)
    throw { code: 422, message: "Email et mot de passe requis." };

  const user = await findByEmail(email);
  if (!user)
    throw { code: 401, message: "Email ou mot de passe incorrect." };

  if (!bcrypt.compareSync(password, user.hashed_password))
    throw { code: 401, message: "Email ou mot de passe incorrect." };

  if (!user.is_active)
    throw { code: 403, message: "Ce compte a été désactivé. Contactez l'administrateur." };

  const token = jwt.sign(
    { sub: user.id, role: user.role, email: user.email },
    SECRET_KEY, { expiresIn: "1h" }
  );

  const { hashed_password: _, ...safeUser } = user;
  return { code: 200, data: { accessToken: token, tokenType: "bearer", expiresIn: 3600, user: safeUser } };
}

export function verifyToken(token) {
  try { return jwt.verify(token, SECRET_KEY); }
  catch { return null; }
}
