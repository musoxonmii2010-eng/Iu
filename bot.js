const TelegramBot = require("node-telegram-bot-api");
const fs = require("fs");
const path = require("path");

// ─── CONFIG ───────────────────────────────────────────────────────────────────
const TOKEN = process.env.BOT_TOKEN;
const ADMIN_ID = 7604718824;
const DB_FILE = path.join(__dirname, "db.json");
const BOT_USERNAME = "matembazabot";

// Majburiy 3 ta kanal (2 tasi olib tashlandi)
const CHANNELS = [
  { url: "https://t.me/+JOyHrW0vxtdmMTdi", label: "📚 Kanal 1" },
  { url: "https://t.me/+f_aSLjftuehhZWJi", label: "📚 Kanal 2" },
  { url: "https://t.me/+0xS6MdMbtUQ2NWEy", label: "📚 Kanal 3" },
];
const TOTAL = CHANNELS.length;

// Bonus kanal — 2 ta referal to'lganda bir martalik invite link beriladigan kanal
const BONUS_CHANNEL_ID = -1003766578442;
const BONUS_REF_THRESHOLD = 2;

// ─── DATABASE ─────────────────────────────────────────────────────────────────
function loadDB() {
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify({ users: {}, pending: {} }));
  }
  const db = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
  if (!db.pending) db.pending = {};
  return db;
}

