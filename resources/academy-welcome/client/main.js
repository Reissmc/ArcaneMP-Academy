// academy-welcome: the "Welcome to Hogwarts" screen, shown as soon as a player connects,
// on top of everything (so it comes before the character selection screen or creator underneath).
const WELCOME_URL = "fw://resources/academy-welcome/ui/index.html";
let welcomeView = null;
let welcomeHold = null;

try {
    welcomeView = Web.createView(WELCOME_URL, { zIndex: 400, visible: true, focus: true });
    // Other screens load underneath and ask for the mouse; keep it on the welcome screen until it's dismissed.
    welcomeHold = setInterval(() => { try { if (welcomeView !== null) Web.focusView(welcomeView, true); } catch (_) {} }, 300);

    Web.on(welcomeView, "academy:welcome:done", () => {
        clearInterval(welcomeHold);
        try { Web.destroyView(welcomeView); } catch (_) {}
        welcomeView = null;
        // Hand the mouse back to whatever screen is underneath (selection or creator).
        try { Events.emit("academy:welcome:closed"); } catch (_) {}
    });
} catch (error) {
    console.log("[academy-welcome] Could not show the welcome screen: " + error);
}
