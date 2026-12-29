// Everything the public site says, in one place. The pages, the meta tags, the structured data,
// sitemap.xml, robots.txt and llms.txt are all made from this file, so they can never disagree.
// Only describe what the app really does. Structured data must match the text people see.
export const SITE = {
  url: 'https://holdonn.com',
  name: 'HoldOnn',
  tagline: 'Forex billing and RBI documents',
  description:
    'HoldOnn is web-based forex billing software for Indian money changers (FFMCs and Authorised Dealers): tax invoices, Form A2, FEMA declarations, RBI FLM reports and live currency stock.',
  ogImage: '/og-image.png',
  // Fill these in to show them in the footer and in the Organization data. Blank = not shown.
  contactEmail: '',
  contactPhone: ''
};

export const PAGES = [
  {
    path: '/',
    crumb: 'Home',
    updated: '2026-12-20',
    title: 'Forex Billing Software for Money Changers | HoldOnn',
    description:
      'Forex billing software for FFMCs and money changers in India. Issue tax invoices with Form A2 and FEMA declaration, run RBI FLM reports and track currency stock.',
    h1: 'Forex billing software for money changers in India',
    intro:
      'HoldOnn is web-based software for full fledged money changers (FFMCs) and Authorised Dealers. It makes the bill, Form A2 and FEMA declaration together, keeps currency stock by branch, and builds the RBI FLM reports from the same entries.',
    sections: [
      {
        heading: 'One entry, every document',
        body: ['Counter staff enter a sale or purchase of foreign currency once. HoldOnn uses that entry for the printed bill, the stock ledger and the reports, so nothing is typed again at the end of the day.'],
        points: [
          'A 4-page A4 bill: tax invoice and cash memo, Form A2, annexure and FEMA declaration',
          'GST on the forex value of supply, and TCS by purpose and PAN, worked out on the bill',
          'Bank note buy and sell memos for deals with other dealers and banks'
        ]
      },
      {
        heading: 'Built for a busy counter',
        body: ['The bill screen works from the keyboard: Enter moves to the next field, and one shortcut issues the bill, prints it and opens the next one. Staff can also scan a PAN card or passport to fill in customer details.'],
        points: []
      },
      {
        heading: 'Control across branches',
        body: ['Each branch has its own counters, stock and staff. Roles decide who can issue, reverse or approve, and staff see only their own branch. Closing the day or locking a financial year stops later changes to those dates.'],
        points: []
      }
    ],
    faqs: [
      {
        q: 'What is HoldOnn?',
        a: 'HoldOnn is web-based forex billing software for money changers in India. It issues bills with Form A2 and the FEMA declaration, tracks foreign currency stock, and prepares RBI FLM reports.'
      },
      {
        q: 'Who is HoldOnn for?',
        a: 'It is for businesses that buy and sell foreign currency in India: full fledged money changers (FFMCs), Authorised Dealers and their franchisees, with one branch or several.'
      }
    ]
  },
  {
    path: '/features',
    crumb: 'Features',
    updated: '2026-12-20',
    title: 'Features: Forex Billing, RBI Reports and Stock | HoldOnn',
    description:
      'See what HoldOnn does for a forex counter: billing, Form A2 and FEMA declarations, RBI FLM reports, LRS and TCS checks, currency stock and dealer bills.',
    h1: 'What HoldOnn does for a forex business',
    intro: 'HoldOnn covers the daily work of a money changer, from the first customer bill to the monthly RBI statement. Choose a topic to see how it works.',
    listFeatures: true,
    sections: [
      {
        heading: 'Also included',
        body: [],
        points: [
          'Roles for administrators, branch managers, counter staff and agents',
          'Day-end close and financial-year locks, reopened only with a reason',
          'Customer KYC with PAN, passport and risk category checks',
          'Payment split by cash, card, cheque and bank transfer, with cash limit checks',
          'Installs as an app on phones, tablets and computers'
        ]
      }
    ],
    faqs: []
  },
  {
    path: '/features/forex-billing',
    crumb: 'Forex billing',
    updated: '2026-12-20',
    title: 'Forex Billing and Tax Invoice Software | HoldOnn',
    description:
      'Make forex tax invoices for currency notes, cards and travellers cheques, with GST, TCS and payment modes on the bill. Issue, print and start the next one quickly.',
    h1: 'Forex billing and tax invoices',
    intro: 'Bill the sale or purchase of currency notes, forex cards and travellers cheques, with several currencies on one bill. HoldOnn works out the tax and prints the full set of papers.',
    sections: [
      {
        heading: 'What goes on the bill',
        body: [],
        points: [
          'Buy and sell rates for each currency, with commission per line',
          'GST on the value of supply under CGST Rule 32(2)(b), as CGST and SGST or as IGST',
          'TCS by purpose, using rules your administrator can edit',
          'Cash, card, cheque and bank transfer receipts shown separately'
        ]
      },
      {
        heading: 'Fast at the counter',
        body: ['Enter moves through the form, the screen lists what is still missing, and a shortcut issues, prints and opens the next bill. A regular customer’s last bill can be repeated.'],
        points: []
      },
      {
        heading: 'Corrections stay on record',
        body: ['An issued bill is reversed with a reason instead of being edited. The stock and report totals follow, and the reversed bill still shows in the registers.'],
        points: []
      }
    ],
    faqs: [
      {
        q: 'How is GST calculated on foreign currency exchange?',
        a: 'GST applies to a value of supply worked out under CGST Rule 32(2)(b), not to the whole amount exchanged. HoldOnn calculates that value, adds any commission, and shows the GST on the bill.'
      },
      {
        q: 'Can one bill have more than one currency?',
        a: 'Yes. A bill can hold several currencies, each with its own quantity, rate and commission.'
      }
    ]
  },
  {
    path: '/features/form-a2-fema-declaration',
    crumb: 'Form A2 and FEMA declaration',
    updated: '2026-12-20',
    title: 'Form A2 and FEMA Declaration Printing | HoldOnn',
    description:
      'Print Form A2, the annexure and the FEMA declaration with each forex bill. Customer, currency and purpose code details are filled in from the bill.',
    h1: 'Form A2 and FEMA declaration with every bill',
    intro: 'HoldOnn fills in Form A2, the annexure and the FEMA declaration from the bill. Staff do not write the customer’s details out again by hand.',
    sections: [
      {
        heading: 'Filled in from the bill',
        body: [],
        points: [
          'Customer name, address, PAN and passport details',
          'Currency, amount and rupee value',
          'The purpose code selected for the transaction',
          'Earlier LRS purchases this financial year that are recorded in HoldOnn'
        ]
      },
      {
        heading: 'One A4 set',
        body: ['The tax invoice, Form A2, annexure and FEMA declaration come out as one 4-page A4 PDF, ready to print and sign.'],
        points: []
      }
    ],
    faqs: [
      {
        q: 'What is Form A2?',
        a: 'Form A2 is the application and declaration a person in India gives when buying foreign exchange. It records the applicant, the amount and the purpose of the transaction.'
      },
      {
        q: 'Does HoldOnn fill Form A2 automatically?',
        a: 'Yes. HoldOnn fills Form A2 from the details on the bill. The customer still checks and signs it.'
      }
    ]
  },
  {
    path: '/features/rbi-flm-reports',
    crumb: 'RBI FLM reports',
    updated: '2026-12-20',
    title: 'RBI FLM Reports Software: FLM 1 to FLM 8 | HoldOnn',
    description:
      'Prepare FLM 1 to FLM 8 and a quarterly CN summary from your bills and stock ledger, for one branch or all branches. View each report on screen and export it to Excel or PDF.',
    h1: 'RBI FLM reports, from FLM 1 to FLM 8',
    intro: 'HoldOnn builds the FLM registers and statements from issued bills and the stock ledger. Pick the branch and period, check the report on screen, then export it to Excel or PDF.',
    sections: [
      {
        heading: 'Reports included',
        body: [],
        table: {
          head: ['Report', 'Name in HoldOnn', 'Period'],
          rows: [
            ['FLM 1', 'Daily Sale Purchase Summary', 'Day'],
            ['FLM 2', 'Encashed TC Balance', 'Day'],
            ['FLM 3', 'Public Purchase', 'Date range'],
            ['FLM 4', 'Bulk Purchase', 'Date range'],
            ['FLM 5', 'Retail Sale Details of Passenger', 'Date range'],
            ['FLM 6', 'Bulk Sale', 'Date range'],
            ['FLM 7', 'Surrender Statement', 'Date range'],
            ['FLM 8', 'Monthly Sale Purchase Summary, and Monthly CN Summary (New Format)', 'Month'],
            ['Quarterly', 'Quarterly CN Summary (New Format)', 'Quarter']
          ]
        }
      },
      {
        heading: 'Figures you can trace',
        body: ['Opening and closing balances come from the stock ledger, and each purchase or sale comes from an issued bill. Leave the branch blank for a consolidated report. Reversed bills are taken out of the totals.'],
        points: []
      }
    ],
    faqs: [
      {
        q: 'What are FLM reports?',
        a: 'FLM reports are the registers and statements that RBI prescribes for money changers. They record daily balances, purchases and sales of foreign currency, and a monthly summary in FLM 8.'
      },
      {
        q: 'Does HoldOnn file FLM 8 with RBI?',
        a: 'No. HoldOnn prepares the figures and exports them to Excel or PDF. Your team checks and submits the return to RBI.'
      }
    ]
  },
  {
    path: '/features/lrs-tcs',
    crumb: 'LRS and TCS checks',
    updated: '2026-12-20',
    title: 'LRS Limit and TCS Calculation for Forex Sales | HoldOnn',
    description:
      'Check a customer’s LRS use by PAN and calculate TCS by purpose while making the forex bill. HoldOnn stops a bill that would cross the yearly limit.',
    h1: 'LRS limit and TCS checks on each sale',
    intro: 'HoldOnn adds up a customer’s purchases by PAN for the financial year while the bill is being made. Staff see the LRS amount used and the TCS due before they issue it.',
    sections: [
      {
        heading: 'LRS use by PAN',
        body: ['Each sale to a resident is converted to US dollars and added to that PAN’s total for the year, across all your branches. A bill that would cross the limit set in HoldOnn (USD 250,000 by default) is stopped.'],
        points: []
      },
      {
        heading: 'TCS by purpose',
        body: ['TCS depends on the purpose and on the yearly total for the PAN. The thresholds and rates are settings, so your administrator can update them when the law changes.'],
        points: []
      },
      {
        heading: 'What the check covers',
        body: ['HoldOnn counts purchases recorded in your own company’s account. Purchases made from another dealer or bank are not known to it, so the customer’s declaration is still needed.'],
        points: []
      }
    ],
    faqs: [
      {
        q: 'What is the LRS limit?',
        a: 'Under RBI’s Liberalised Remittance Scheme, a resident individual can remit up to USD 250,000 in a financial year (April to March) for permitted purposes.'
      },
      {
        q: 'Can the TCS rates be changed?',
        a: 'Yes. An administrator can edit the TCS thresholds and rates for each purpose in Settings.'
      }
    ]
  },
  {
    path: '/features/currency-stock',
    crumb: 'Currency stock',
    updated: '2026-12-20',
    title: 'Foreign Currency Stock Management Software | HoldOnn',
    description:
      'Track foreign currency stock by branch, currency and instrument. Each bill and branch transfer updates the ledger, and the day-end close keeps the balance.',
    h1: 'Foreign currency stock by branch',
    intro: 'HoldOnn keeps a running ledger of currency notes, cards and travellers cheques for each branch. Issuing a bill updates the stock straight away.',
    sections: [
      {
        heading: 'Every movement in one ledger',
        body: [],
        points: ['Purchases and sales from issued bills', 'Transfers between branches', 'Opening balances and reversals', 'Low-stock flags on the dashboard']
      },
      {
        heading: 'Day-end close',
        body: ['Closing the day saves the closing stock and stops new bills or stock entries on that date. Reopening a day needs permission and a reason.'],
        points: []
      }
    ],
    faqs: [
      {
        q: 'Can I see stock for each branch separately?',
        a: 'Yes. Stock is kept by branch, currency and instrument, and the dashboard shows live balances for each branch.'
      }
    ]
  },
  {
    path: '/features/dealer-bills',
    crumb: 'Dealer and bulk bills',
    updated: '2026-12-20',
    title: 'Bulk Forex Bills Between Dealers and FFMCs | HoldOnn',
    description:
      'Record bulk currency purchases and sales with FFMCs, banks and other dealers. Print a one-page purchase or sell memo and keep the stock and registers up to date.',
    h1: 'Bulk bills between dealers',
    intro: 'Buy from and sell to other FFMCs, Authorised Dealer banks and franchisees using a separate bill made for dealer transactions.',
    sections: [
      {
        heading: 'A bill made for dealer deals',
        body: [],
        points: [
          'Saved dealers and banks with GSTIN, PAN and RBI licence details',
          'Several currencies on one bill, with rates to six decimals',
          'NEFT, RTGS or cheque reference',
          'A one-page A4 bank notes purchase or sell memo'
        ]
      },
      {
        heading: 'Same ledger, same reports',
        body: ['Dealer bills move the same stock as counter bills and appear in the FLM 4 and FLM 6 reports.'],
        points: []
      }
    ],
    faqs: [
      {
        q: 'Is GST charged when one authorised dealer sells currency to another?',
        a: 'Sale or purchase of foreign currency among authorised dealers is exempt from GST under Notification 12/2017-Central Tax (Rate). HoldOnn prints these deals as a Bill of Supply with no tax.'
      }
    ]
  },
  {
    path: '/faq',
    crumb: 'Questions',
    updated: '2026-12-20',
    title: 'Questions About Forex Billing Software | HoldOnn',
    description:
      'Answers about HoldOnn forex billing software: who it is for, FLM reports, Form A2, e-invoices, branches, data separation and the devices it runs on.',
    h1: 'Questions about HoldOnn',
    intro: 'Short answers to what money changers ask about forex billing software.',
    sections: [],
    faqs: [
      { q: 'What is forex billing software?', a: 'Forex billing software is used by money changers to bill the purchase and sale of foreign currency. It also keeps currency stock and the records that RBI and tax rules ask for.' },
      { q: 'Does HoldOnn need to be installed?', a: 'No. HoldOnn runs in a web browser on a computer, tablet or phone. It can also be installed as an app from the browser.' },
      { q: 'Which RBI reports does HoldOnn make?', a: 'HoldOnn makes FLM 1 to FLM 8 and a quarterly CN summary, with export to Excel and PDF. It also has a report of transactions above a chosen US dollar amount.' },
      { q: 'Can it handle several branches?', a: 'Yes. Each branch has its own counters, users and stock. Reports can be run for one branch or for the whole company.' },
      { q: 'Can staff see another branch’s bills?', a: 'No. Staff see the bills and stock of their own branch. One exception is the yearly LRS and TCS total, which is worked out by PAN across the company.' },
      { q: 'Is one company’s data separate from another’s?', a: 'Yes. Every company’s bills, customers, stock, branches and users are visible only to that company’s own users.' },
      { q: 'Does HoldOnn support GST e-invoices?', a: 'HoldOnn can print the IRN and QR code on bills to GST-registered customers. Live e-invoicing needs a connection to the government’s Invoice Registration Portal or a GSP.' },
      { q: 'Is HoldOnn run or approved by RBI?', a: 'No. HoldOnn is independent software and is not affiliated with the Reserve Bank of India. Each business remains responsible for its own compliance and filings.' }
    ]
  }
];

export const FEATURE_PAGES = PAGES.filter((p) => p.path.startsWith('/features/'));
export const cleanPath = (pathname) => pathname.replace(/\/+$/, '') || '/';
export const findPage = (pathname) => PAGES.find((p) => p.path === cleanPath(pathname));
export const absoluteUrl = (path) => `${SITE.url}${path}`;

/** Home > Features > This page. Used by the visible trail and by the BreadcrumbList data. */
export const breadcrumbs = (page) => {
  const trail = [PAGES[0]];
  if (page.path.startsWith('/features/')) trail.push(findPage('/features'));
  if (page.path !== '/') trail.push(page);
  return trail.map((p) => ({ name: p.crumb, path: p.path }));
};
