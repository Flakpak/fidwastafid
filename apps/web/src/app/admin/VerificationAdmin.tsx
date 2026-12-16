"use client";

import { useActionState } from "react";
import { activerTotpAction, verifierCodeAction, type EtatVerification } from "./verificationActions.js";
import { Input } from "../../components/Input.js";
import { SubmitButton } from "../../components/SubmitButton.js";
import { buttonClasses } from "../../components/Button.js";

interface Props {
  /** Présent à la première connexion admin ; absent ensuite. */
  enrolement: { cle: string; cote: number; trace: string } | null;
}

const CARTE = "w-full max-w-sm flex flex-col gap-4 bg-surface border border-border rounded-lg p-6";

/** Second facteur de l'administration (mode local) : enrôlement, codes de secours, vérification. */
export function VerificationAdmin({ enrolement }: Props) {
  const [activation, activer] = useActionState<EtatVerification, FormData>(activerTotpAction, {});
  const [verification, verifier] = useActionState<EtatVerification, FormData>(verifierCodeAction, {});
  const erreur = activation.erreur ?? verification.erreur;

  if (activation.codes) {
    return (
      <main className="min-h-screen bg-surface-base text-ink flex items-center justify-center p-6">
        <div className={CARTE}>
          <h1 className="text-xl font-bold">Codes de secours</h1>
          <p className="text-sm text-ink-muted">Note-les maintenant : ils ne seront plus affichés. Chaque code ne sert qu&apos;une fois.</p>
          <ul className="grid grid-cols-2 gap-2 font-mono text-sm">
            {activation.codes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <a href="/admin" className={buttonClasses({ variant: "primary" })}>
            J&apos;ai noté mes codes
          </a>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-surface-base text-ink flex items-center justify-center p-6">
      <form action={enrolement ? activer : verifier} className={CARTE}>
        {enrolement ? (
          <>
            <h1 className="text-xl font-bold">Sécurise ton compte admin</h1>
            <p className="text-sm text-ink-muted">
              Scanne ce QR code avec ton application d&apos;authentification, puis saisis le code à 6 chiffres.
            </p>
            <svg
              viewBox={`0 0 ${enrolement.cote} ${enrolement.cote}`}
              className="w-52 h-52 self-center bg-white"
              role="img"
              aria-label="QR code à scanner"
              shapeRendering="crispEdges"
            >
              <path d={enrolement.trace} fill="#000000" />
            </svg>
            <p className="text-sm text-ink-muted">Ou saisis cette clé dans l&apos;application :</p>
            <p className="font-mono text-sm break-all">{enrolement.cle}</p>
          </>
        ) : (
          <>
            <h1 className="text-xl font-bold">Vérification en deux étapes</h1>
            <p className="text-sm text-ink-muted">Saisis le code à 6 chiffres de ton application, ou un code de secours.</p>
          </>
        )}
        {erreur === "refus" && <p className="text-sm text-warn">Code invalide.</p>}
        {erreur === "limite" && <p className="text-sm text-warn">Trop de demandes, réessaie plus tard.</p>}
        <label className="flex flex-col gap-1 text-sm">
          {enrolement ? "Code à 6 chiffres" : "Code"}
          <Input type="text" name="code" required autoComplete="one-time-code" maxLength={16} />
        </label>
        <SubmitButton pendingLabel="Vérification..." className={buttonClasses({ variant: "primary" })}>
          {enrolement ? "Activer" : "Valider"}
        </SubmitButton>
      </form>
    </main>
  );
}
