import { useEffect, useState } from "react";
import { Download, Share, Smartphone } from "lucide-react";
import { Button, Card, useToast } from "./ui";
import "../install.css";

type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function InstallApp() {
  const { toast } = useToast();
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(isStandalone);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = async () => {
    if (!prompt) {
      toast("Use your browser menu → Install app / Add to Home Screen");
      return;
    }
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === "accepted") {
      setInstalled(true);
      toast("Ledger installed");
    }
    setPrompt(null);
  };

  // Nothing to install when the page is already running inside the Android app.
  if ("LedgerAndroid" in window) return null;

  return (
    <Card className="panel install-panel">
      <div className="panel-head">
        <div>
          <h2>Ledger app</h2>
          <p>Install on your phone or desktop</p>
        </div>
        <span className="stat-icon">
          <Smartphone size={18} />
        </span>
      </div>
      <p className="muted small">
        Install Ledger for a full-screen, offline-capable app. Everything stays on this device.
      </p>
      <div className="data-actions">
        <Button onClick={install} disabled={installed}>
          <Download size={16} /> {installed ? "App installed" : "Install app"}
        </Button>
      </div>
      <p className="muted small install-hint">
        <Share size={13} /> On iPhone or iPad: Share → Add to Home Screen.
      </p>
    </Card>
  );
}
