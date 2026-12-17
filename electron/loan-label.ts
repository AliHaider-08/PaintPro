/** Positive entries create debt, negative entries settle it. */
export function loanLabel(customer: boolean, amount: number) {
  if (customer)
    return amount > 0 ? "Lent to customer" : "Repayment from customer";
  return amount > 0 ? "Borrowed from supplier" : "Repayment to supplier";
}
