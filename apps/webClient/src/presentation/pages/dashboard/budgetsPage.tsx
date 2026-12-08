import { HttpBudgetRepository } from "@adapters/http/budget.repository";
import {
  useFetchBudgets,
  useFetchReconciliation,
} from "@adapters/query/dashboard";
import { Budget } from "@domain/dashboard/budgets/budget.entity";
import { BudgetDetail } from "@presentation/components/dashboard/budgets/budget-detail";
import { BudgetList } from "@presentation/components/dashboard/budgets/budget-list";
import { BudgetModal } from "@presentation/components/dashboard/budgets/budget-modal";
import { BudgetReconciliationModal } from "@presentation/components/dashboard/budgets/budget-reconciliation-modal";
import BudgetsLoading from "@presentation/components/dashboard/budgets/budgets-loading";
import { ConfirmModal } from "@presentation/components/modal/confirm-modal";
import { ListChecks, Plus } from "@presentation/components/ui/animated-icons";
import { Button } from "@presentation/components/ui/button";
import { PageHeader } from "@presentation/components/ui/page-header";
import { RoutePaths } from "@presentation/utils/routes";
import { errorToast, successToast } from "@presentation/utils/toast";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router";

export default function BudgetsPage() {
  const { t } = useTranslation();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isReconcileOpen, setIsReconcileOpen] = useState(false);
  const [editSelectedBudget, setEditSelectedBudget] = useState<
    Budget | undefined
  >(undefined);
  const [selectedBudget, setSelectedBudget] = useState<Budget | undefined>(
    undefined,
  );
  const [budgetToDelete, setBudgetToDelete] = useState<number | null>(null);

  const queryClient = useQueryClient();

  const {
    data: budgets,
    isLoading,
    isSuccess: budgetsFetched,
    isRefetching,
    refetch: refetchBudgets,
  } = useFetchBudgets();
  const { data: reconciliation } = useFetchReconciliation();

  // NOTE: no early return before the hooks below — the loading guard must
  // stay after every hook or React sees a changing hook order when the
  // first fetch resolves ("Rendered more hooks than during the previous
  // render").
  useEffect(() => {
    if (selectedBudget && budgets) {
      const updatedBudget = budgets.find((b) => b.id === selectedBudget.id);
      if (updatedBudget) {
        setSelectedBudget(updatedBudget);
      } else {
        setSelectedBudget(undefined);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [budgets]);

  const handleCreateBudget = () => {
    setEditSelectedBudget(undefined);
    setIsModalOpen(true);
  };

  const handleEditBudget = (budget: Budget) => {
    setEditSelectedBudget(budget);
    setIsModalOpen(true);
  };

  const handleSelectBudget = (budget: Budget) => {
    setSelectedBudget(budgets?.find((b) => b.id === budget.id));
  };

  const { mutate: deleteBudget, isPending: isDeletingBudget } = useMutation({
    mutationKey: ["delete-budget"],
    mutationFn: HttpBudgetRepository.deleteBudget,
    onSuccess: (budgetId) => {
      setBudgetToDelete(null);
      if (selectedBudget?.id === budgetId) {
        setSelectedBudget(undefined);
      }
      successToast(t("budgets.deleteSuccess"), 3000, "budget-delete");
      queryClient.invalidateQueries({ queryKey: ["budgets"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setIsModalOpen(false);
    },
    onError: (error: unknown) => {
      const forbidden =
        (error as { response?: { status?: number } })?.response?.status === 403;
      errorToast(
        forbidden ? t("budgets.ownerOnlyAction") : t("budgets.deleteError"),
        3000,
        "budget-delete",
      );
    },
  });

  const handleDeleteBudget = (budgetId: string | number) => {
    setBudgetToDelete(Number(budgetId));
  };

  if (isLoading) {
    return <BudgetsLoading />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("budgets.title")}
        description={t("budgets.description")}
      >
        {reconciliation && reconciliation.total > 0 && (
          <Button
            variant="outline"
            onClick={() => setIsReconcileOpen(true)}
            className="gap-1"
          >
            <ListChecks className="h-4 w-4" />
            {t("budgets.reconcileWithCount", {
              total: reconciliation.total,
            })}
          </Button>
        )}
        <Button
          variant="primary"
          onClick={handleCreateBudget}
          className="gap-1"
        >
          <Plus className="h-4 w-4" />
          {t("budgets.createBudget")}
        </Button>
      </PageHeader>

      <div className="grid gap-6 md:grid-cols-3">
        {budgetsFetched && (
          <div className="md:col-span-1">
            <BudgetList
              budgets={budgets}
              isLoading={isLoading}
              onBudgetSelect={handleSelectBudget}
              onEditBudget={handleEditBudget}
              onDeleteBudget={handleDeleteBudget}
            />
          </div>
        )}
        <div className="md:col-span-2">
          {budgetsFetched && (
            <BudgetDetail
              onEditBudget={handleEditBudget}
              selectedBudget={selectedBudget}
              isRefreshed={isRefetching}
              refetchBudgets={refetchBudgets}
            />
          )}
        </div>
      </div>

      {/*
        The dashboard card gives the hint; the whole rule lives here so the
        card can stay short and the reader can audit the number in one place.
        `scroll-mt` keeps the heading visible when a bubble links to the anchor.
      */}
      <section
        id="ritmo-del-mes"
        className="glass-panel scroll-mt-24 rounded-xl p-6"
      >
        <h2 className="text-lg font-semibold">
          {t("budgets.monthPaceDetail.title")}
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          {t("budgets.monthPaceDetail.intro")}
        </p>
        <ul className="mt-4 space-y-2 text-sm text-slate-600 dark:text-slate-300">
          {(
            [
              "spent",
              "proportional",
              "projection",
              "savings",
              "shared",
            ] as const
          ).map((key) => (
            <li key={key}>
              <Trans
                i18nKey={`budgets.monthPaceDetail.${key}`}
                components={{
                  highlight: (
                    <strong className="font-semibold text-slate-900 dark:text-slate-100" />
                  ),
                }}
              />
            </li>
          ))}
        </ul>
        <Link
          to={`${RoutePaths.App}/${RoutePaths.Dashboard}`}
          className="mt-4 inline-flex text-sm font-medium text-teal-600 transition hover:text-teal-500 hover:underline dark:text-teal-300"
        >
          {t("budgets.monthPaceDetail.backToDashboard")}
        </Link>
      </section>

      <BudgetModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        budget={editSelectedBudget}
        refetchBudgets={refetchBudgets}
      />

      <BudgetReconciliationModal
        isOpen={isReconcileOpen}
        onClose={() => setIsReconcileOpen(false)}
      />

      <ConfirmModal
        isOpen={budgetToDelete !== null}
        onClose={() => setBudgetToDelete(null)}
        title={t("budgets.deleteTitle")}
        description={t("budgets.deleteConfirm")}
        cancelLabel={t("common.cancel")}
        confirmLabel={t("common.delete")}
        isPending={isDeletingBudget}
        onConfirm={() => {
          if (budgetToDelete !== null) deleteBudget(budgetToDelete);
        }}
      />
    </div>
  );
}
