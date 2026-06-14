import { v4 as uuidv4 } from "uuid";
import { query } from "../db/pool.js";
import { findByAccount, findById } from "./userService.js";

const FEES = { DEPOSIT: 0.005, WITHDRAWAL: 0.01, TRANSFER: 0.015 };

function genRef(type) {
  const ts = new Date().toISOString().replace(/[-:T.Z]/g, "").slice(0, 14);
  const r = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `TXN-${type}-${ts}-${r}`;
}
const fee = (amount, rate) => Math.round(amount * rate * 100) / 100;

async function getBankCapital() {
  const r = await query("SELECT amount FROM bank_capital LIMIT 1");
  return parseFloat(r.rows[0]?.amount || 0);
}
async function updateBankCapital(delta) {
  await query("UPDATE bank_capital SET amount = amount + $1, updated_at=NOW()", [delta]);
}

// ── F3 : Dépôt ──────────────────────────────────────────
export async function deposit({ accountNumber, amount, description = "Dépôt bancaire" }) {
  if (!amount || amount <= 0)
    throw { code: 422, message: "Le montant doit être supérieur à 0." };

  const account = await findByAccount(accountNumber);
  if (!account)
    throw { code: 404, message: "Compte introuvable ou inactif." };
  if (account.status !== "active")
    throw { code: 400, message: "Ce compte est suspendu ou fermé." };

  const capital = await getBankCapital();
  if (capital < amount)
    throw { code: 400, message: "Capital bancaire insuffisant pour effectuer ce dépôt." };

  const txFee = fee(amount, FEES.DEPOSIT);
  const netAmount = amount - txFee;
  const balanceBefore = parseFloat(account.balance);

  // Créditer compte
  await query("UPDATE users SET balance = balance + $1, updated_at=NOW() WHERE id=$2", [netAmount, account.id]);
  // MAJ capital banque : débite le montant brut, garde les frais
  await updateBankCapital(-amount + txFee);

  const txn = {
    id: uuidv4(), reference: genRef("DEP"), type: "deposit",
    amount, fee: txFee, net_amount: netAmount, currency: "XAF",
    status: "completed", description,
    sender_id: null, receiver_id: account.id,
    balance_before: balanceBefore, balance_after: balanceBefore + netAmount,
  };

  const r = await query(
    `INSERT INTO transactions (id,reference,type,amount,fee,net_amount,currency,status,description,sender_id,receiver_id,balance_before,balance_after)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
    [txn.id, txn.reference, txn.type, txn.amount, txn.fee, txn.net_amount, txn.currency,
     txn.status, txn.description, txn.sender_id, txn.receiver_id, txn.balance_before, txn.balance_after]
  );
  return { code: 201, data: r.rows[0] };
}

// ── F4 : Retrait ─────────────────────────────────────────
export async function withdraw({ userId, amount, description = "Retrait bancaire" }) {
  if (!amount || amount <= 0)
    throw { code: 422, message: "Le montant doit être supérieur à 0." };

  const account = await findById(userId);
  if (!account)
    throw { code: 404, message: "Compte introuvable." };
  if (account.status !== "active")
    throw { code: 400, message: "Votre compte est suspendu ou fermé." };

  const txFee = fee(amount, FEES.WITHDRAWAL);
  const totalDebit = amount + txFee;
  const balance = parseFloat(account.balance);

  if (balance < totalDebit)
    throw { code: 400, message: `Solde insuffisant. Solde: ${balance} XAF, requis (frais inclus): ${totalDebit} XAF.` };

  await query("UPDATE users SET balance = balance - $1, updated_at=NOW() WHERE id=$2", [totalDebit, account.id]);
  await updateBankCapital(txFee);

  const r = await query(
    `INSERT INTO transactions (id,reference,type,amount,fee,net_amount,currency,status,description,sender_id,receiver_id,balance_before,balance_after)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
    [uuidv4(), genRef("WDR"), "withdrawal", amount, txFee, amount, "XAF",
     "completed", description, account.id, null, balance, balance - totalDebit]
  );
  return { code: 201, data: r.rows[0] };
}

