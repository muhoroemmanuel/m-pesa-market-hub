export function PanelHeader({ eyebrow, title, children }: { eyebrow: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 py-6 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-gold">{eyebrow}</p>
        <h1 className="text-3xl font-extrabold sm:text-4xl">{title}</h1>
      </div>
      {children}
    </div>
  );
}
