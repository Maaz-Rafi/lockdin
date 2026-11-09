// ============================================
// LOCKD.IN — RAG Knowledge Base & Document Index
// Grounded academic chunks for TAPMI BBA Semester 1
// ============================================

import { StudyCitation, FlashcardItem, PracticeQuestionItem, ProblemSolverItem, StudioToolType } from '@/types';

export interface IndexedChunk {
  id: string;
  resourceId: string;
  documentTitle: string;
  subjectCode: string;
  subjectName: string;
  unit: string;
  pageNumber: number;
  sectionTitle: string;
  content: string;
  keywords: string[];
}

export const INDEXED_CHUNKS: IndexedChunk[] = [
  // --- Resource 1: Financial Accounting Unit 1 ---
  {
    id: 'chunk-fa-1',
    resourceId: 'res-1',
    documentTitle: 'Unit 1: Dual Aspect Mechanics & Rules of Debit-Credit.pdf',
    subjectCode: 'BBA101',
    subjectName: 'Financial Accounting',
    unit: 'Unit 1',
    pageNumber: 4,
    sectionTitle: 'The Fundamental Accounting Equation',
    content: `The entire framework of double-entry bookkeeping rests on the fundamental accounting equation:
Assets = Liabilities + Capital (Owner's Equity).
Every transaction has a dual effect that maintains this equality. An increase in an asset must be financed by either an increase in liability, an increase in owner's capital, or an equivalent decrease in another asset.
Example: Purchasing inventory for cash Rs 50,000 causes an increase in Asset (Inventory/Purchases) and an equal decrease in Asset (Cash), keeping Total Assets and the equation intact.`,
    keywords: ['accounting equation', 'assets', 'liabilities', 'capital', 'equity', 'dual aspect', 'balance sheet equation'],
  },
  {
    id: 'chunk-fa-2',
    resourceId: 'res-1',
    documentTitle: 'Unit 1: Dual Aspect Mechanics & Rules of Debit-Credit.pdf',
    subjectCode: 'BBA101',
    subjectName: 'Financial Accounting',
    unit: 'Unit 1',
    pageNumber: 8,
    sectionTitle: 'Traditional vs Modern Rules of Debit and Credit',
    content: `Traditional Classification:
1. Real Accounts (Tangible/Intangible Assets): Debit what comes in, Credit what goes out.
2. Personal Accounts (Persons, Debtors, Creditors, Bank): Debit the receiver, Credit the giver.
3. Nominal Accounts (Expenses, Losses, Incomes, Gains): Debit all expenses and losses, Credit all incomes and gains.

Modern Classification (CLEAR framework):
• Capital: Credit increase, Debit decrease.
• Liabilities: Credit increase, Debit decrease.
• Expenses: Debit increase, Credit decrease.
• Assets: Debit increase, Credit decrease.
• Revenue: Credit increase, Debit decrease.`,
    keywords: ['golden rules', 'debit', 'credit', 'nominal accounts', 'real accounts', 'personal accounts', 'modern rules', 'clear'],
  },
  {
    id: 'chunk-fa-3',
    resourceId: 'res-1',
    documentTitle: 'Unit 1: Dual Aspect Mechanics & Rules of Debit-Credit.pdf',
    subjectCode: 'BBA101',
    subjectName: 'Financial Accounting',
    unit: 'Unit 1',
    pageNumber: 15,
    sectionTitle: 'Worked Adjustment Examples: Discounts & Drawings',
    content: `Critical Exam Rules:
1. Trade Discount: Allowed on catalog price for bulk volume. Trade discount is NEVER recorded in the books of accounts; purchases or sales are booked at net invoice price.
2. Cash Discount: Allowed for prompt settlement within the credit period. ALWAYS recorded in books (Debit Discount Allowed A/c for seller, Credit Discount Received A/c for buyer).
3. Drawings: When proprietor withdraws goods or cash for personal use or pays personal life insurance/income tax from the firm:
Debit Drawings A/c | Credit Cash A/c (or Purchases A/c if goods withdrawn at cost).`,
    keywords: ['trade discount', 'cash discount', 'drawings', 'proprietor', 'income tax', 'journal entries', 'adjustments'],
  },
  {
    id: 'chunk-fa-4',
    resourceId: 'res-1',
    documentTitle: 'Unit 1: Dual Aspect Mechanics & Rules of Debit-Credit.pdf',
    subjectCode: 'BBA101',
    subjectName: 'Financial Accounting',
    unit: 'Unit 1',
    pageNumber: 22,
    sectionTitle: 'Capital vs Revenue Expenditure & Fixed Asset Installation',
    content: `All costs incurred to bring an asset to its location and working condition for its intended commercial use MUST be capitalized into the Asset Account.
Rule: Wages paid for the erection of new machinery, freight, transit insurance, and trial run costs are debited to Machinery Account, NOT to Revenue Wage Expense.
Similarly, brokerage paid on acquiring land is debited to Land Account. Subsequent routine repairs after commissioning are charged to Revenue Repair Expense.`,
    keywords: ['capital expenditure', 'revenue expenditure', 'machinery installation', 'capitalized', 'freight', 'repairs'],
  },

  // --- Resource 2: Business Mathematics Formula Sheet ---
  {
    id: 'chunk-bm-1',
    resourceId: 'res-2',
    documentTitle: 'Financial Mathematics Formula Cheat Sheet.pdf',
    subjectCode: 'BBA102',
    subjectName: 'Business Mathematics & Statistics',
    unit: 'Unit 2',
    pageNumber: 2,
    sectionTitle: 'Compound Interest & Nominal vs Effective Rate',
    content: `Compound Amount Formula: A = P * (1 + r/m)^(m * t)
Where:
P = Principal investment
r = Annual nominal interest rate
m = Compounding frequency per year (1 for annual, 2 for semi-annual, 4 for quarterly, 12 for monthly)
t = Number of years

Effective Annual Rate (EAR):
EAR = (1 + r/m)^m - 1
EAR reflects the true annual return earned due to intra-year compounding. When m increases, EAR increases towards continuous compounding: A = P * e^(r*t).`,
    keywords: ['compound interest', 'effective annual rate', 'ear', 'annuity', 'compounding frequency', 'nominal rate'],
  },
  {
    id: 'chunk-bm-2',
    resourceId: 'res-2',
    documentTitle: 'Financial Mathematics Formula Cheat Sheet.pdf',
    subjectCode: 'BBA102',
    subjectName: 'Business Mathematics & Statistics',
    unit: 'Unit 2',
    pageNumber: 5,
    sectionTitle: 'Ordinary Annuities & Present Value for Loan Amortization',
    content: `Ordinary Annuity (payments made at end of each period):
Present Value of Ordinary Annuity (PV):
PV = PMT * [ (1 - (1 + i)^(-n)) / i ]

Where:
PMT = Periodic payment amount
i = Periodic interest rate (r / m)
n = Total number of payment periods (m * t)

Perpetuity (infinite stream of regular cash flows):
Present Value of Perpetuity: PV = PMT / i`,
    keywords: ['annuity', 'present value', 'perpetuity', 'loan amortization', 'pmt', 'interest rate'],
  },
  {
    id: 'chunk-bm-3',
    resourceId: 'res-2',
    documentTitle: 'Financial Mathematics Formula Cheat Sheet.pdf',
    subjectCode: 'BBA102',
    subjectName: 'Business Mathematics & Statistics',
    unit: 'Unit 2',
    pageNumber: 11,
    sectionTitle: 'Calculus Optimization for Business Profit Maximization',
    content: `Profit Maximization Rule:
Total Profit Function: P(x) = R(x) - C(x)
Where R(x) is Total Revenue (Price * Quantity) and C(x) is Total Cost.

First Order Condition (Stationary Point):
dP/dx = R'(x) - C'(x) = 0  =>  MR(x) = MC(x) (Marginal Revenue = Marginal Cost).

Second Order Condition (Sufficiency for Maximum):
d^2P/dx^2 < 0  =>  R''(x) - C''(x) < 0  =>  Slope of MR must be less than slope of MC.`,
    keywords: ['calculus', 'optimization', 'profit maximization', 'marginal cost', 'marginal revenue', 'first derivative', 'second derivative'],
  },

  // --- Resource 3: Mid-Term Exam Paper ---
  {
    id: 'res-3-chunk-1',
    resourceId: 'res-3',
    documentTitle: 'BBA Mid-Term Question Paper (Autumn 2024 with Marking Key).pdf',
    subjectCode: 'BBA101',
    subjectName: 'Financial Accounting',
    unit: 'Unit 1 & 2',
    pageNumber: 3,
    sectionTitle: 'Depreciation Methods: SLM vs WDV Marking Rubric',
    content: `Question 4 (10 Marks): Compare Straight Line Method (SLM) and Written Down Value (WDV) Method of Depreciation.
Marking Scheme:
1. Base of Calculation (2 marks): SLM calculates depreciation on Original Historical Cost; WDV calculates on reducing Book Value at beginning of each year.
2. Annual Depreciation Amount (2 marks): Constant under SLM; declining each year under WDV.
3. Total Burden on P&L (2 marks): Under SLM, total annual charge (Depreciation + Repair) increases over time as repairs grow. Under WDV, total charge remains balanced because decreasing depreciation offsets rising repair costs.
4. Tax Acceptance (2 marks): Indian Income Tax Act recognizes WDV for block of assets (Section 32); SLM generally not accepted except for power utilities.
5. Scrap Value (2 marks): Asset value can become exactly zero under SLM; asset book value never reaches absolute zero under WDV mathematically.`,
    keywords: ['depreciation', 'slm', 'wdv', 'straight line', 'written down value', 'income tax act', 'marking scheme'],
  },

  // --- Resource 4: Cultural Anthropology ---
  {
    id: 'chunk-ca-1',
    resourceId: 'res-4',
    documentTitle: 'Ethnographic Methods in Modern Indian Consumer Research.pdf',
    subjectCode: 'BBA103',
    subjectName: 'Cultural Anthropology in Management',
    unit: 'Unit 1',
    pageNumber: 7,
    sectionTitle: 'Thick Description and Clifford Geertz Framework',
    content: `In management anthropology, Clifford Geertz introduced 'Thick Description' to distinguish raw physical behavior from its semiotic, cultural meaning.
A physical twitch vs a wink: A camera captures both as rapid eyelid contraction (thin description). Thick description unpacks the communicative code: Is it a conspiracy sign, a parody, or flirtation?
Application in Business: When studying tier-2 and rural Indian retail behavior, consumers examining gold jewelry touch the metal against their forehead (cultural sanctity, trust, and ritual blessing). Quantitative surveys miss this emotional dimension; ethnographic participant observation captures the symbolic consumption.`,
    keywords: ['thick description', 'clifford geertz', 'ethnography', 'cultural anthropology', 'semiotics', 'consumer research', 'symbolic consumption'],
  },

  // --- Resource 5: Language, Literacy & Rhetoric ---
  {
    id: 'chunk-llr-1',
    resourceId: 'res-5',
    documentTitle: 'Executive Memo Structure & Persuasion Frameworks.pdf',
    subjectCode: 'BBA104',
    subjectName: 'Language, Literacy and Rhetoric',
    unit: 'Unit 2',
    pageNumber: 6,
    sectionTitle: 'The Pyramid Principle and Executive Memo Architecture',
    content: `Executive communication requires the Minto Pyramid Principle:
1. Recommendation / Bottom-Line First (BLUF): State the core decision in the opening two sentences. Executive readers should never have to search for the conclusion.
2. Grouping of Arguments: Maximum 3 distinct pillars supporting the recommendation (e.g., Financial viability, Operational feasibility, Strategic alignment).
3. Deductive vs Inductive Logic: Inductive groupings are preferred for business proposals because executives can evaluate independent risk factors without a chain reaction.
4. Aristotelian Balance: Ethos (credible data sources and citations), Logos (financial reasoning), and Pathos (alignment with organizational purpose).`,
    keywords: ['pyramid principle', 'executive memo', 'bluf', 'persuasion', 'rhetoric', 'ethos', 'logos', 'pathos', 'minto'],
  },
];

