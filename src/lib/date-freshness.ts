export function formatObservedAt(observedAt?: string | null): {
  text: string;
  isAmber: boolean;
  hours: number | null;
} {
  if (!observedAt) {
    return { text: "Sem coleta recente", isAmber: true, hours: null };
  }
  const t = new Date(observedAt).getTime();
  if (isNaN(t)) {
    return { text: "Sem coleta recente", isAmber: true, hours: null };
  }
  const diffHours = (Date.now() - t) / (1000 * 60 * 60);
  const isAmber = diffHours > 24;

  if (diffHours < 1) {
    const mins = Math.max(1, Math.floor(diffHours * 60));
    return { text: `atualizado há ${mins} min`, isAmber, hours: diffHours };
  }
  const hours = Math.floor(diffHours);
  return { text: `atualizado há ${hours}h`, isAmber, hours: diffHours };
}
