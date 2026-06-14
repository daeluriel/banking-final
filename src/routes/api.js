import express from "express";
import { createUser, listUsers } from "../services/userService.js";
import { login } from "../services/authService.js";
import { deposit, withdraw, transfer, getStats, getAllTransactions } from "../services/transactionService.js";
import { authenticate, requireAdmin } from "../middleware/auth.js";

const router = express.Router();

function handle(fn) {
  return async (req, res) => {
    try {
      const result = await fn(req, res);
      res.status(result.code).json(result.data);
    } catch (err) {
      res.status(err.code || 500).json({ error: err.message || "Erreur serveur." });
    }
  };
}

// Auth
router.post("/auth/login", handle((req) => login(req.body)));

// Users
router.post("/users", handle((req) => createUser(req.body)));
router.get("/users", authenticate, handle((req) => listUsers(req.query)));

// Transactions
router.post("/transactions/deposit",  authenticate, handle((req) => deposit(req.body)));
router.post("/transactions/withdraw", authenticate, handle((req) => withdraw({ ...req.body, userId: req.user.sub })));
router.post("/transactions/transfer", authenticate, handle((req) => transfer({ ...req.body, senderUserId: req.user.sub })));

// Dashboard stats (admin)
router.get("/admin/stats",        authenticate, requireAdmin, handle(() => Promise.resolve({ code: 200, data: {} }).then(() => getStats().then(d => ({ code: 200, data: d })))));
router.get("/admin/transactions", authenticate, requireAdmin, handle((req) => getAllTransactions(req.query)));

export default router;
