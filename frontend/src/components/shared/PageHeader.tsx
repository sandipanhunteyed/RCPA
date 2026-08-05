"use client";

/** Single title-owner for a page's content area, sitting below AppShell's compact breadcrumb
 * strip. Introduced so pages stop rendering their own ad hoc `<h2>` under AppShell's `<h1>` --
 * that stacking (Workspace / Masters / Master Data Management, repeated again in a table
 * header) was the concrete "duplicate header" complaint, not just a styling inconsistency. */
export function PageHeader({
  title,
  description,
  actions,
  meta,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  meta?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0">
        <h2 className="text-2xl font-black tracking-tight text-brand-900 dark:text-brand-200">{title}</h2>
        {description && <p className="muted-copy mt-1 max-w-2xl">{description}</p>}
        {meta && <div className="mt-2">{meta}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
