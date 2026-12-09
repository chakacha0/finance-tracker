const { Server } = require("socket.io");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const db = require("./models");

const { PiggyBank, PiggyDeposit, PiggyMember, Category, Transaction } = db;
const { pickAccount } = require("./utils/pickAccount");
const { CURRENCIES } = require("./utils/currencies");
const { checkOverdraft, addDelta } = require("./utils/overdraft");
const { listPiggyBanks } = require("./utils/piggyBanks");

const SAVINGS_CATEGORY = "Копилки";

async function ensureSavingsCategory(userId, piggyName, t) {
  const [root] = await Category.findOrCreate({
    where: { userId, type: "expense", parentId: null, name: SAVINGS_CATEGORY },
    defaults: { budget: null },
    transaction: t,
  });
  const [sub] = await Category.findOrCreate({
    where: { userId, type: "expense", parentId: root.id, name: piggyName },
    transaction: t,
  });
  return sub;
}

const online = new Map();

const roomKey = (id) => `piggy:${id}`;
const userRoomKey = (userId) => `user:${userId}`;

function getOnlineList(id) {
  const room = online.get(id);
  return room ? [...new Set(room.values())] : [];
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const makeCode = () =>
  Array.from(
    { length: 6 },
    () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)],
  ).join("");

async function createUniqueCode() {
  for (let i = 0; i < 10; i++) {
    const code = makeCode();
    const exists = await PiggyBank.findOne({ where: { code } });
    if (!exists) return code;
  }
  throw new Error("Не удалось создать код, попробуйте ещё раз");
}

const serializePiggy = (p) => ({
  id: p.id,
  name: p.name,
  goal: Number(p.goal),
  currency: p.currency,
  current: Number(p.current),
  createdBy: p.createdBy,
  code: p.code,
  createdAt: p.createdAt,
});

const serializeDeposit = (d) => ({
  id: d.id,
  piggyBankId: d.piggyBankId,
  userName: d.userName,
  amount: Number(d.amount),
  createdAt: d.createdAt,
});

const isMember = async (userId, piggyBankId) =>
  !!(await PiggyMember.findOne({ where: { userId, piggyBankId } }));

