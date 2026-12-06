import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, Landmark, Sparkles, Wallet } from "lucide-react";
import { useStore } from "../lib/store";
import { CURRENCIES, formatMoney, symbolOf } from "../lib/format";
import { Button, Field } from "./ui";

/**
 * First run. A new ledger starts empty rather than full of sample spending, and
 * the demo stays one tap away for anyone who wants to look around first.
 */
export function Onboarding({ onAddFirst }: { onAddFirst: () => void }) {
  const { state, dispatch } = useStore();
  const [step, setStep] = useState(0);
  const [name, setName] = useState(state.settings.name === "You" ? "" : state.settings.name);
  const [currency, setCurrency] = useState(state.settings.currency);
  const [accountName, setAccountName] = useState(state.accounts[0]?.name ?? "Everyday");
  const [balance, setBalance] = useState("");

  const finish = (addFirst: boolean) => {
    dispatch({ type: "settings/update", patch: { onboarded: true } });
    if (addFirst) onAddFirst();
  };

  const saveProfile = () => {
    dispatch({
      type: "settings/update",
      patch: { name: name.trim() || "You", currency },
    });
    const primary = state.accounts[0];
    if (primary) {
      dispatch({
        type: "account/save",
        account: {
          ...primary,
          name: accountName.trim() || primary.name,
          openingBalance: Number(balance) || 0,
        },
      });
    }
    setStep(2);
  };

  const displayName = name.trim() || "there";

  return (
    <div className="onboarding" role="dialog" aria-modal="true" aria-label="Set up Ledger">
      <div className="onboarding-glow" aria-hidden="true" />
      <div className="onboarding-card">
        <div className="onboarding-top">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              L
            </div>
            <div className="brand-name">
              Ledger
              <span>Personal finance</span>
            </div>
          </div>
          {step < 2 && (
            <button type="button" className="onboarding-skip" onClick={() => finish(false)}>
              Skip setup
            </button>
          )}
        </div>

        <div className="onboarding-progress" aria-hidden="true">
          {[0, 1, 2].map((index) => (
            <motion.span
              key={index}
              className={`onboarding-dot ${index <= step ? "is-on" : ""}`}
              animate={{ width: index === step ? 22 : 7 }}
              transition={{ type: "spring", stiffness: 380, damping: 30 }}
            />
          ))}
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {step === 0 && (
            <motion.div
              key="welcome"
              className="onboarding-body"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            >
              <span className="onboarding-eyebrow">
                <Sparkles size={13} /> Private by design
              </span>
              <h1>
                Your money,
                <br />
                in one quiet place.
              </h1>
              <p className="onboarding-lead">
                A calm, local-first expense tracker. Everything you log stays on this device —
                there is no account, no cloud and nothing to sign up for.
              </p>
              <div className="onboarding-points">
                <div className="onboarding-point">
                  <span className="onboarding-point-icon">
                    <Wallet size={17} />
                  </span>
                  <div>
                    <strong>Start with a clean ledger</strong>
                    <span>Your first account, your real numbers.</span>
                  </div>
                </div>
                <div className="onboarding-point">
                  <span className="onboarding-point-icon">
                    <Landmark size={17} />
                  </span>
                  <div>
                    <strong>Bring your history later</strong>
                    <span>Import a bank statement or restore a backup whenever you like.</span>
                  </div>
                </div>
              </div>
              <div className="onboarding-actions">
                <Button onClick={() => setStep(1)} className="onboarding-primary">
                  Set up my ledger <ArrowRight size={16} />
                </Button>
                <button
                  type="button"
                  className="onboarding-link"
                  onClick={() => dispatch({ type: "data/load-demo" })}
                >
                  Or explore with six months of demo data
                </button>
              </div>
            </motion.div>
          )}

          {step === 1 && (
            <motion.div
              key="setup"
              className="onboarding-body"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            >
              <h1>Make it yours.</h1>
              <p className="onboarding-lead">
                Two details now, and you can change anything later in Settings.
              </p>
              <div className="onboarding-form">
                <Field label="What should we call you?">
                  <input
                    className="input"
                    placeholder="Your name"
                    autoComplete="given-name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") saveProfile();
                    }}
                  />
                </Field>
                <Field label="Currency">
                  <select
                    className="select"
                    value={currency}
                    onChange={(event) => setCurrency(event.target.value)}
                  >
                    {CURRENCIES.map((option) => (
                      <option key={option.code} value={option.code}>
                        {option.symbol.trim()} — {option.label} ({option.code})
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="onboarding-account">
                  <span className="section-label">Your main account</span>
                  <div className="form-grid">
                    <Field label="Account name">
                      <input
                        className="input"
                        placeholder="e.g. Everyday, Chase checking"
                        value={accountName}
                        onChange={(event) => setAccountName(event.target.value)}
                      />
                    </Field>
                    <Field label="Current balance" hint="Optional — leave it at zero to start fresh.">
                      <div className="onboarding-money">
                        <span aria-hidden="true">{symbolOf(currency)}</span>
                        <input
                          className="input input--money"
                          inputMode="decimal"
                          placeholder="0.00"
                          value={balance}
                          onChange={(event) => {
                            const cleaned = event.target.value.replace(/[^0-9.-]/g, "");
                            setBalance(cleaned);
                          }}
                        />
                      </div>
                    </Field>
                  </div>
                  <p className="muted small">
                    Today's starting point: {formatMoney(Number(balance) || 0, currency)}
                  </p>
                </div>
              </div>
              <div className="onboarding-actions">
                <Button onClick={saveProfile} className="onboarding-primary">
                  Continue <ArrowRight size={16} />
                </Button>
                <button type="button" className="onboarding-link" onClick={() => setStep(0)}>
                  <ArrowLeft size={14} /> Back
                </button>
              </div>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div
              key="ready"
              className="onboarding-body onboarding-body--center"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            >
              <span className="onboarding-check" aria-hidden="true">
                <Check size={26} />
              </span>
              <h1>You're all set, {displayName}.</h1>
              <p className="onboarding-lead">
                Your ledger starts empty and saves to this device as you go. Add your first
                expense, or look around and come back to it.
              </p>
              <div className="onboarding-ready-card">
                <span>Starting balance</span>
                <strong>{formatMoney(Number(balance) || 0, currency, { decimals: 0 })}</strong>
                <small>
                  {accountName.trim() || state.accounts[0]?.name || "Everyday"} · {currency}
                </small>
              </div>
              <div className="onboarding-actions">
                <Button onClick={() => finish(true)} className="onboarding-primary">
                  Add my first transaction <ArrowRight size={16} />
                </Button>
                <button type="button" className="onboarding-link" onClick={() => finish(false)}>
                  Go to the dashboard
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