function saveDB(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

function getUser(db, userId) {
  if (!db.users[userId]) {
    db.users[userId] = {
      id: userId,
      firstName: "",
      username: "",
      refs: 0,
      joinedAt: Date.now(),
      verified: false,
      referredBy: null,
      bonusLinkSent: false, // bonus link yuborilganmi
    };
  }
  return db.users[userId];
}

function getPending(db, userId) {
  if (!db.pending[userId]) db.pending[userId] = [];
  return db.pending[userId];
}

function addPending(db, userId, chatId) {
  const list = getPending(db, userId);
  const id = String(chatId);
  if (!list.includes(id)) {
    list.push(id);
    db.pending[userId] = list;
  }
}

// ─── BOT INIT ─────────────────────────────────────────────────────────────────
if (!TOKEN) {
  console.error("❌ BOT_TOKEN o'rnatilmagan!");
  process.exit(1);
}

const bot = new TelegramBot(TOKEN, { polling: true });
console.log("🤖 @matembazabot ishga tushdi...");

// ─── HELPERS ──────────────────────────────────────────────────────────────────
function isAdmin(userId) {
  return parseInt(userId) === ADMIN_ID;
}

function getRefLink(userId) {
  return `https://t.me/${BOT_USERNAME}?start=ref_${userId}`;
}

function subscribeKeyboard() {
  return {
    inline_keyboard: [
      ...CHANNELS.map((ch) => [{ text: ch.label, url: ch.url }]),
      [{ text: "✅ A'zo bo'ldim!", callback_data: "check_sub" }],
    ],
  };
}

function mainMenu() {
  return {
    inline_keyboard: [
      [{ text: "🔗 Referal havolam", callback_data: "my_ref" }],
      [{ text: "📊 Statistikam", callback_data: "my_stats" }],
    ],
  };
}

async function sendWelcome(chatId, firstName, userId) {
  const refLink = getRefLink(userId);
  await bot.sendMessage(
    chatId,
    `🎉 *Xush kelibsiz, ${firstName}!*\n\n` +
    `📖 *@matembazabot* — bilim va daromadni bir joyda topasiz!\n\n` +
    `👥 Har bir taklif qilgan do'stingiz uchun: *400 so'm* 🤑\n` +
    `💰 Minimal yechish: *4 000 so'm*\n\n` +
    `🎁 *Bonus:* 2 ta do'st taklif qiling va maxsus kanalga kirish huquqi oling!\n\n` +
    `🔗 *Sizning referal havolangiz:*\n` +
    `\`${refLink}\`\n\n` +
    `_Havolani ulashing va hoziroq daromad qilishni boshlang! 🚀_`,
    { parse_mode: "Markdown", reply_markup: mainMenu() }
  );
}

// ─── BONUS LINK YUBORISH ──────────────────────────────────────────────────────
async function sendBonusLink(userId, firstName) {
  try {
    // Bir martalik invite link yaratish (1 nafar foydalanuvchi uchun, muddatsiz)
    const inviteLink = await bot.createChatInviteLink(BONUS_CHANNEL_ID, {
      member_limit: 1,
      name: `Bonus - ${firstName} (${userId})`,
    });

    await bot.sendMessage(
      userId,
      `🏆 *Tabriklaymiz, ${firstName}!*\n\n` +
      `🎯 Siz *2 ta do'st* taklif qildingiz va bonus kaналга kirish huquqi qozondingiz!\n\n` +
      `🔑 *Sizning bir martalik maxsus havolangiz:*\n` +
      `${inviteLink.invite_link}\n\n` +
      `⚠️ _Bu havola faqat 1 marta ishlatiladi. Boshqalarga bermang!_`,
      { parse_mode: "Markdown" }
    );

    console.log(`🎁 Bonus link yuborildi: user=${userId}`);
  } catch (e) {
    console.error(`❌ Bonus link yaratishda xato (user=${userId}):`, e.message);
  }
}

// ─── chat_join_request ────────────────────────────────────────────────────────
bot.on("chat_join_request", (joinRequest) => {
  const userId = String(joinRequest.from.id);
  const chatId = String(joinRequest.chat.id);
  const db = loadDB();
  addPending(db, userId, chatId);
  saveDB(db);
  console.log(`📥 Join request: user=${userId} chat=${chatId} | jami=${getPending(db, userId).length}/${TOTAL}`);
});

// ─── /start ───────────────────────────────────────────────────────────────────
bot.onText(/\/start(?:\s+(.+))?/, async (msg, match) => {
  const chatId = msg.chat.id;
  const userId = String(msg.from.id);
  const firstName = msg.from.first_name || "Do'st";
  const param = match[1] || "";

  const db = loadDB();
  const user = getUser(db, userId);
  user.firstName = firstName;
  user.username = msg.from.username || "";

  if (param.startsWith("ref_")) {
    const referrerId = param.replace("ref_", "");
    if (referrerId !== userId && !user.referredBy && !user.verified) {
      user.referredBy = referrerId;
    }
  }

  saveDB(db);

  if (user.verified) {
    await sendWelcome(chatId, firstName, userId);
    return;
  }

  await bot.sendMessage(
    chatId,
    `👋 *Assalomu alaykum, ${firstName}!*\n\n` +
    `📖 *@matembazabot* ga xush kelibsiz!\n\n` +
    `🔓 Botdan to'liq foydalanish uchun quyidagi *${TOTAL} ta kanalga* a'zo bo'ling:\n\n` +
    `📌 Har bir kanalni oching, a'zolik so'rovi yuboring, so'ng *"✅ A'zo bo'ldim!"* tugmasini bosing.\n\n` +
    `_Jamoamizga qo'shiling va imkoniyatlardan bahramand bo'ling! 🎊_`,
    { parse_mode: "Markdown", reply_markup: subscribeKeyboard() }
  );
});

// ─── CALLBACKS ────────────────────────────────────────────────────────────────
bot.on("callback_query", async (query) => {
  const chatId = query.message.chat.id;
  const userId = String(query.from.id);
  const firstName = query.from.first_name || "Do'st";
  const data = query.data;

  await bot.answerCallbackQuery(query.id);

  // ── check_sub ──
  if (data === "check_sub") {
    const db = loadDB();
    const user = getUser(db, userId);
    user.firstName = firstName;
    user.username = query.from.username || "";

    if (user.verified) {
      await sendWelcome(chatId, firstName, userId);
      return;
    }

    const count = getPending(db, userId).length;

    if (count < TOTAL) {
      const missing = TOTAL - count;
      await bot.sendMessage(
        chatId,
        `⚠️ *Hali barcha kanallarga a'zo bo'lmadingiz!*\n\n` +
        `✅ So'rov yuborilgan: *${count}/${TOTAL}* ta kanal\n` +
        `❌ Qolgan: *${missing}* ta kanal\n\n` +
        `📌 Quyidagi kanallarga ham a'zolik so'rovi yuboring:`,
        { parse_mode: "Markdown", reply_markup: subscribeKeyboard() }
      );
      return;
    }

    // Verified!
    user.verified = true;

    // Referrer kredit
    if (user.referredBy && db.users[user.referredBy]) {
      const referrer = db.users[user.referredBy];
      referrer.refs = (referrer.refs || 0) + 1;
      const refCount = referrer.refs;

      try {
        await bot.sendMessage(
          user.referredBy,
          `🎉 *Qoyil, ${referrer.firstName || "do'st"}!*\n\n` +
          `📖 Sizning referal havolangiz orqali yangi o'quvchi qo'shildi!\n\n` +
          `👤 +1 odam | Jami: *${refCount}* ta 🔥\n` +
          `💰 Hisoblangan summa: *${refCount * 400} so'm*` +
          (refCount === BONUS_REF_THRESHOLD && !referrer.bonusLinkSent
            ? `\n\n🏆 *Bonus linkingiz yuborilmoqda...*`
            : refCount > BONUS_REF_THRESHOLD
            ? `\n\n✅ Bonus kanal: allaqachon berilgan`
            : `\n\n🎯 Bonus uchun yana *${BONUS_REF_THRESHOLD - refCount}* ta odam kerak`),
          { parse_mode: "Markdown" }
        );
      } catch (e) {}

      // 2 ta referal to'lganda bonus link yuborish (faqat bir marta)
      if (refCount >= BONUS_REF_THRESHOLD && !referrer.bonusLinkSent) {
        referrer.bonusLinkSent = true;
        saveDB(db);
        await sendBonusLink(user.referredBy, referrer.firstName || "Do'st");
      }
    }

    saveDB(db);
    try { await bot.deleteMessage(chatId, query.message.message_id); } catch (e) {}
    await sendWelcome(chatId, firstName, userId);
    return;
  }

  // ── my_ref ──
  if (data === "my_ref") {
    const db = loadDB();
    const user = getUser(db, userId);
    const refs = user.refs || 0;
    const refLink = getRefLink(userId);
    const bonusLeft = Math.max(0, BONUS_REF_THRESHOLD - refs);

    await bot.sendMessage(
      chatId,
      `🔗 *Sizning referal havolangiz:*\n\n` +
      `\`${refLink}\`\n\n` +
      `👥 Taklif qilganlar: *${refs} ta odam*\n` +
      `💰 Hisoblangan: *${refs * 400} so'm*\n\n` +
      (user.bonusLinkSent
        ? `✅ *Bonus kanal havolasi olindi!*\n\n`
        : bonusLeft > 0
        ? `🎯 Bonus kanal uchun yana *${bonusLeft} ta* odam kerak!\n\n`
        : ``) +
      `📤 _Havolani ulashing va har taklif uchun 400 so'm oling!_`,
      {
        parse_mode: "Markdown",
        reply_markup: { inline_keyboard: [[{ text: "🔙 Orqaga", callback_data: "back_main" }]] },
      }
    );
    return;
  }

  // ── my_stats ──
  if (data === "my_stats") {
    const db = loadDB();
    const user = getUser(db, userId);
    const refs = user.refs || 0;
    const earned = refs * 400;
    const bonusLeft = Math.max(0, BONUS_REF_THRESHOLD - refs);

    await bot.sendMessage(
      chatId,
      `📊 *Sizning statistikangiz:*\n\n` +
      `👤 Ism: *${user.firstName}*\n` +
      `🆔 ID: \`${userId}\`\n` +
      `👥 Taklif qilganlar: *${refs} ta*\n` +
      `💰 Hisoblangan: *${earned} so'm*\n` +
      `📤 Minimal yechish: *4 000 so'm*\n` +
      `${earned >= 4000 ? "✅ *Yechish mumkin!*" : `❌ *Yechish uchun ${4000 - earned} so'm yetishmayapti*`}\n\n` +
      `🏆 *Bonus kanal:* ${user.bonusLinkSent ? "✅ Olindi" : bonusLeft === 0 ? "🔄 Berilmoqda..." : `🎯 Yana ${bonusLeft} ta odam taklif qiling`}`,
      {
        parse_mode: "Markdown",
        reply_markup: { inline_keyboard: [[{ text: "🔙 Orqaga", callback_data: "back_main" }]] },
      }
    );
    return;
  }

  // ── back_main ──
  if (data === "back_main") {
    try { await bot.deleteMessage(chatId, query.message.message_id); } catch (e) {}
    await sendWelcome(chatId, firstName, userId);
    return;
  }
});

// ─── ANTI-BYPASS ──────────────────────────────────────────────────────────────
bot.on("message", async (msg) => {
  const text = msg.text || "";
  const userId = String(msg.from.id);
  if (text.startsWith("/")) return;

  const db = loadDB();
  const user = db.users[userId];
  if (!user || !user.verified) {
    await bot.sendMessage(
      msg.chat.id,
      `⚠️ *Avval kanallarga a'zo bo'ling!*\n\n` +
      `📌 Quyidagi *${TOTAL} ta kanalga* a'zolik so'rovi yuboring va *"✅ A'zo bo'ldim!"* tugmasini bosing.`,
      { parse_mode: "Markdown", reply_markup: subscribeKeyboard() }
    );
  }
});

// ─── ADMIN: /panel ────────────────────────────────────────────────────────────
bot.onText(/\/panel/, async (msg) => {
  if (!isAdmin(msg.from.id)) return;
  await bot.sendMessage(
    msg.chat.id,
    `🛠 *Admin Panel — @matembazabot*\n\n` +
    `👥 \`/odam\` — Start bosganlar soni\n\n` +
    `📢 \`/xabar <matn>\` — Hammaga xabar yuborish\n\n` +
    `✏️ \`/setref <user_id> <son>\` — Ref sonini belgilash\n` +
    `_Misol: /setref 7272668 5_\n\n` +
    `➕ \`/addref <user_id> <n>\` — Ref qo'shish\n` +
    `_Misol: /addref 7272668 3_\n\n` +
    `🔍 \`/seestats <user_id>\` — User statistikasi`,
    { parse_mode: "Markdown" }
  );
});

// ─── ADMIN: /odam ─────────────────────────────────────────────────────────────
bot.onText(/\/odam/, async (msg) => {
  if (!isAdmin(msg.from.id)) return;
  const db = loadDB();
  const total = Object.keys(db.users).length;
  await bot.sendMessage(
    msg.chat.id,
    `📊 *Statistika:*\n\n👥 Botga start bosganlar: *${total} ta*`,
    { parse_mode: "Markdown" }
  );
});

// ─── ADMIN: /xabar ───────────────────────────────────────────────────────────
bot.onText(/\/xabar (.+)/, async (msg, match) => {
  if (!isAdmin(msg.from.id)) return;
  const message = match[1];
  const db = loadDB();
  const userIds = Object.keys(db.users);
  let sent = 0, failed = 0;

  const statusMsg = await bot.sendMessage(msg.chat.id, `📤 Yuborilmoqda... (0/${userIds.length})`);

  for (const uid of userIds) {
    try {
      await bot.sendMessage(uid, `📢 *Yangilik:*\n\n${message}`, { parse_mode: "Markdown" });
      sent++;
    } catch (e) { failed++; }
    if ((sent + failed) % 20 === 0) {
      try {
        await bot.editMessageText(
          `📤 Yuborilmoqda... (${sent + failed}/${userIds.length})`,
          { chat_id: msg.chat.id, message_id: statusMsg.message_id }
        );
      } catch (e) {}
    }
    await new Promise((r) => setTimeout(r, 50));
  }

  await bot.editMessageText(
    `✅ *Yuborildi!*\n\n✔️ Muvaffaqiyatli: *${sent} ta*\n❌ Bloklagan: *${failed} ta*`,
    { chat_id: msg.chat.id, message_id: statusMsg.message_id, parse_mode: "Markdown" }
  );
});

// ─── ADMIN: /setref ───────────────────────────────────────────────────────────
bot.onText(/\/setref (\d+) (\d+)/, async (msg, match) => {
  if (!isAdmin(msg.from.id)) return;
  const [, targetId, countStr] = match;
  const refCount = parseInt(countStr);
  const db = loadDB();
  const user = getUser(db, targetId);
  user.refs = refCount;
  saveDB(db);
  await bot.sendMessage(
    msg.chat.id,
    `✅ *Belgilandi!*\n\n🆔 \`${targetId}\`\n👥 *${refCount} ta*\n💰 *${refCount * 400} so'm*`,
    { parse_mode: "Markdown" }
  );
});

// ─── ADMIN: /addref ───────────────────────────────────────────────────────────
bot.onText(/\/addref (\d+) (\d+)/, async (msg, match) => {
  if (!isAdmin(msg.from.id)) return;
  const [, targetId, addStr] = match;
  const addCount = parseInt(addStr);
  const db = loadDB();
  const user = getUser(db, targetId);
  user.refs = (user.refs || 0) + addCount;
  saveDB(db);

  // Agar bonus chegara endi o'tilgan bo'lsa va link yuborilmagan bo'lsa
  if (user.refs >= BONUS_REF_THRESHOLD && !user.bonusLinkSent) {
    user.bonusLinkSent = true;
    saveDB(db);
    await sendBonusLink(targetId, user.firstName || "Do'st");
  }

  await bot.sendMessage(
    msg.chat.id,
    `✅ *Qo'shildi!*\n\n🆔 \`${targetId}\`\n➕ *+${addCount} ta*\n👥 Jami: *${user.refs} ta*\n💰 *${user.refs * 400} so'm*`,
    { parse_mode: "Markdown" }
  );
});

// ─── ADMIN: /seestats ─────────────────────────────────────────────────────────
bot.onText(/\/seestats (\d+)/, async (msg, match) => {
  if (!isAdmin(msg.from.id)) return;
  const targetId = match[1];
  const db = loadDB();
  const user = db.users[targetId];
  if (!user) {
    await bot.sendMessage(msg.chat.id, `❌ *Topilmadi!* \`${targetId}\``, { parse_mode: "Markdown" });
    return;
  }
  const refs = user.refs || 0;
  const pendingCount = getPending(db, targetId).length;
  await bot.sendMessage(
    msg.chat.id,
    `🔍 *User statistikasi:*\n\n` +
    `👤 Ism: *${user.firstName || "Noma'lum"}*\n` +
    `🆔 ID: \`${targetId}\`\n` +
    `📱 Username: ${user.username ? `@${user.username}` : "Yo'q"}\n` +
    `✅ Verified: *${user.verified ? "Ha ✅" : "Yo'q ❌"}*\n` +
    `📥 Pending requests: *${pendingCount}/${TOTAL}*\n` +
    `👥 Taklif qilganlar: *${refs} ta*\n` +
    `💰 Hisoblangan: *${refs * 400} so'm*\n` +
    `🏆 Bonus link: *${user.bonusLinkSent ? "Yuborilgan ✅" : "Yuborilmagan ❌"}*\n` +
    `📅 Qo'shilgan: *${new Date(user.joinedAt).toLocaleDateString("uz-UZ")}*`,
    { parse_mode: "Markdown" }
  );
});

// ─── ERROR HANDLING ───────────────────────────────────────────────────────────
bot.on("polling_error", (err) => console.error("Polling error:", err.message));
process.on("uncaughtException", (err) => console.error("Uncaught Exception:", err));
process.on("unhandledRejection", (err) => console.error("Unhandled Rejection:", err));

console.log("✅ @matembazabot muvaffaqiyatli ishga tushdi!");