/**
 * Searches the grounded knowledge base given user query and active resource IDs
 */
export function searchKnowledgeBase(
  query: string,
  selectedResourceIds: string[],
  limit = 4
): { chunks: IndexedChunk[]; citations: StudyCitation[] } {
  const normalizedQuery = query.toLowerCase().trim();
  const queryTokens = normalizedQuery.split(/\s+/).filter((t) => t.length > 2);

  // Filter chunks matching selected resource IDs
  const candidateChunks = INDEXED_CHUNKS.filter((chunk) =>
    selectedResourceIds.length === 0 || selectedResourceIds.includes(chunk.resourceId)
  );

  // Score chunks based on keyword and token overlap
  const scored = candidateChunks.map((chunk) => {
    let score = 0;
    const contentLower = chunk.content.toLowerCase();
    const titleLower = chunk.sectionTitle.toLowerCase();

    // Exact phrase match
    if (contentLower.includes(normalizedQuery)) score += 50;
    if (titleLower.includes(normalizedQuery)) score += 40;

    // Keyword matches
    for (const kw of chunk.keywords) {
      if (normalizedQuery.includes(kw) || kw.includes(normalizedQuery)) {
        score += 30;
      }
    }

    // Token matches
    for (const token of queryTokens) {
      if (contentLower.includes(token)) score += 8;
      if (titleLower.includes(token)) score += 15;
    }

    return { chunk, score };
  });

  // Sort by score descending and take top N
  const topMatches = scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.chunk);

  // Convert to citations format
  const citations: StudyCitation[] = topMatches.map((chunk) => ({
    id: chunk.id,
    documentTitle: chunk.documentTitle,
    pageNumber: chunk.pageNumber,
    section: chunk.sectionTitle,
    snippet: chunk.content.slice(0, 160) + '...',
    resourceId: chunk.resourceId,
  }));

  return { chunks: topMatches, citations };
}

