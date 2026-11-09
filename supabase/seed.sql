-- ============================================================================
-- LOCKD.IN Seed Data
-- File: seed.sql
-- Description: Realistic synthetic demo data for TAPMI BBA Semester 1.
-- ============================================================================

-- Clean demo data
DELETE FROM public.announcements;
DELETE FROM public.rescue_kit_items;
DELETE FROM public.rescue_kits;
DELETE FROM public.prompt_templates;
DELETE FROM public.topper_advice;
DELETE FROM public.question_bank;
DELETE FROM public.topics;
DELETE FROM public.units;
DELETE FROM public.subjects;
DELETE FROM public.achievements;
DELETE FROM public.feature_settings;

-- 1. FEATURE SETTINGS
INSERT INTO public.feature_settings (key, value) VALUES
('platform_config', '{
    "allow_student_registration": true,
    "require_admin_approval": true,
    "gemini_model_enabled": true,
    "battle_arena_enabled": true,
    "default_battle_timer_sec": 30
}'::jsonb),
('ai_limits', '{
    "daily_student_quota": 10,
    "daily_admin_quota": 100,
    "max_prompt_length": 4000
}'::jsonb);

-- 2. SUBJECTS (Semester 1 BBA - TAPMI Bengaluru)
INSERT INTO public.subjects (id, name, code, slug, semester, description, status, sort_order) VALUES
('11111111-0000-0000-0000-000000000001', 'Financial Accounting', 'BBA101', 'accounting', 1, 'Core financial accounting principles, dual-entry mechanics, trial balances, and financial statement formulation.', 'published', 1),
('11111111-0000-0000-0000-000000000002', 'Business Mathematics & Statistics', 'BBA102', 'business-math', 1, 'Foundational calculus, linear algebra, time value of money, and probability distributions for business decision making.', 'published', 2),
('11111111-0000-0000-0000-000000000003', 'Cultural Anthropology in Management', 'BBA103', 'cultural-anthropology', 1, 'Cross-cultural consumer behaviors, ethnography in market research, organizational cultures, and global negotiation.', 'published', 3),
('11111111-0000-0000-0000-000000000004', 'Language, Literacy and Rhetoric', 'BBA104', 'language-rhetoric', 1, 'Executive persuasion, rhetorical strategies, case memo composition, and professional speech craft.', 'published', 4),
('11111111-0000-0000-0000-000000000005', 'Technology & Market Analysis', 'BBA105', 'tech-market-analysis', 1, 'Digital business ecosystems, AI in industry, competitive market mapping, and technology trend synthesis.', 'published', 5);

