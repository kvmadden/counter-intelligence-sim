// The game's only faces, all OFL (Kevin, 2026-09-15: unbranded, no IBM Plex):
// Michroma for menus and headings, Share Tech Mono for the HUD, the watch LCD and
// the files' typed lines, Oxanium for dialogue and body copy (600 for leads).
import "@fontsource/michroma/latin-400.css";
import "@fontsource/share-tech-mono/latin-400.css";
import "@fontsource/oxanium/latin-400.css";
import "@fontsource/oxanium/latin-600.css";
import { createRoot } from "react-dom/client";
import CounterIntelligence from "./counter/CounterIntelligence.jsx";
import Showcase from "./counter/Showcase.jsx";
import { counterTheme } from "./counter/theme.js";
import "./counter/styles.css";
import "./counter/files.css";
import "./counter/showcase.css";

const root = document.documentElement;
for (const [k, v] of Object.entries(counterTheme)) root.style.setProperty(k, v);

// The public field demo lives at /showcase (or ?showcase on the single-file build):
// one short run with one fork. Everything else is the full game.
const showcase = window.location.pathname.replace(/\/+$/, "").endsWith("/showcase") || new URLSearchParams(window.location.search).has("showcase");
if (showcase) document.title = "Vaccine Conversation Practice · field demo";

createRoot(document.getElementById("root")).render(showcase ? <Showcase /> : <CounterIntelligence />);
