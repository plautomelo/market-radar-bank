import React from "react";
import { AlertTriangle } from "lucide-react";

export function InvestmentDisclaimerBanner({ className = "" }: { className?: string }) {
  return (
    <div
      role="note"
      className={`flex items-center gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200 ${className}`}
    >
      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
      <span>
        Conteúdo informativo, não é recomendação de investimento. Dados podem estar desatualizados; confira a data/hora de cada informação.
      </span>
    </div>
  );
}
