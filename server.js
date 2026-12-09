require("dotenv").config();
const express = require("express");
const transactionsRouter = require("./routes/transactions");
const userAuthRouter = require("./routes/userAuth");
const userProfileRouter = require("./routes/userProfile");
const adminRouter = require("./routes/admin");
const categoriesRouter = require("./routes/categories");
const loansRouter = require("./routes/loans");
const accountsRouter = require("./routes/accounts");
const ratesRouter = require("./routes/rates");
const transfersRouter = require("./routes/transfers");
const depositsRouter = require("./routes/deposits");
const piggyBanksRouter = require("./routes/piggyBanks");
const { router: reportsRouter, reportErrors } = require("./routes/reports");
const http = require("http");
const initSockets = require("./sockets");

const app = express();
app.use(express.json());

const PORT = 3000;

const cors = require("cors");
app.use(cors());

app.get("/health", (req, res) => res.json({ status: "ok" }));

app.use("/transactions", transactionsRouter);

app.use("/auth", userAuthRouter);

app.use("/profile", userProfileRouter);

app.use("/admin", adminRouter);

app.use("/categories", categoriesRouter);

app.use("/loans", loansRouter);

app.use("/accounts", accountsRouter);

app.use("/rates", ratesRouter);

app.use("/transfers", transfersRouter);
app.use("/deposits", depositsRouter);
app.use("/piggybanks", piggyBanksRouter);
app.use("/reports", reportsRouter, reportErrors);

app.use((err, req, res, next) => {
  console.error(err.stack);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: "Пупупу что-то не так с сервером" });
});

const server = http.createServer(app);
const io = initSockets(server);
app.set("io", io); // нужен админской статистике (число подключений)
server.listen(PORT, () => console.log(`Server on ${PORT}`));
