import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import AdminConsole from "../AdminConsole";
import "./base.css";

/** D-451: the admin console's own page, served by the Worker at /admin/ (same origin as the API). */
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AdminConsole server={location.origin} />
  </StrictMode>,
);
