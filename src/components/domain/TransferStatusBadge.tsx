import { Badge } from '@/components/ui/badge';

import {
  getTransferStatusMeta,
} from '@/domain/statusRegistry';

interface TransferStatusBadgeProps {
  status: string | null | undefined;
  className?: string;
}

export function TransferStatusBadge({
  status,
  className,
}: TransferStatusBadgeProps) {
  const meta = getTransferStatusMeta(status);

  const Icon = meta.icon;

  return (
    <Badge
      variant={meta.variant}
      className={className}
    >
      <Icon className="mr-1 h-3 w-3" />
      {meta.label}
    </Badge>
  );
}