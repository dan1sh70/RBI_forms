// What cash can be put in or taken out for, and what money is spent on.
// `account` is the other side of the entry in the journal and trial balance.
export const CASH_IN_CATEGORIES = [
  { id: 'opening', label: 'Opening cash balance', account: 'Opening balance' },
  { id: 'bank_withdrawal', label: 'Withdrawn from bank', account: 'Bank' },
  { id: 'capital', label: 'Money put in by owner', account: "Owner's capital and drawings" },
  { id: 'party_in', label: 'Received from customer / party', account: 'Customers and parties' },
  { id: 'loan_in', label: 'Loan received', account: 'Loans' },
  { id: 'branch_in', label: 'Received from another branch', account: 'Branch cash transfers' },
  { id: 'excess', label: 'Extra cash found on counting', account: 'Cash short / excess' },
  { id: 'other_in', label: 'Other cash in', account: 'Other cash receipts and payments', needsNote: true }
];

export const CASH_OUT_CATEGORIES = [
  { id: 'bank_deposit', label: 'Deposited in bank', account: 'Bank' },
  { id: 'drawings', label: 'Taken out by owner', account: "Owner's capital and drawings" },
  { id: 'party_out', label: 'Paid to customer / party', account: 'Customers and parties' },
  { id: 'loan_out', label: 'Loan repaid', account: 'Loans' },
  { id: 'branch_out', label: 'Sent to another branch', account: 'Branch cash transfers' },
  { id: 'shortage', label: 'Cash short on counting', account: 'Cash short / excess' },
  { id: 'other_out', label: 'Other cash out', account: 'Other cash receipts and payments', needsNote: true }
];

export const EXPENSE_CATEGORIES = [
  ['rent', 'Rent'],
  ['salaries', 'Salaries and wages'],
  ['electricity', 'Electricity and water'],
  ['phone', 'Phone and internet'],
  ['travel', 'Travel and conveyance'],
  ['staff_welfare', 'Tea, food and staff welfare'],
  ['stationery', 'Printing and stationery'],
  ['courier', 'Courier and cash carrying'],
  ['repairs', 'Repairs and maintenance'],
  ['security', 'Security and insurance'],
  ['professional', 'Professional and audit fees'],
  ['licence', 'Licence and government fees'],
  ['commission_paid', 'Commission paid'],
  ['bank_charges', 'Bank charges and interest'],
  ['marketing', 'Advertising and marketing'],
  ['software', 'Software and equipment']
]
  .map(([id, label]) => ({ id, label, account: `Expense: ${label}` }))
  .concat({ id: 'other_expense', label: 'Other expense', account: 'Expense: Other', needsNote: true });

export const EXPENSE_MODES = ['Cash', 'Bank transfer', 'UPI', 'Card', 'Cheque'];

export const ENTRY_TYPES = {
  cash_in: { label: 'Cash in', prefix: 'CI', categories: CASH_IN_CATEGORIES },
  cash_out: { label: 'Cash out', prefix: 'CO', categories: CASH_OUT_CATEGORIES },
  expense: { label: 'Expense', prefix: 'EX', categories: EXPENSE_CATEGORIES }
};

export const categoryOf = (entry) => ENTRY_TYPES[entry.type]?.categories.find((c) => c.id === entry.category);
