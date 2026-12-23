/** The candidate style sheets. Loaded on demand by main.tsx only when a comparison page asks for a candidate; each file is scoped to its own `data-design` word. */
import "./home.css";
import "./table.css";
import "./guide.css";
import "./result.css";
import "./shop.css";
import "./pages.css";
import "./room.css";
import "./review.css";
import "./notices.css";
import "./settings.css";
import "./copy.css";
import "./c/index.css";
import { designOn } from "./variant";
import { startNoticeDock } from "./notice-dock";

if (designOn("notices")) startNoticeDock();
