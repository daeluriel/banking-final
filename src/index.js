import express from "express";
import cors from "cors";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import apiRouter from "./routes/api.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(join(__dirname, "../public")));

// API
app.use("/api/v1", apiRouter);

// Pages
app.get("/dashboard", (_, res) => res.sendFile(join(__dirname, "../public/dashboard.html")));
app.get("/client",    (_, res) => res.sendFile(join(__dirname, "../public/client.html")));
app.get("/",          (_, res) => res.sendFile(join(__dirname, "../public/index.html")));

app.listen(PORT, () => {
  console.log(`✅ Serveur démarré sur http://localhost:${PORT}`);
  console.log(`🏠 Accueil    : http://localhost:${PORT}/`);
  console.log(`📊 Admin      : http://localhost:${PORT}/dashboard`);
  console.log(`👤 Client     : http://localhost:${PORT}/client`);
});

export default app;
