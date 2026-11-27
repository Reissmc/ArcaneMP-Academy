// academy-chat client: replaces the built-in chat window with a styled one.
const CHAT_URL = "fw://resources/academy-chat/ui/index.html";
let chatView = null;
let chatOpen = false;

try {
    chatView = Web.createView(CHAT_URL, { visible: true, focus: false, zIndex: 150 });
} catch (error) {
    console.log("[academy-chat] Could not create chat view, keeping the built-in chat: " + error);
    chatView = null;
}

if (chatView !== null) {
    Web.on(chatView, "chat:ready", () => {
        try { Chat.setUIVisible(false); } catch (error) { console.log("[academy-chat] setUIVisible failed: " + error); }
    });

    function openChat() {
        if (chatOpen) return;
        chatOpen = true;
        try { Events.emitServer("academy:chat:typing", { typing: true }); } catch (_) {}
        Web.emit(chatView, "chat:open", {});
        Web.focusView(chatView, true);
    }

    function closeChat() {
        if (!chatOpen) return;
        chatOpen = false;
        try { Events.emitServer("academy:chat:typing", { typing: false }); } catch (_) {}
        Web.focusView(chatView, false);
        Web.emit(chatView, "chat:closed", {});
    }

    Key.bind("t", () => openChat());
    Key.bind("enter", () => openChat());

    Web.on(chatView, "chat:send", (payload) => {
        const text = String(payload == null ? "" : payload).trim();
        closeChat();
        if (!text) return;
        try { Chat.send(text); } catch (error) { console.log("[academy-chat] send failed: " + error); }
    });

    Web.on(chatView, "chat:close", () => closeChat());

    Events.on("academy:chat:line", (raw) => {
        try {
            const line = typeof raw === "string" ? JSON.parse(raw) : raw;
            Web.emit(chatView, "chat:line", line);
        } catch (_) {}
    });

    // Lines from other resources (player.sendChat, Chat.sendToAll, ...)
    Events.on("chatMessage", (message) => {
        try {
            const m = message || {};
            Web.emit(chatView, "chat:line", { channel: "system", name: String(m.author || ""), house: "", text: String(m.text || "") });
        } catch (_) {}
    });

    // Keep the hidden built-in input from grabbing keys.
    setInterval(() => {
        try { if (Chat.isOpen()) Chat.close(); } catch (_) {}
    }, 250);

    console.log("[academy-chat] Custom chat loaded.");
}


// ACADEMY_MENU_VISIBILITY: hide the chat while the Academy menu is open
Events.on("academy:menu:visible", (open) => {
    if (chatView === null) return;
    try { if (open) Web.hideView(chatView); else Web.showView(chatView); } catch (_) {}
});


// Local notices from other resources (they can't use Game.notify now the stock chat is hidden)
Events.on("academy:chat:local", (text) => {
    if (chatView === null) return;
    try { Web.emit(chatView, "chat:line", { channel: "system", name: "", text: String(text).slice(0, 300) }); } catch (_) {}
});