-- 3. UNITS & TOPICS (Accounting)
INSERT INTO public.units (id, subject_id, name, unit_number, description, sort_order) VALUES
('22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'Foundations & Journalizing', 1, 'Double-entry accounting, ledger accounts, and rules of debit & credit', 1),
('22222222-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001', 'Ledger & Trial Balance', 2, 'Posting to subsidiary books, cash book, and trial balance balancing', 2),
('22222222-0000-0000-0000-000000000003', '11111111-0000-0000-0000-000000000001', 'Depreciation & Provisions', 3, 'Straight Line and Written Down Value depreciation methods', 3);

INSERT INTO public.topics (id, unit_id, name, description, sort_order) VALUES
('33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000001', 'Journal Entries', 'Debit and credit mechanics across asset, liability, expense, and equity accounts.', 1),
('33333333-0000-0000-0000-000000000002', '22222222-0000-0000-0000-000000000001', 'Accounting Equation', 'Assets = Liabilities + Owner Equity balances.', 2),
('33333333-0000-0000-0000-000000000003', '22222222-0000-0000-0000-000000000002', 'Trial Balance Rectification', 'Identifying and correcting errors that do not affect trial balance.', 1);

-- 4. UNITS & TOPICS (Business Math)
INSERT INTO public.units (id, subject_id, name, unit_number, description, sort_order) VALUES
('22222222-0000-0000-0000-000000000004', '11111111-0000-0000-0000-000000000002', 'Calculus for Business', 1, 'Marginal cost, marginal revenue, and optimization', 1),
('22222222-0000-0000-0000-000000000005', '11111111-0000-0000-0000-000000000002', 'Financial Mathematics', 2, 'Annuities, compound interest, and amortization schedules', 2);

INSERT INTO public.topics (id, unit_id, name, description, sort_order) VALUES
('33333333-0000-0000-0000-000000000004', '22222222-0000-0000-0000-000000000004', 'Optimization & Extremes', 'First and second derivative tests for profit maximization.', 1),
('33333333-0000-0000-0000-000000000005', '22222222-0000-0000-0000-000000000005', 'Present & Future Value', 'Discounting cash flows and valuing debt instruments.', 1);

-- 5. SIGNATURE 1v1 BATTLE QUESTIONS (Accounting -> Journal Entries - 10 Medium MCQs)
INSERT INTO public.question_bank (
    id, subject_id, topic_id, question_text, options, correct_answer, explanation, difficulty, source_type, status
) VALUES
(
    '44444444-0000-0000-0000-000000000001',
    '11111111-0000-0000-0000-000000000001',
    '33333333-0000-0000-0000-000000000001',
    'Goods purchased for cash amounting to Rs 50,000. What is the correct journal entry in the books of the buyer?',
    '["Debit Cash A/c Rs 50,000; Credit Purchases A/c Rs 50,000", "Debit Purchases A/c Rs 50,000; Credit Cash A/c Rs 50,000", "Debit Goods A/c Rs 50,000; Credit Creditor A/c Rs 50,000", "Debit Purchases A/c Rs 50,000; Credit Bank A/c Rs 50,000"]'::jsonb,
    1,
    'Under the dual aspect concept, Purchases A/c (expense) is debited and Cash A/c (asset) decreases and is therefore credited.',
    'medium', 'demo', 'approved'
),
(
    '44444444-0000-0000-0000-000000000002',
    '11111111-0000-0000-0000-000000000001',
    '33333333-0000-0000-0000-000000000001',
    'Sold goods on credit to Rohan for Rs 25,000. Which accounts are debited and credited?',
    '["Debit Rohan A/c; Credit Sales A/c", "Debit Sales A/c; Credit Rohan A/c", "Debit Cash A/c; Credit Rohan A/c", "Debit Rohan A/c; Credit Inventory A/c"]'::jsonb,
    0,
    'For credit sales, the debtor (Rohan A/c) is debited as an asset and Sales A/c is credited as revenue.',
    'medium', 'demo', 'approved'
),
(
    '44444444-0000-0000-0000-000000000003',
    '11111111-0000-0000-0000-000000000001',
    '33333333-0000-0000-0000-000000000001',
    'Office rent of Rs 12,000 paid via bank cheque. What is the journal entry?',
    '["Debit Landlord A/c; Credit Cash A/c", "Debit Rent A/c; Credit Bank A/c", "Debit Bank A/c; Credit Rent A/c", "Debit Rent Expense A/c; Credit Cheque In Hand A/c"]'::jsonb,
    1,
    'Rent A/c is a nominal expense (Debit all expenses). Payment is made via bank, reducing the bank asset balance (Credit Bank A/c).',
    'medium', 'demo', 'approved'
),
(
    '44444444-0000-0000-0000-000000000004',
    '11111111-0000-0000-0000-000000000001',
    '33333333-0000-0000-0000-000000000001',
    'Cash Rs 5,000 withdrawn by the proprietor from the business cash register for personal domestic use. Which entry reflects this?',
    '["Debit Drawings A/c; Credit Cash A/c", "Debit Expense A/c; Credit Cash A/c", "Debit Cash A/c; Credit Capital A/c", "Debit Capital A/c; Credit Drawings A/c"]'::jsonb,
    0,
    'Personal withdrawals reduce owner equity through Drawings A/c (Debited), and business cash outflow is credited.',
    'medium', 'demo', 'approved'
),
(
    '44444444-0000-0000-0000-000000000005',
    '11111111-0000-0000-0000-000000000001',
    '33333333-0000-0000-0000-000000000001',
    'Depreciation charged on Machinery Rs 8,000 at the end of the accounting period. What is the entry?',
    '["Debit Machinery A/c; Credit Depreciation A/c", "Debit Profit & Loss A/c; Credit Cash A/c", "Debit Depreciation A/c; Credit Machinery A/c", "Debit Provision for Tax A/c; Credit Depreciation A/c"]'::jsonb,
    2,
    'Depreciation is a non-cash business expense (Debit Depreciation A/c) and reduces the book value of Machinery (Credit Machinery A/c).',
    'medium', 'demo', 'approved'
),
(
    '44444444-0000-0000-0000-000000000006',
    '11111111-0000-0000-0000-000000000001',
    '33333333-0000-0000-0000-000000000001',
    'An amount of Rs 3,000 previously written off as bad debt was unexpectedly recovered in cash. What is the journal entry?',
    '["Debit Cash A/c; Credit Debtor A/c", "Debit Cash A/c; Credit Bad Debts Recovered A/c", "Debit Bad Debts A/c; Credit Cash A/c", "Debit Bad Debts Recovered A/c; Credit P&L A/c"]'::jsonb,
    1,
    'Once an account is written off, any subsequent recovery is credited to the revenue account "Bad Debts Recovered A/c", not the individual debtor.',
    'medium', 'demo', 'approved'
),
(
    '44444444-0000-0000-0000-000000000007',
    '11111111-0000-0000-0000-000000000001',
    '33333333-0000-0000-0000-000000000001',
    'Salary of Rs 15,000 for the month of March remains unpaid at year-end closing. How is this adjusting entry recorded?',
    '["Debit Salary A/c Rs 15,000; Credit Outstanding Salary A/c Rs 15,000", "Debit Outstanding Salary A/c Rs 15,000; Credit Salary A/c Rs 15,000", "Debit Salary A/c Rs 15,000; Credit Cash A/c Rs 15,000", "Debit Profit & Loss A/c Rs 15,000; Credit Cash A/c Rs 15,000"]'::jsonb,
    0,
    'Under accrual accounting, the expense incurred is debited (Salary A/c) and the liability created is credited (Outstanding Salary A/c).',
    'medium', 'demo', 'approved'
),
(
    '44444444-0000-0000-0000-000000000008',
    '11111111-0000-0000-0000-000000000001',
    '33333333-0000-0000-0000-000000000001',
    'Received dividend on investments of Rs 4,500 credited directly into the business bank account. What is the entry?',
    '["Debit Dividend Received A/c; Credit Bank A/c", "Debit Cash A/c; Credit Dividend Received A/c", "Debit Bank A/c; Credit Dividend Received A/c", "Debit Investment A/c; Credit Bank A/c"]'::jsonb,
    2,
    'The bank balance increases (Debit Bank A/c) and income from dividend is credited (Credit Dividend Received A/c).',
    'medium', 'demo', 'approved'
),
(
    '44444444-0000-0000-0000-000000000009',
    '11111111-0000-0000-0000-000000000001',
    '33333333-0000-0000-0000-000000000001',
    'Goods costing Rs 6,000 destroyed by fire in the warehouse (completely uninsured). What is the entry?',
    '["Debit Loss by Fire A/c Rs 6,000; Credit Sales A/c Rs 6,000", "Debit Loss by Fire A/c Rs 6,000; Credit Purchases A/c Rs 6,000", "Debit Purchases A/c Rs 6,000; Credit Loss by Fire A/c Rs 6,000", "Debit Insurance Company A/c Rs 6,000; Credit Purchases A/c Rs 6,000"]'::jsonb,
    1,
    'Abnormal loss is debited to "Loss by Fire A/c" and since goods were taken from stock at cost price, Purchases A/c is credited.',
    'medium', 'demo', 'approved'
),
(
    '44444444-0000-0000-0000-000000000010',
    '11111111-0000-0000-0000-000000000001',
    '33333333-0000-0000-0000-000000000001',
    'The entrepreneur introduced additional capital of Rs 1,00,000 through a demand draft deposited into the firm bank account. Which entry applies?',
    '["Debit Capital A/c; Credit Bank A/c", "Debit Cash A/c; Credit Capital A/c", "Debit Bank A/c; Credit Capital A/c", "Debit Drawings A/c; Credit Bank A/c"]'::jsonb,
    2,
    'Asset Bank account increases (Debit Bank A/c) and owner equity liability increases (Credit Capital A/c).',
    'medium', 'demo', 'approved'
);

-- 6. AI PROMPT LAB TEMPLATES
INSERT INTO public.prompt_templates (
    title, subject_id, content, category, target_tool, tags, is_featured, status
) VALUES
(
    '10-Mark Dual-Aspect Accounting Analysis',
    '11111111-0000-0000-0000-000000000001',
    'Explain the dual-aspect concept in accounting with 3 corporate examples from the Indian business landscape. Format as an introductory concept breakdown, journal entry table, and trial balance impact summary tailored for a 10-mark TAPMI university exam answer.',
    'ten_mark', 'NotebookLM / Gemini', ARRAY['accounting', 'exam-prep', '10-marker'], TRUE, 'published'
),
(
    'Calculus Marginal Revenue Simplifier',
    '11111111-0000-0000-0000-000000000002',
    'Given the price function P(x) = 1500 - 4x and cost C(x) = 200 + 12x, derive the profit-maximizing output using first and second derivatives. Explain every mathematical step in plain language suitable for a first-year BBA student.',
    'formula', 'ChatGPT / Gemini', ARRAY['math', 'calculus', 'derivatives'], TRUE, 'published'
),
(
    'Cultural Anthropology Case Study Teardown',
    '11111111-0000-0000-0000-000000000003',
    'Analyze the failure of a multinational consumer brand entering rural South India using Clifford Geertz''s thick description framework. Highlight cultural blindspots, semiotic misalignments, and 3 strategic corrective actions.',
    'case_study', 'Gemini / Claude', ARRAY['anthropology', 'case-study'], FALSE, 'published'
);

-- 7. RESCUE KIT (Accounting)
INSERT INTO public.rescue_kits (
    id, subject_id, title, description, is_featured, status, sort_order
) VALUES
(
    '55555555-0000-0000-0000-000000000001',
    '11111111-0000-0000-0000-000000000001',
    'Accounting Midnight Rescue Pack',
    'High-yield survival kit: Golden rules, recurring journal traps, trial balance adjustments, and formulas.',
    TRUE, 'published', 1
);

INSERT INTO public.rescue_kit_items (
    rescue_kit_id, title, content, item_type, sort_order
) VALUES
(
    '55555555-0000-0000-0000-000000000001',
    'The 3 Golden Rules of Accounting (Modern + Traditional)',
    '1. Real Accounts: Debit what comes in, Credit what goes out.\n2. Personal Accounts: Debit the receiver, Credit the giver.\n3. Nominal Accounts: Debit all expenses & losses, Credit all incomes & gains.\n\nModern View:\n• Assets & Expenses: Increase = Debit, Decrease = Credit.\n• Liabilities, Equity & Revenue: Increase = Credit, Decrease = Debit.',
    'summary', 1
),
(
    '55555555-0000-0000-0000-000000000001',
    'Critical Definitions to Memorize',
    '• Accrual Concept: Revenues and costs are recognized when earned or incurred, regardless of cash receipt.\n• Prudence (Conservatism): Anticipate no profit, provide for all probable losses.\n• Going Concern: Assumption that the business enterprise will continue operating indefinitely.',
    'definition', 2
),
(
    '55555555-0000-0000-0000-000000000001',
    'Top 5 Journal Entry Traps',
    '1. Trade Discount: NOT recorded in books of account! Deduct from gross invoice amount.\n2. Cash Discount: RECORDED! (Discount Allowed = Debit; Discount Received = Credit).\n3. Proprietor Personal Taxes: Debit Drawings A/c (NOT Income Tax Expense A/c).\n4. Free Samples: Debit Advertisement A/c; Credit Purchases A/c at cost.\n5. Installation Costs of Machinery: Capitalized into Machinery A/c (NOT Repair Expense).',
    'concept', 3
);

-- 8. TOPPER''S CORNER
INSERT INTO public.topper_advice (
    title, subject_id, contributor_name, contributor_batch, contributor_pseudonym, content, advice_type, is_featured, status
) VALUES
(
    'How I scored 9.4 CGPA in BBA Sem 1 Accounting',
    '11111111-0000-0000-0000-000000000001',
    'Aarav Sharma',
    'BBA 2024-27',
    'The Journal Ace',
    'The biggest mistake freshmen make is memorizing journal entries instead of visualizing cash inflows/outflows. Spend 20 minutes every evening doing 3 adjustments without looking at solutions. Keep your working notes neat — professors award 40% of marks for legible working steps!',
    'subject', TRUE, 'published'
),
(
    'Navigating Cultural Anthropology Mid-Terms',
    '11111111-0000-0000-0000-000000000003',
    'Sneha Menon',
    'BBA 2024-27',
    'EthnographyBuff',
    'Do not regurgitate textbook definitions. Professor loves when you cite contemporary consumer behavior in Bangalore cafes, tech parks, or retail delivery patterns. Tie every theoretical concept to a real local brand.',
    'revision', FALSE, 'published'
);

-- 9. ACHIEVEMENTS
INSERT INTO public.achievements (
    name, description, icon, category, requirement_type, requirement_value, xp_reward
) VALUES
(
    'First Lock-In',
    'Completed your first solo topic quiz.',
    'Flame', 'academic', 'quiz_completed', 1, 50
),
(
    'Arena Gladiator',
    'Won your first 1v1 live battle in the Battle Arena.',
    'Swords', 'battle', 'battle_won', 1, 100
),
(
    'Perfect 10',
    'Scored 100% on a 10-question accounting battle or quiz.',
    'Trophy', 'academic', 'perfect_score', 1, 150
),
(
    'Scholar Mentor',
    'Had a doubt drop answer accepted by a classmate.',
    'CheckCircle2', 'social', 'answer_accepted', 1, 100
),
(
    'Syllabus Conqueror',
    'Marked all topics in a unit as completed.',
    'CheckCheck', 'academic', 'unit_completed', 1, 75
);

-- 10. ANNOUNCEMENTS
INSERT INTO public.announcements (
    title, content, priority, is_active
) VALUES
(
    'Welcome to LOCKD.IN Semester 1!',
    'Welcome TAPMI BBA Batch of 2026-29! Your portal is live with curated lecture materials, battle arena, and AI-assisted revision kits. Time to lock in.',
    'important', TRUE
),
(
    'Accounting Mid-Term Countdown',
    'Financial Accounting Mid-Semester exam is tentatively 24 days away. Check out the Rescue Kit for quick-fire revision cards.',
    'normal', TRUE
);

