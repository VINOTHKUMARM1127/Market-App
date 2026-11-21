export function StatusBadge({ status }) {
  const config = {
    // Order statuses
    pending:          { label: 'Pending',          className: 'badge-warning' },
    confirmed:        { label: 'Confirmed',        className: 'badge-info' },
    processing:       { label: 'Processing',       className: 'badge-info' },
    ready:            { label: 'Ready',             className: 'badge-success' },
    out_for_delivery: { label: 'Out for Delivery',  className: 'badge-info' },
    delivered:        { label: 'Delivered',          className: 'badge-success' },
    cancelled:        { label: 'Cancelled',          className: 'badge-danger' },
    // Store statuses
    approved:         { label: 'Approved',           className: 'badge-success' },
    rejected:         { label: 'Rejected',           className: 'badge-danger' },
    // KYC statuses
    // Payment statuses
    captured:         { label: 'Captured',           className: 'badge-success' },
    failed:           { label: 'Failed',             className: 'badge-danger' },
    refunded:         { label: 'Refunded',           className: 'badge-warning' },
    awaiting_payment: { label: 'Awaiting Payment',   className: 'badge-warning' },
    cod:              { label: 'COD',                className: 'badge-info' },
    // Commission statuses
    accrued:          { label: 'Accrued',             className: 'badge-warning' },
    settled:          { label: 'Settled',             className: 'badge-success' },
    // Settlement statuses
    paid:             { label: 'Paid',               className: 'badge-success' },
    // Agreement statuses
    active:           { label: 'Active',             className: 'badge-success' },
    paused:           { label: 'Paused',             className: 'badge-warning' },
    terminated:       { label: 'Terminated',         className: 'badge-danger' },
    // Verification
    verified:         { label: 'Verified',           className: 'badge-success' },
    non_verified:     { label: 'Non-verified',       className: 'badge-neutral' },
    // Service/Workforce
    contacted:        { label: 'Contacted',          className: 'badge-info' },
    in_progress:      { label: 'In Progress',        className: 'badge-info' },
    completed:        { label: 'Completed',          className: 'badge-success' },
    // Fulfillment mode
    self_fulfilled:   { label: 'Self Fulfilled',     className: 'badge-info' },
    commission_only:  { label: 'Commission Only',    className: 'badge-warning' },
    // Delivery mode
    general:          { label: 'General Delivery Partners', className: 'badge-info' },
    own:              { label: 'Own Delivery Partners',     className: 'badge-warning' },
    // Order source
    owner_stock:      { label: 'Owner Stock',        className: 'badge-info' },
    partner_self:     { label: 'Partner Self',       className: 'badge-success' },
    partner_commission: { label: 'Partner Commission', className: 'badge-warning' },
  };

  const { label, className } = config[status] || { label: status, className: 'badge-neutral' };

  return <span className={`badge ${className}`}>{label}</span>;
}

export function SectionBadge({ section, color }) {
  const name = typeof section === 'object' && section !== null ? section.name : section;
  const themeColor = (typeof section === 'object' && section !== null ? section.theme_color : null) || color;

  if (themeColor) {
    return (
      <span
        className="badge font-medium"
        style={{
          backgroundColor: `${themeColor}20`,
          color: themeColor,
          borderColor: `${themeColor}40`,
        }}
      >
        {name}
      </span>
    );
  }

  return (
    <span className="badge badge-neutral">
      {name}
    </span>
  );
}

