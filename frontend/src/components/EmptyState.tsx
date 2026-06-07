interface Props {
  icon?: string;
  title: string;
  description?: string;
  action?: { label: string; onClick: () => void };
}

export default function EmptyState({ icon = "♩", title, description, action }: Props) {
  return (
    <div className="py-12 flex flex-col items-center gap-3 text-center">
      <span className="text-4xl opacity-20 select-none">{icon}</span>
      <p className="text-sm font-medium text-muted">{title}</p>
      {description && (
        <p className="text-xs text-subtle max-w-xs">{description}</p>
      )}
      {action && (
        <button className="btn-primary mt-1 text-xs" onClick={action.onClick}>
          {action.label}
        </button>
      )}
    </div>
  );
}
