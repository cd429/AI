// Breadcrumbs are accepted for compatibility but not shown: the short sidebar already says where you are.
export function PageHeader({ title, description, actions }: { title: React.ReactNode; description?: React.ReactNode; crumbs?: { href?: string; label: string }[]; actions?: React.ReactNode }) {
  return (
    <div className="mb-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {description ? <p className="mt-1.5 max-w-2xl text-[15px] text-fg-2">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </div>
  );
}
