import { FinanceEmailTemplateManager } from '@/pages/finance/FinanceEmailTemplateModal';

export default function AdminEmailTemplate() {
  return (
    <div className="p-3 md:p-6 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-base font-semibold text-white">Email Template</h1>
      </div>

      <FinanceEmailTemplateManager mode="page" />
    </div>
  );
}
