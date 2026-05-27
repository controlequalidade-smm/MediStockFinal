import { Badge } from '@/components/ui/badge';

import {
  getRequisitionStatusMeta,
} from '@/domain/statusRegistry';

interface RequisitionStatusBadgeProps {
  status: string | null | undefined;
  className?: string;
}

export function RequisitionStatusBadge({
  status,
  className,
}: RequisitionStatusBadgeProps) {
  const meta = getRequisitionStatusMeta(status);

  const Icon = meta.icon;

  return (
    <Badge className={className ?? meta.color}>
      <Icon className="mr-1 h-3 w-3" />
      {meta.label}
    </Badge>
  );
}