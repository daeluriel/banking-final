import bcrypt from "bcryptjs";
import { v4 as uuidv4 } from "uuid";
import { query } from "../db/pool.js";

const FEES = { DEPOSIT: 0.005, WITHDRAWAL: 0.01, TRANSFER: 0.015 };

function generateAccountNumber() {
  const year = new Date().getFullYear();
  const rand = Math.floor(100000 + Math.random() * 900000);
  return `BNK-${year}-${rand}`;
}
function isValidEmail(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e); }
function isStrongPassword(p) { return p.length >= 8 && /[A-Z]/.test(p) && /[0-9]/.test(p); }

// ── F1 : Créer un utilisateur ────────────────────────────
export async function createUser({ firstName, lastName, email, phone, password, role = "client", initialDeposit = 0 }) {
  if (!firstName || !lastName || !email || !phone || !password)
    throw { code: 422, message: "Tous les champs obligatoires doivent être renseignés." };
  if (!isValidEmail(email))
    throw { code: 422, message: "Format d'email invalide." };
  if (!isStrongPassword(password))
    throw { code: 422, message: "Mot de passe trop faible (min. 8 caractères, 1 majuscule, 1 chiffre)." };
  if (initialDeposit < 0)
    throw { code: 422, message: "Le dépôt initial ne peut pas être négatif." };

  // Vérif email unique
  const emailCheck = await query("SELECT id FROM users WHERE email=$1", [email]);
  if (emailCheck.rows.length > 0)
    throw { code: 400, message: "Un utilisateur avec cet email existe déjà." };

  // Vérif téléphone unique
  const phoneCheck = await query("SELECT id FROM users WHERE phone=$1", [phone]);
  if (phoneCheck.rows.length > 0)
    throw { code: 400, message: "Un utilisateur avec ce numéro de téléphone existe déjà." };

  // Générer account_number unique
  let accountNumber = generateAccountNumber();
  let exists = await query("SELECT id FROM users WHERE account_number=$1", [accountNumber]);
  while (exists.rows.length > 0) {
    accountNumber = generateAccountNumber();
    exists = await query("SELECT id FROM users WHERE account_number=$1", [accountNumber]);
  }

  const hashedPassword = bcrypt.hashSync(password, 10);

  const result = await query(
    `INSERT INTO users (id, first_name, last_name, email, phone, hashed_password, role, account_number, balance, status, is_active)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'active',true) RETURNING *`,
    [uuidv4(), firstName, lastName, email, phone, hashedPassword, role, accountNumber, initialDeposit]
  );

  const { hashed_password: _, ...user } = result.rows[0];
  return { code: 201, data: user };
}

// ── F6 : Lister les utilisateurs ────────────────────────
export async function listUsers({ role, status, page = 1, perPage = 10 } = {}) {
  let conditions = [];
  let params = [];
  let i = 1;

  if (role)   { conditions.push(`role=$${i++}`);   params.push(role); }
  if (status) { conditions.push(`status=$${i++}`); params.push(status); }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const countRes = await query(`SELECT COUNT(*) FROM users ${where}`, params);
  const total = parseInt(countRes.rows[0].count);

  const offset = (page - 1) * perPage;
  params.push(perPage, offset);
  const usersRes = await query(
    `SELECT id,first_name,last_name,email,phone,role,account_number,balance,status,is_active,created_at
     FROM users ${where} ORDER BY created_at DESC LIMIT $${i++} OFFSET $${i++}`,
    params
  );

  return { code: 200, data: { total, page, perPage, users: usersRes.rows } };
}

export async function findByEmail(email) {
  const r = await query("SELECT * FROM users WHERE email=$1", [email]);
  return r.rows[0] || null;
}

export async function findByAccount(accountNumber) {
  const r = await query("SELECT * FROM users WHERE account_number=$1 AND is_active=true", [accountNumber]);
  return r.rows[0] || null;
}

export async function findById(id) {
  const r = await query("SELECT * FROM users WHERE id=$1", [id]);
  return r.rows[0] || null;
}

export { FEES };
