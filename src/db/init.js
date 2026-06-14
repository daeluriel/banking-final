/**
 * INITIALISATION DE LA BASE DE DONNÉES
 * Crée les tables si elles n'existent pas
 * Usage : node src/db/init.js
 */
import 'dotenv/config'
import { pool } from "./pool.js";

const SCHEMA = `
-- Table des utilisateurs
CREATE TABLE IF NOT EXISTS users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name    VARCHAR(100) NOT NULL,
  last_name     VARCHAR(100) NOT NULL,
  email         VARCHAR(150) UNIQUE NOT NULL,
  phone         VARCHAR(25)  UNIQUE NOT NULL,
  hashed_password VARCHAR(255) NOT NULL,
  role          VARCHAR(20)  DEFAULT 'client' CHECK (role IN ('admin','client','agent')),
  account_number VARCHAR(30) UNIQUE NOT NULL,
  balance       NUMERIC(15,2) DEFAULT 0.00,
  status        VARCHAR(20)  DEFAULT 'active' CHECK (status IN ('active','suspended','closed')),
  is_active     BOOLEAN DEFAULT TRUE,
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  updated_at    TIMESTAMPTZ DEFAULT NOW()
);

-- Table des transactions
CREATE TABLE IF NOT EXISTS transactions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference     VARCHAR(60) UNIQUE NOT NULL,
  type          VARCHAR(20) NOT NULL CHECK (type IN ('deposit','withdrawal','transfer')),
  amount        NUMERIC(15,2) NOT NULL,
  fee           NUMERIC(15,2) DEFAULT 0.00,
  net_amount    NUMERIC(15,2) NOT NULL,
  currency      VARCHAR(5) DEFAULT 'XAF',
  status        VARCHAR(20) DEFAULT 'completed',
  description   TEXT,
  sender_id     UUID REFERENCES users(id),
  receiver_id   UUID REFERENCES users(id),
  balance_before NUMERIC(15,2),
  balance_after  NUMERIC(15,2),
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  completed_at  TIMESTAMPTZ DEFAULT NOW()
);

-- Table du capital de la banque
CREATE TABLE IF NOT EXISTS bank_capital (
  id      SERIAL PRIMARY KEY,
  amount  NUMERIC(15,2) NOT NULL DEFAULT 10000000.00,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Insérer le capital initial si pas encore fait
INSERT INTO bank_capital (amount)
SELECT 10000000.00
WHERE NOT EXISTS (SELECT 1 FROM bank_capital);

-- Index pour performances
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_account ON users(account_number);
CREATE INDEX IF NOT EXISTS idx_transactions_sender ON transactions(sender_id);
CREATE INDEX IF NOT EXISTS idx_transactions_receiver ON transactions(receiver_id);
CREATE INDEX IF NOT EXISTS idx_transactions_created ON transactions(created_at DESC);
`;

async function init() {
  try {
    console.log("🔧 Initialisation de la base de données...");
    await pool.query(SCHEMA);
    console.log("✅ Tables créées avec succès !");
    process.exit(0);
  } catch (err) {
    console.error("❌ Erreur :", err.message);
    process.exit(1);
  }
}

init();
