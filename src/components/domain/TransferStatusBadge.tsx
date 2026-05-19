import { Badge } from '@/components/ui/badge';
import { getTransferStatusPresentation } from '@/lib/domainStatusPresentation';

interface TransferStatusBadgeProps {
  status: string | null | undefined;
  className?: string;
}

export function TransferStatusBadge({ status, className }: TransferStatusBadgeProps) {
  const cfg = getTransferStatusPresentation(status);
  const Icon = cfg.icon;
  return (
    <Badge variant={cfg.variant} className={className}>
      <Icon className="h-3 w-3 mr-1" />
      {cfg.label}
    </Badge>
  );
}
