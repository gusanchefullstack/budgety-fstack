import Link from "next/link";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState, ImportButton, listOf, NoMatches } from "@/components/lists/ListStates";
import { ListToolbar, type ToolbarFilter } from "@/components/lists/ListToolbar";
import { Pagination } from "@/components/lists/Pagination";
import type { SelectOption } from "@/components/common/NativeSelect";

type EntityListLayoutProps = {
  title: string;
  description: string;
  addHref: string;
  addLabel: string;
  // Rows the user has at all (any status); 0 shows the empty state instead of the controls.
  totalOwned: number;
  empty: { icon: LucideIcon; title: string; description: string };
  toolbar: {
    params: Record<string, string>;
    searchLabel: string;
    filters: ToolbarFilter[];
    dateFilters?: { key: string; label: string }[];
    sortOptions: SelectOption[];
    sortValue: string;
  };
  page: number;
  size: number;
  total: number;
  noun: { one: string; other: string };
  clearHref: string;
  // Lists that can't be imported (budgets) show only the add link.
  importable?: boolean;
  // Another way to start shown in the empty state (D-147: Providers' nearby suggestions).
  emptyAction?: ReactNode;
  // Another header action, before Import.
  headerAction?: ReactNode;
  // Shown between the header and the toolbar (the S-12 tabs).
  beforeToolbar?: ReactNode;
  // Replaces "No matches" when the current view is empty without any filter (an empty S-12 tab).
  emptyView?: ReactNode;
  children: ReactNode;
};

// S-14 / S-16 / S-18 (spec §5.4 lists).
export function EntityListLayout(props: EntityListLayoutProps): ReactNode {
  const {
    title,
    description,
    addHref,
    addLabel,
    totalOwned,
    empty,
    toolbar,
    total,
    importable = true,
  } = props;
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">{title}</h1>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        {totalOwned > 0 ? (
          <div className="flex flex-wrap gap-2">
            {props.headerAction}
            {importable ? <ImportButton from={listOf(addHref)} /> : null}
            <Link href={addHref} className={buttonVariants({ variant: "default" })}>
              {addLabel}
            </Link>
          </div>
        ) : null}
      </header>
      {totalOwned === 0 ? (
        <EmptyState
          icon={empty.icon}
          title={empty.title}
          description={empty.description}
          addHref={addHref}
          addLabel={importable ? undefined : addLabel}
          extra={props.emptyAction}
        />
      ) : (
        <>
          {props.beforeToolbar}
          <ListToolbar {...toolbar} />
          {total === 0 ? (
            (props.emptyView ?? <NoMatches clearHref={props.clearHref} />)
          ) : (
            <>
              {props.children}
              <Pagination
                params={toolbar.params}
                page={props.page}
                size={props.size}
                total={total}
                noun={props.noun}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}
