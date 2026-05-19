import { Badge } from '@/components/ui/badge';
import { getRequisitionStatusPresentation } from '@/lib/domainStatusPresentation';

interface RequisitionStatusBadgeProps {
  status: string | null | undefined;
  className?: string;
}

export function RequisitionStatusBadge({ status, className }: RequisitionStatusBadgeProps) {
  const cfg = getRequisitionStatusPresentation(status);
  const Icon = cfg.icon;
  return (
    <Badge className={className ?? cfg.color}>
      <Icon className="h-3 w-3 mr-1" />
      {cfg.label}
    </Badge>
  );
}