function initSockets(server) {
  const io = new Server(server, { cors: { origin: "*" } });

  function leaveRoom(socket) {
    const id = socket.data.roomId;
    if (!id) return;
    const room = online.get(id);
    if (room) {
      room.delete(socket.id);
      if (room.size === 0) online.delete(id);
    }
    socket.leave(roomKey(id));
    socket.data.roomId = null;
    io.to(roomKey(id)).emit("user:left", {
      userName: socket.data.userName,
      time: new Date(),
    });
    io.to(roomKey(id)).emit("online:update", getOnlineList(id));
  }

  io.use((socket, next) => {
    const token = socket.handshake.auth && socket.handshake.auth.token;
    if (!token) return next(new Error("unauthorized"));
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      socket.data.userId = decoded.id;
      socket.data.userName = String(decoded.email || "user").split("@")[0];
      next();
    } catch (e) {
      next(new Error("unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    const userId = socket.data.userId;
    const userName = socket.data.userName;
    console.log("User connected", socket.id, userName);

    socket.join(userRoomKey(userId));

    socket.on("piggybank:list", async (cb) => {
      try {
        const list = await listPiggyBanks(db, userId);
        cb && cb({ ok: true, list: list.map(serializePiggy) });
      } catch (e) {
        cb && cb({ ok: false, error: e.message });
      }
    });

    socket.on(
      "piggybank:create",
      async ({ name, goal, currency = "BYN" }, cb) => {
        try {
          const g = Number(goal);
          if (!CURRENCIES.includes(currency))
            throw new Error("Неизвестная валюта");
          if (!name || !name.trim() || !(g > 0))
            throw new Error("Некорректные данные");

          const code = await createUniqueCode();
          const pb = await db.sequelize.transaction(async (t) => {
            const created = await PiggyBank.create(
              {
                name: name.trim().slice(0, 60),
                goal: g,
                currency,
                createdBy: userName,
                code,
              },
              { transaction: t },
            );
            await PiggyMember.create(
              { userId, piggyBankId: created.id },
              { transaction: t },
            );
            return created;
          });

          const data = serializePiggy(pb);

          io.to(userRoomKey(userId)).emit("piggybank:created", data);
          cb && cb({ ok: true, piggybank: data });
        } catch (e) {
          cb && cb({ ok: false, error: e.message });
        }
      },
    );

    socket.on("piggybank:join", async ({ code }, cb) => {
      try {
        const clean = String(code || "")
          .trim()
          .toUpperCase();
        if (!clean) throw new Error("Введите код");

        const pb = await PiggyBank.findOne({ where: { code: clean } });
        if (!pb) throw new Error("Копилка с таким кодом не найдена");

        const [, created] = await PiggyMember.findOrCreate({
          where: { userId, piggyBankId: pb.id },
        });

        const data = serializePiggy(pb);
        if (created) io.to(userRoomKey(userId)).emit("piggybank:created", data);
        cb && cb({ ok: true, piggybank: data });
      } catch (e) {
        cb && cb({ ok: false, error: e.message });
      }
    });

    socket.on("room:join", async (roomId, cb) => {
      try {
        const id = Number(roomId);
        if (!Number.isInteger(id) || id <= 0)
          throw new Error("Неверный id копилки");
        const pb = await PiggyBank.findByPk(id);
        if (!pb) throw new Error("Копилка не найдена");
        if (!(await isMember(userId, id)))
          throw new Error("Нет доступа к этой копилке");

        if (socket.data.roomId && socket.data.roomId !== id) leaveRoom(socket);

        socket.join(roomKey(id));
        socket.data.roomId = id;
        if (!online.has(id)) online.set(id, new Map());
        online.get(id).set(socket.id, userName);

        const deposits = await PiggyDeposit.findAll({
          where: { piggyBankId: id },
          order: [["createdAt", "DESC"]],
          limit: 50,
        });

        cb &&
          cb({
            ok: true,
            piggybank: serializePiggy(pb),
            history: deposits.reverse().map(serializeDeposit),
            online: getOnlineList(id),
          });

        socket
          .to(roomKey(id))
          .emit("user:joined", { userName, time: new Date() });
        io.to(roomKey(id)).emit("online:update", getOnlineList(id));
      } catch (e) {
        cb && cb({ ok: false, error: e.message });
      }
    });

    socket.on("room:leave", () => leaveRoom(socket));

    socket.on("deposit", async ({ amount, accountId }, cb) => {
      try {
        const id = socket.data.roomId;
        if (!id) throw new Error("Вы не в копилке");
        const value = Math.round(Number(amount) * 100) / 100;
        if (!Number.isFinite(value) || value <= 0)
          throw new Error("Некорректная сумма");

        const { pb, dep } = await db.sequelize.transaction(async (t) => {
          const pb = await PiggyBank.findByPk(id, {
            transaction: t,
            lock: t.LOCK.UPDATE,
          });
          if (!pb) throw new Error("Копилка не найдена");
          pb.current = Math.round((Number(pb.current) + value) * 100) / 100;
          await pb.save({ transaction: t });
          const dep = await PiggyDeposit.create(
            { piggyBankId: id, userId, userName, amount: value },
            { transaction: t },
          );

          const sub = await ensureSavingsCategory(userId, pb.name, t);

          const account = await pickAccount(
            db,
            userId,
            pb.currency,
            accountId,
            t,
          );
          const deltas = {};
          addDelta(deltas, account.id, -value);
          const overdraftError = await checkOverdraft(db, userId, deltas, t);
          if (overdraftError) throw new Error(overdraftError);
          await Transaction.create(
            {
              userId,
              type: "expense",
              source: "piggy",
              amount: value,
              category: pb.name,
              categoryId: sub.id,
              accountId: account.id,
              currency: account.currency,
              description: `Отложено в копилку «${pb.name}»`,
              date: new Date().toISOString().slice(0, 10),
            },
            { transaction: t },
          );
          return { pb, dep };
        });

        io.to(roomKey(id)).emit("balance:update", {
          current: Number(pb.current),
          goal: Number(pb.goal),
          transaction: serializeDeposit(dep),
        });
        cb && cb({ ok: true });
      } catch (e) {
        cb && cb({ ok: false, error: e.message });
      }
    });

    socket.on("disconnect", () => {
      console.log("User disconnected", socket.id);
      leaveRoom(socket);
    });
  });

  return io;
}

module.exports = initSockets;
