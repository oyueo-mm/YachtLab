import { Suspense, lazy, useEffect, useState } from "react";
import { OPEN_SERVICE_INTRO_EVENT } from "./service-intro-event";

// DEVOPS-7: the intro dialog lives with the onboarding screens, which are a separate chunk; this host stays in the
// first bundle only to listen for the event.
const ServiceIntroDialog = lazy(() => import("./Onboarding").then((m) => ({ default: m.ServiceIntroDialog })));

export function ServiceIntroHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_SERVICE_INTRO_EVENT, show);
    return () => window.removeEventListener(OPEN_SERVICE_INTRO_EVENT, show);
  }, []);
  return open ? <Suspense fallback={null}><ServiceIntroDialog onClose={() => setOpen(false)} /></Suspense> : null;
}