// ── F5 : Virement ────────────────────────────────────────
export async function transfer({ senderUserId, receiverAccountNumber, amount, description = "Virement bancaire" }) {
  if (!amount || amount <= 0)
    throw { code: 422, message: "Le montant doit être supérieur à 0." };

  const sender = await findById(senderUserId);
  if (!sender)
    throw { code: 404, message: "Compte expéditeur introuvable." };
  if (sender.account_number === receiverAccountNumber)
    throw { code: 400, message: "Un virement vers votre propre compte est interdit." };
  if (sender.status !== "active")
    throw { code: 400, message: "Votre compte est suspendu ou fermé." };

  const receiver = await findByAccount(receiverAccountNumber);
  if (!receiver)
    throw { code: 404, message: "Compte destinataire introuvable ou inactif." };

  const txFee = fee(amount, FEES.TRANSFER);
  const totalDebit = amount + txFee;
  const senderBalance = parseFloat(sender.balance);

  if (senderBalance < totalDebit)
    throw { code: 400, message: `Solde insuffisant. Solde: ${senderBalance} XAF, requis (frais inclus): ${totalDebit} XAF.` };

  // Opération atomique
  await query("UPDATE users SET balance = balance - $1, updated_at=NOW() WHERE id=$2", [totalDebit, sender.id]);
  await query("UPDATE users SET balance = balance + $1, updated_at=NOW() WHERE id=$2", [amount, receiver.id]);
  await updateBankCapital(txFee);

  const r = await query(
    `INSERT INTO transactions (id,reference,type,amount,fee,net_amount,currency,status,description,sender_id,receiver_id,balance_before,balance_after)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
    [uuidv4(), genRef("TRF"), "transfer", amount, txFee, amount, "XAF",
     "completed", description, sender.id, receiver.id, senderBalance, senderBalance - totalDebit]
  );
  return { code: 201, data: r.rows[0] };
}

// ── Statistiques dashboard ───────────────────────────────
export async function getStats() {
  const [capital, totalUsers, activeUsers, txToday, volumeToday, recentTxns] = await Promise.all([
    query("SELECT amount FROM bank_capital LIMIT 1"),
    query("SELECT COUNT(*) FROM users"),
    query("SELECT COUNT(*) FROM users WHERE status='active'"),
    query("SELECT COUNT(*) FROM transactions WHERE created_at >= NOW() - INTERVAL '24 hours'"),
    query("SELECT COALESCE(SUM(amount),0) as vol FROM transactions WHERE created_at >= NOW() - INTERVAL '24 hours'"),
    query(`SELECT t.*, u1.first_name||' '||u1.last_name as sender_name,
            u2.first_name||' '||u2.last_name as receiver_name
           FROM transactions t
           LEFT JOIN users u1 ON t.sender_id=u1.id
           LEFT JOIN users u2 ON t.receiver_id=u2.id
           ORDER BY t.created_at DESC LIMIT 10`),
  ]);
  return {
    bankCapital: parseFloat(capital.rows[0]?.amount || 0),
    totalUsers: parseInt(totalUsers.rows[0].count),
    activeUsers: parseInt(activeUsers.rows[0].count),
    txToday: parseInt(txToday.rows[0].count),
    volumeToday: parseFloat(volumeToday.rows[0].vol),
    recentTransactions: recentTxns.rows,
  };
}

export async function getAllTransactions({ page = 1, perPage = 20, type } = {}) {
  let where = type ? `WHERE t.type='${type}'` : "";
  const count = await query(`SELECT COUNT(*) FROM transactions t ${where}`);
  const offset = (page - 1) * perPage;
  const r = await query(
    `SELECT t.*, u1.first_name||' '||u1.last_name as sender_name, u1.account_number as sender_account,
            u2.first_name||' '||u2.last_name as receiver_name, u2.account_number as receiver_account
     FROM transactions t
     LEFT JOIN users u1 ON t.sender_id=u1.id
     LEFT JOIN users u2 ON t.receiver_id=u2.id
     ${where} ORDER BY t.created_at DESC LIMIT $1 OFFSET $2`,
    [perPage, offset]
  );
  return { code: 200, data: { total: parseInt(count.rows[0].count), page, perPage, transactions: r.rows } };
}