/**
 * Deterministic studio artifact generator for offline/unconfigured API state
 */
export function generateSyntheticStudioArtifact(
  toolType: StudioToolType,
  selectedResourceIds: string[],
  topic?: string
) {
  const { chunks, citations } = searchKnowledgeBase(topic || 'accounting', selectedResourceIds, 6);
  const primaryDoc = chunks[0]?.documentTitle || 'Course Source Materials';

  switch (toolType) {
    case 'flashcards': {
      const flashcards: FlashcardItem[] = [
        {
          id: 'fc-1',
          question: 'What is the Fundamental Accounting Equation and its core rule?',
          answer: 'Assets = Liabilities + Capital. Every business transaction has a dual effect maintaining this balance sheet equality.',
          key_principle: 'Dual Aspect Concept',
          citation: `${primaryDoc}, p. 4`,
        },
        {
          id: 'fc-2',
          question: 'How is Trade Discount treated in ledger journal entries versus Cash Discount?',
          answer: 'Trade discount is NEVER recorded in ledger books (invoices booked net). Cash discount is ALWAYS recorded in Discount Allowed or Received accounts.',
          key_principle: 'Conservatism & Realization',
          citation: `${primaryDoc}, p. 15`,
        },
        {
          id: 'fc-3',
          question: 'Why are machinery installation wages debited to Machinery A/c instead of Wage Expense?',
          answer: 'All direct costs necessary to bring a capital asset to working condition for intended use must be capitalized into the asset account.',
          key_principle: 'Capital vs Revenue Expenditure',
          citation: `${primaryDoc}, p. 22`,
        },
        {
          id: 'fc-4',
          question: 'What is the First Order and Second Order condition for profit maximization?',
          answer: 'First Order: Marginal Revenue = Marginal Cost (MR = MC). Second Order: Slope of MR < Slope of MC (d^2P/dx^2 < 0).',
          key_principle: 'Calculus Optimization',
          citation: 'Financial Mathematics Formula Cheat Sheet, p. 11',
        },
        {
          id: 'fc-5',
          question: 'Why does the Indian Income Tax Act recognize WDV depreciation rather than SLM?',
          answer: 'Section 32 mandates Written Down Value for the block of assets system, reflecting real-world asset efficiency decline and rising repair burdens.',
          key_principle: 'Depreciation Taxation Framework',
          citation: 'BBA Mid-Term Question Paper, p. 3',
        },
      ];
      return {
        title: `Interactive Flashcards (${flashcards.length} Cards)`,
        content: { flashcards },
      };
    }

    case 'notes': {
      const notes_markdown = `## Comprehensive Revision Notes: ${chunks[0]?.subjectName || 'BBA Academic Core'}

### 1. Fundamental Principles
* **Dual Aspect Concept:** Every business event exerts a balancing two-sided impact. $\\text{Assets} = \\text{Liabilities} + \\text{Capital}$.
* **Accrual Accounting:** Transactions are recognized when economic obligations arise, independent of physical cash settlement.
* **Prudence / Conservatism:** Anticipate all probable liabilities and losses; recognize zero unrealized future profits.

### 2. Operational Rules & Frameworks
* **Traditional Three Golden Rules:**
  1. *Real Accounts:* Debit what comes in, Credit what goes out.
  2. *Personal Accounts:* Debit the receiver, Credit the giver.
  3. *Nominal Accounts:* Debit all expenses & losses, Credit all revenues & gains.
* **Modern CLEAR Ledger Mechanics:**
  * Assets & Expenses $\\rightarrow$ Debit increases, Credit decreases.
  * Liabilities, Capital, Revenue $\\rightarrow$ Credit increases, Debit decreases.

### 3. Critical Exam Traps
1. **Trade Discount:** Never make a ledger entry for trade discounts; deduct directly from catalog gross.
2. **Proprietor Income Tax:** Personal tax paid from firm funds is a **Drawings** debit, not a business tax expense.
3. **Asset Commissioning:** Freight, installation, and trial testing wages are capitalized to the fixed asset balance.

---
*Grounded in: ${chunks.map((c) => `${c.documentTitle} (p. ${c.pageNumber})`).join(', ')}*`;
      return {
        title: 'Structured Chapter Revision Notes',
        content: { notes_markdown },
      };
    }

    case 'revision': {
      return {
        title: 'High-Yield Quick Revision Pack',
        content: {
          revision_summary: {
            core_concept: 'Dual aspect recording, capital vs revenue classification, and valuation under historical cost and conservatism principles.',
            definitions: [
              { term: 'Accounting Equation', definition: 'Assets = Liabilities + Owner Equity. The mathematical core of double entry.' },
              { term: 'Capitalized Cost', definition: 'Expenditure incorporated into asset balance sheet value rather than expensed immediately on P&L.' },
              { term: 'Effective Annual Rate (EAR)', definition: 'The true annualized interest yield reflecting intra-year compound intervals.' },
              { term: 'Thick Description', definition: 'Anthropological observation analyzing human behavior in light of its cultural meaning and context.' },
            ],
            top_traps: [
              'Do not credit sales when proprietor withdraws merchandise for domestic use (Credit Purchases A/c).',
              'Cash discount allowed to customers is an expense (Debit); cash discount received from vendors is income (Credit).',
              'Repairs after an asset has been commissioned are revenue expenses, not capitalized.',
            ],
            formulas: [
              'Assets = Liabilities + Capital',
              'A = P * (1 + r/m)^(m*t)',
              'PV = PMT * [ (1 - (1 + i)^(-n)) / i ]',
              'MR(x) = MC(x) where d^2P/dx^2 < 0',
            ],
          },
        },
      };
    }

    case 'questions': {
      const practice_questions: PracticeQuestionItem[] = [
        {
          id: 'pq-1',
          question: 'A firm purchased machinery costing Rs 2,50,000. It paid Rs 15,000 freight and Rs 10,000 installation wages. A month later, routine servicing cost Rs 2,000. Pass necessary journal entries.',
          scenario: 'Fixed asset acquisition and subsequent revenue maintenance.',
          marking_scheme: [
            '2 Marks: Correct capitalization of Rs 25,000 freight and installation into Machinery A/c.',
            '3 Marks: Proper journal entries debiting Machinery A/c Rs 2,75,000 and crediting Bank/Cash.',
            '3 Marks: Correctly debiting Repairs & Maintenance A/c Rs 2,000 for post-commissioning service.',
            '2 Marks: Clear narrative rationale citing the Capital vs Revenue expenditure standard.',
          ],
          solution: `1. On acquisition:
Debit Machinery A/c Rs 2,75,000
   Credit Bank A/c Rs 2,75,000
(Being purchase price Rs 2.5L + Rs 15k freight + Rs 10k installation capitalized)

2. On subsequent servicing:
Debit Repairs & Maintenance A/c Rs 2,000
   Credit Cash/Bank A/c Rs 2,000
(Being revenue expense charged to current operating period)`,
          citation: `${primaryDoc}, p. 22`,
        },
        {
          id: 'pq-2',
          question: 'Explain why the Indian Income Tax Act prefers the Written Down Value (WDV) method over Straight Line Method (SLM).',
          scenario: 'Statutory depreciation compliance and asset block concepts.',
          marking_scheme: [
            '2.5 Marks: Explanation of Section 32 block of assets concept.',
            '2.5 Marks: Discussion of repair vs depreciation matching curve across asset lifespan.',
          ],
          solution: 'Under Section 32 of the Income Tax Act, depreciation is calculated on the aggregate written down value of the entire block of assets. WDV ensures that declining tax depreciation offsets progressively rising maintenance costs as assets age.',
          citation: 'BBA Mid-Term Question Paper, p. 3',
        },
      ];
      return {
        title: 'Exam Practice Questions with Marking Schemes',
        content: { practice_questions },
      };
    }

    case 'explain_simply': {
      return {
        title: 'Plain-English Concept Breakdown',
        content: {
          plain_explanation: {
            headline: 'Think of the Balance Sheet like a House and its Mortgage',
            simple_analogy: 'Imagine you buy a Rs 1 Crore home. You put down Rs 20 Lakhs of your own savings and borrow Rs 80 Lakhs from HDFC Bank. The house is your Asset (Rs 1 Cr). The bank loan is your Liability (Rs 80L). Your own savings is your Capital/Equity (Rs 20L). No matter how values fluctuate, House (1 Cr) = Loan (80L) + Savings (20L).',
            key_takeaways: [
              'Assets are what the business owns and utilizes.',
              'Liabilities and Capital tell you who funded those assets (outsiders vs owners).',
              'Every rupee coming into a business must come from either a creditor or the owner.',
            ],
            common_misconception: 'Students often think Capital is cash sitting in an account. In reality, Capital is simply the owner\'s mathematical claim on the residual net assets.',
          },
        },
      };
    }

    case 'problem_solver': {
      const problem_solution: ProblemSolverItem = {
        title: 'Step-by-Step Journal Entry Deconstruction',
        problem_statement: 'Transaction: Goods list price Rs 1,00,000 sold to Rohan at 10% Trade Discount and 5% Cash Discount. Rohan settled 60% immediately in cash.',
        steps: [
          {
            step_number: 1,
            instruction: 'Deduct Trade Discount from List Price',
            rationale: 'Trade discount is never recorded in ledger books.',
            output: 'Gross: Rs 1,00,000 - 10% (Rs 10,000) = Net Invoice Value: Rs 90,000.',
          },
          {
            step_number: 2,
            instruction: 'Split into Cash Portion and Credit Portion',
            rationale: 'Rohan paid 60% now, 40% remains on credit debt.',
            output: 'Cash Portion: 60% of 90,000 = Rs 54,000. Credit Portion (Debtor Rohan): 40% = Rs 36,000.',
          },
          {
            step_number: 3,
            instruction: 'Calculate Cash Discount on Immediate Cash Payment',
            rationale: 'Cash discount applies only to the amount actually settled in cash (Rs 54,000).',
            output: 'Discount Allowed = 5% of Rs 54,000 = Rs 2,700. Net Cash Received = Rs 54,000 - Rs 2,700 = Rs 51,300.',
          },
          {
            step_number: 4,
            instruction: 'Draft the Authoritative Journal Entry',
            rationale: 'Debit Cash (what comes in), Debit Discount Allowed (expense), Debit Rohan (debtor), Credit Sales (revenue).',
            output: `Debit Cash A/c: Rs 51,300
Debit Discount Allowed A/c: Rs 2,700
Debit Rohan A/c (Debtor): Rs 36,000
   Credit Sales A/c: Rs 90,000
[Total Debits: Rs 90,000 = Total Credits: Rs 90,000]`,
          },
        ],
        final_summary: 'Transaction successfully balanced with trade discount excluded and cash discount strictly calculated on the cash-settled component.',
      };
      return {
        title: 'Quantitative Step-by-Step Problem Solver',
        content: { problem_solution },
      };
    }
  }
}

