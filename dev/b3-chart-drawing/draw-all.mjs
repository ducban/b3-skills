// Redraws the 20 exhibits of a 2026 survey report on AI adoption with chartlib,
// one SVG each, so every builder is exercised on real data. The numbers were read
// off the report's PDF; Exhibit 11's dot positions were measured from the drawing,
// so they are accurate to about ±1.
//
//   node dev/b3-chart-drawing/draw-all.mjs          → dev/b3-chart-drawing/out/*.svg
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  trackBars, stackBars, shareBars, shareColumns, groupColumns,
  panelBars, heatmap, dotRows, lineWithStack, render,
} from '../../skills/b3-chart-drawing/chartlib.mjs';

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'out');
const SRC = 'Survey on the state of AI, 1,719 participants at all levels, May 4–June 8, 2026';
const PCT = '% of respondents';
const draw = (name, svg) => console.log(render(join(OUT, `${name}.svg`), svg));

const HP = [{ name: 'AI high performers', tone: 'c2' }, { name: 'All other respondents', tone: 'b1' }];

// ── Exhibit 1: lineWithStack
draw('ex01-line-with-stack', lineWithStack({
  exhibit: 1, title: 'Organizations using AI are increasingly reaching the scaling phase.',
  subtitle: 'Use of AI by respondents’ organizations', unit: PCT,
  line: {
    title: 'Use AI in at least 1 business function', max: 100, step: 20, ticks: [2018, 2020, 2022, 2024, 2026],
    points: [[2018.3, 47], [2019.3, 58], [2020.3, 50], [2021.3, 56], [2022.3, 50], [2023.4, 55], [2024.2, 72], [2024.6, 78], [2025.3, 88], [2026.3, 89]].map(([x, v]) => ({ x, v })),
  },
  stack: {
    title: 'Phase of AI use, among organizations using AI',
    series: [{ name: 'At least scaling', tone: 'b1' }, { name: 'Piloting', tone: 'b3' }, { name: 'Experimenting', tone: 'b4' }],
    columns: [{ label: '2025', values: [38, 30, 32] }, { label: '2026', values: [44, 34, 22] }],
    callout: '+6 percentage points',
  },
  source: 'Surveys on the state of AI, 2017–26',
}));

// ── Exhibit 2: shareColumns
const AGENT = [{ name: 'At least scaling', tone: 'b1' }, { name: 'Piloting', tone: 'b3' }, { name: 'Experimenting', tone: 'b4' }, { name: 'No use of agents', tone: 'g1' }];
draw('ex02-share-columns', shareColumns({
  exhibit: 2, title: 'Larger companies are moving from experimentation to scaling AI agents much faster than smaller ones.',
  subtitle: 'Extent of AI agent use at respondents’ organizations', unit: PCT, series: AGENT,
  panels: [
    { title: 'Organizations with <$1 billion in revenue', columns: [{ label: '2025', values: [21, 14, 23, 42] }, { label: '2026', values: [22, 18, 19, 41] }] },
    { title: 'Organizations with ≥$1 billion in revenue', columns: [{ label: '2025', values: [27, 18, 25, 30] }, { label: '2026', values: [40, 17, 16, 27] }] },
  ],
  source: 'Surveys on the state of AI, 2025 and 2026',
}));

// ── Exhibit 3: shareBars with panels and a row group
const PHASE = [{ name: 'At least scaling', tone: 'b1' }, { name: 'Piloting', tone: 'b3' }, { name: 'Experimenting', tone: 'b4' }, { name: 'Not at all', tone: 'g1' }, { name: 'Don’t know', tone: 'g2', apart: true }];
draw('ex03-share-bars-panels', shareBars({
  exhibit: 3, title: 'Respondents from larger companies report higher rates of scaling across different AI tools.',
  subtitle: 'Phase of organization’s use of AI tools, by organizations’ revenue size', unit: PCT, series: PHASE,
  panels: [{ title: 'Organizations with <$1 billion in revenue' }, { title: 'Organizations with ≥$1 billion in revenue' }],
  rows: [
    { label: 'AI chatbots', values: [[39, 24, 24, 13, 0], [64, 16, 14, 7, 0]] },
    { label: 'Specialized AI tools', values: [[20, 25, 26, 27, 1], [35, 26, 27, 11, 1]] },
    { label: 'Software coding agents', group: 'Agentic AI', values: [[17, 15, 21, 40, 7], [31, 16, 21, 21, 11]] },
    { label: 'Other AI agents', group: 'Agentic AI', values: [[13, 21, 36, 30, 1], [25, 29, 29, 14, 2]] },
    { label: 'Other AI technologies', values: [[13, 10, 25, 45, 8], [26, 24, 18, 22, 10]] },
  ],
  notes: ['Figures may not sum to 100%, because of rounding.'], source: SRC,
}));

// ── Sidebar: heatmap
draw('ex03b-heatmap', heatmap({
  exhibit: 'sidebar', title: 'Respondents in technology and media and telecommunications are the most likely to report scaling AI agents within functions.',
  subtitle: 'AI agent use that has reached the scaling phase, by industry and business function', unit: PCT, apartFirst: true,
  cols: ['Total', 'Technology', 'Media and telecom', 'Financial institutions', 'Healthcare payers and providers', 'Insurance', 'Pharma and medical products', 'Professional services', 'Energy and materials', 'Consumer goods and retail', 'Advanced manufacturing', 'Engineering and construction', 'Travel and logistics'],
  rows: [
    ['IT', 12, 23, 18, 17, 7, 11, 12, 8, 7, 9, 15, 7, 17],
    ['Knowledge management', 11, 19, 21, 17, 8, 6, 9, 14, 5, 11, 6, 5, 5],
    ['Software engineering', 10, 31, 16, 10, 9, 11, 3, 7, 7, 7, 13, 8, 7],
    ['Service operations', 9, 15, 21, 14, 14, 3, 7, 9, 6, 5, 10, 5, 6],
    ['Product and/or service development', 9, 22, 17, 7, 5, 6, 6, 9, 4, 8, 13, 5, 4],
    ['Marketing and sales', 8, 16, 13, 10, 9, 2, 5, 8, 7, 15, 4, 5, 3],
    ['Human resources', 7, 10, 12, 11, 3, 14, 9, 9, 6, 7, 7, 3, 3],
    ['Risk, legal, and compliance', 5, 7, 13, 14, 7, 5, 4, 4, 2, 6, 5, 3, 2],
    ['Strategy and corporate finance', 5, 6, 4, 6, 4, 0, 7, 9, 1, 4, 9, 1, 0],
    ['Supply chain/inventory management', 5, 4, 9, 6, 0, 0, 7, 3, 5, 10, 14, 3, 2],
    ['Manufacturing', 3, 2, 1, 1, 0, 3, 9, 2, 7, 5, 14, 1, 0],
  ].map(([label, ...values]) => ({ label, values })),
  source: SRC,
}));

// ── Exhibit 4 and 8: trackBars
const rows = (pairs) => pairs.map(([label, value]) => ({ label, value }));
draw('ex04-track-bars', trackBars({
  exhibit: 4, title: 'Across industries, some respondents say their organizations are forgoing software purchases, building software using AI coding tools instead.',
  subtitle: 'Organizations decided against buying one or more additional software products or features in favor of building functionality in-house using AI coding tools, by industry', unit: PCT,
  rows: rows([['Technology', 41], ['Healthcare payers and providers', 39], ['Professional services', 38], ['Energy and materials', 38], ['Financial institutions', 36], ['Media and telecom', 34], ['Pharma and medical products', 33], ['Travel and logistics', 31], ['Consumer goods and retail', 29], ['Engineering and construction', 28], ['Advanced manufacturing', 27], ['Insurance', 19], ['Public and social sector', 17]]),
  total: { label: 'Total', value: 32 }, source: SRC,
}));
draw('ex08-track-bars', trackBars({
  exhibit: 8, title: 'One in five respondents report that their organizations’ use of AI has been constrained by their operating costs, including tokens.',
  subtitle: 'Organization has constrained AI use because of AI-related operating costs', unit: PCT,
  rows: rows([['Technology', 25], ['Financial institutions', 24], ['Travel and logistics', 22], ['Engineering and construction', 22], ['Professional services', 21], ['Media and telecom', 20], ['Healthcare payers and providers', 20], ['Advanced manufacturing', 18], ['Pharma and medical products', 18], ['Energy and materials', 18], ['Insurance', 13], ['Public and social sector', 12], ['Consumer goods and retail', 12]]),
  total: { label: 'Total', value: 20 }, source: SRC,
}));

// ── Exhibit 5: panelBars
const POS = 'c2';
const NEG = 'g2';
draw('ex05-panel-bars', panelBars({
  exhibit: 5, title: 'Respondents commonly say using AI has improved their own productivity and has helped them develop new skills and make decisions at work.',
  subtitle: 'Perceived impacts of AI on respondent’s work, by role', unit: PCT,
  legend: [{ name: 'Positive', tone: POS }, { name: 'Negative', tone: NEG }],
  panels: [{ title: 'C-level' }, { title: 'Executive/senior manager' }, { title: 'Midlevel manager' }, { title: 'Individual contributor' }],
  rows: [
    ['Improves my productivity', POS, 80, 81, 81, 76], ['Develop new skills', POS, 53, 51, 55, 54],
    ['Make better decisions', POS, 55, 48, 50, 40], ['Be more creative', POS, 47, 42, 37, 38],
    ['Think more clearly', POS, 39, 33, 54, 37], ['Makes my job more enjoyable', POS, 26, 24, 29, 30],
    ['Helps me stay focused', POS, 17, 16, 9, 15], ['Creates pressure to take on more work', NEG, 12, 11, 18, 10],
    ['Increases anxiety about my career prospects', NEG, 6, 10, 19, 18], ['Hurts my ability to think critically', NEG, 9, 8, 20, 16],
    ['Overwhelmed by volume of AI outputs', NEG, 11, 13, 14, 14], ['Increases my mental fatigue', NEG, 7, 7, 14, 7],
    ['Makes my job more stressful', NEG, 4, 5, 8, 4],
  ].map(([label, tone, ...values]) => ({ label, tone, values })),
  source: SRC,
}));

// ── Exhibits 6, 7, 9: stackBars
const sb = (pairs) => pairs.map(([label, ...values]) => ({ label, values }));
draw('ex06-stack-bars', stackBars({
  exhibit: 6, title: 'Respondents most often report cost benefits from AI deployment in supply chain management, service operations, and manufacturing.',
  subtitle: 'Cost change within business units from AI use, past 12 months, by function', unit: PCT,
  series: [{ name: 'Decrease by ≥20%', tone: 'b1' }, { name: 'Decrease by 11–19%', tone: 'b2' }, { name: 'Decrease by ≤10%', tone: 'b3' }],
  rows: sb([['Supply chain management', 3, 10, 28], ['Service operations', 7, 6, 25], ['Manufacturing', 1, 8, 28], ['Marketing and sales', 2, 9, 23], ['HR', 6, 7, 20], ['Software engineering', 4, 9, 20], ['Strategy and corporate finance', 6, 10, 15], ['Product/service development', 5, 8, 18], ['IT', 3, 7, 18], ['Risk', 4, 8, 16], ['Knowledge management', 7, 6, 12]]),
  notes: ['Respondents who said “cost increase,” “no change,” “not applicable,” or “don’t know” are not shown.'], source: SRC,
}));
draw('ex07-stack-bars', stackBars({
  exhibit: 7, title: 'Respondents most commonly report revenue gains from AI use in marketing and sales and product or service development.',
  subtitle: 'Revenue increase within business units from AI use, past 12 months, by function', unit: PCT,
  series: [{ name: 'Increase by >10%', tone: 'c1' }, { name: 'Increase by 6–10%', tone: 'c2' }, { name: 'Increase by ≤5%', tone: 'c3' }],
  rows: sb([['Marketing and sales', 7, 9, 21], ['Product/service development', 8, 10, 18], ['Software engineering', 11, 5, 15], ['Service operations', 5, 7, 19], ['Supply chain management', 3, 7, 19], ['Strategy and corporate finance', 7, 7, 12], ['IT', 5, 5, 13]]),
  source: SRC,
}));
draw('ex09-stack-bars', stackBars({
  exhibit: 9, title: 'In almost every sector, most respondents expect their organizations to increase their AI investment in the next year.',
  subtitle: 'Expected change in enterprise-wide investment in the next year', unit: PCT, showSum: true,
  series: [{ name: 'Increase by ≥30%', tone: 'c1' }, { name: 'Increase by 10–29%', tone: 'c2' }, { name: 'Increase by <10%', tone: 'c3' }],
  rows: sb([['Pharma and medical products', 8, 40, 27], ['Insurance', 17, 38, 16], ['Financial institutions', 8, 37, 24], ['Travel and logistics', 8, 32, 27], ['Energy and materials', 6, 21, 36], ['Consumer goods and retail', 5, 38, 19], ['Healthcare payers and providers', 7, 33, 22], ['Professional services', 4, 38, 19], ['Engineering and construction', 3, 27, 30], ['Technology', 13, 28, 18], ['Advanced manufacturing', 9, 27, 23], ['Media and telecom', 9, 34, 14], ['Public and social sector', 4, 14, 24]]),
  total: { label: 'Total', values: [8, 30, 23] }, source: SRC,
}));

// ── Exhibit 10: panelBars, two rows
draw('ex10-panel-bars', panelBars({
  exhibit: 10, title: 'High performers tend to set growth and/or innovation objectives for AI efforts, in addition to efficiency goals.',
  subtitle: 'Objectives of AI efforts at respondents’ organizations', unit: PCT,
  panels: [
    { title: 'Efficiency', sub: 'eg, reducing costs by automating workflows' },
    { title: 'Growth', sub: 'eg, increasing revenues through improved customer targeting or new product features' },
    { title: 'Innovation', sub: 'eg, creating new businesses or transforming business models' },
  ],
  rows: [{ label: 'AI high performers (n = 92)', values: [78, 74, 65], tone: 'c2' }, { label: 'All other respondents (n = 1,429)', values: [82, 47, 49], tone: 'b1' }],
  barHeight: 24, source: SRC,
}));

// ── Exhibit 11: dotRows
draw('ex11-dot-rows', dotRows({
  exhibit: 11, title: 'AI high performers are more likely than others to follow a range of AI-related best practices.',
  subtitle: 'Organizations engaging in each practice', unit: PCT,
  series: [{ name: 'All other respondents', tone: 'b1' }, { name: 'AI high performers', tone: 'c2' }],
  axis: { min: 0, max: 80, step: 10 },
  rows: [
    ['Strategy', 'Transformative ambition:', 'Expects to use AI for enterprise-wide transformative change', 17, 62],
    ['Strategy', 'Human in the loop:', 'We have determined how and when model outputs need a human in the loop (eg, human validation to ensure accuracy)', 27, 41],
    ['Strategy', 'Managing constraint:', 'We actively manage the costs of AI solution (ie, token use, compute, storage)', 25, 41],
    ['Talent', 'Strategic workforce planning:', 'We have completed a strategic workforce planning exercise', 13, 36],
    ['Talent', 'Performance management:', 'Employees’ use of AI is a factor in performance management processes', 27, 37],
    ['Operating model', 'Workflow redesign:', 'Fundamentally redesigned workflows because of its use of AI', 25, 73],
    ['Operating model', 'Transformation office:', 'We have a “transformation office” or equivalent with the authority to accelerate scaling of AI solutions and remove bottlenecks', 21, 25],
    ['Data', 'Iterative solution development:', 'We have a semantic layer and/or knowledge graph for the company’s data', 13, 35],
    ['Adoption and scaling', 'Role model:', 'Senior leaders in our organization demonstrate true ownership of, and commitment to, its AI initiatives', 32, 65],
    ['Adoption and scaling', 'Budget commitment:', 'Spends more than 15% of information and communication technology budget on AI technologies', 16, 37],
    ['Adoption and scaling', 'Tracking impact:', 'We have defined processes to quantify the impact of our AI initiatives', 20, 40],
  ].map(([group, label, text, a, b]) => ({ group, label, text, values: [a, b] })),
  notes: ['Dot positions measured from the published chart, ±1 point.'], source: SRC,
}));

// ── Exhibits 12–14: groupColumns
const gc = (pairs) => pairs.map(([label, ...values]) => ({ label, values }));
draw('ex12-group-columns', groupColumns({
  exhibit: 12, title: 'In most business functions, high performers are much more likely than others are to have reached the scaling phase with AI agents.',
  subtitle: 'AI agent use that has reached the scaling phase', unit: PCT, series: HP,
  groups: gc([['Knowledge management', 32, 10], ['Software engineering', 30, 9], ['IT', 28, 10], ['Service operations', 26, 8], ['Marketing and sales', 26, 7], ['Product/service development', 24, 8], ['Strategy and corporate finance', 17, 4], ['HR', 16, 6], ['Risk', 15, 4], ['Manufacturing', 7, 3], ['Supply chain management', 4, 5]]),
  source: SRC,
}));
draw('ex13-group-columns', groupColumns({
  exhibit: 13, title: 'High performers are scaling a wider range of AI tools than others are.',
  subtitle: 'Share of respondents’ organizations reaching the scaling phase with given AI tools', unit: PCT, series: HP,
  groups: gc([['AI chatbots', 77, 45], ['Specialized AI tools', 44, 24], ['Software coding agents', 40, 20], ['Other AI agents', 40, 15], ['Other AI technologies', 36, 16]]),
  brackets: [{ from: 2, to: 3, label: 'Agentic AI' }], source: SRC,
}));
draw('ex14-group-columns', groupColumns({
  exhibit: 14, title: 'For AI high performers, AI operating costs (including tokens) have most commonly constrained the use of software coding agents.',
  subtitle: 'Use of the given AI tool has been constrained by costs at respondents’ organizations', unit: PCT, series: HP,
  groups: gc([['Software coding agents', 18, 6], ['AI chatbots', 10, 9], ['Other AI agents', 8, 9], ['Specialized AI tools', 6, 6], ['Other AI technologies', 5, 4]]),
  source: SRC,
}));

// ── Exhibit 15: groupColumns as small multiples
draw('ex15-group-panels', groupColumns({
  exhibit: 15, title: 'High performers report working to mitigate more AI-related risks than others do.',
  subtitle: 'AI-related risks that respondents’ organizations are working to mitigate', unit: PCT, series: HP,
  panels: [
    ['Inaccuracy', 52, 53], ['Cybersecurity (AI-driven social engineering)', 41, 43], ['Unauthorized or unintended action', 45, 33],
    ['Explainability', 33, 24], ['Cybersecurity (AI-driven exploitation of technical vulnerabilities)', 56, 46],
    ['Intellectual property infringement', 47, 40], ['Regulatory compliance', 41, 39], ['Equity and fairness', 27, 19],
    ['Personal/individual privacy', 33, 36], ['Workforce/labor displacement', 15, 14], ['Organizational reputation', 32, 23],
    ['Environmental impact', 12, 9], ['Physical safety', 7, 7], ['National security', 9, 9], ['Political stability', 3, 4],
    ['Don’t know/not applicable', 4, 7],
  ].map(([title, a, b]) => ({ title, values: [a, b] })),
  perRow: 8, source: SRC,
}));

// ── Exhibits 16, 17A–C: diverging shareBars
const SCALE = [
  { name: 'Decrease by >20%', tone: 'b1' }, { name: 'Decrease by 11–20%', tone: 'b2' }, { name: 'Decrease by 3–10%', tone: 'b4' },
  { name: 'Little or no change', tone: 'g1' }, { name: 'Increase by 3–10%', tone: 'c3' }, { name: 'Increase by 11–20%', tone: 'c2' },
  { name: 'Increase by >20%', tone: 'c1' }, { name: 'Don’t know', tone: 'g2', apart: true },
];
draw('ex16-share-bars-sums', shareBars({
  exhibit: 16, title: 'Last year’s respondents overestimated AI’s impact on head count, and expected reductions in the next year are larger still.',
  subtitle: 'Expected change in number of employees across the enterprise as a result of AI in the next year', unit: PCT,
  series: SCALE, labelsAbove: true, sums: [{ from: 0, to: 2 }, { from: 4, to: 6 }],
  rows: [
    { label: '2025 expectation for next year', values: [4, 8, 20, 43, 9, 3, 2, 12] },
    { label: '2026 reported change over the year', values: [2, 4, 8, 66, 4, 2, 1, 13] },
    { label: '2026 expectation for next year', values: [4, 10, 26, 43, 7, 2, 1, 8] },
  ],
  notes: ['Figures do not sum to 100%, because of rounding.'], source: 'Surveys on the state of AI, 2025 and 2026',
}));

// The PDF's text layer runs adjacent one-digit cells together ("2 2" reads "22")
// and drops empty cells, so these rows were split by hand: each has 8 values.
const FN = ['Service operations', 'Supply chain management', 'Marketing and sales', 'Software engineering', 'Human resources', 'Manufacturing', 'IT', 'Strategy and corporate finance', 'Knowledge management', 'Risk', 'Product/service development'];
const by = (table) => table.map((values, i) => ({ label: FN[i], values }));
draw('ex17a-share-bars', shareBars({
  exhibit: '17A', title: 'In 2025, respondents most often expected to see head count reductions within service operations and supply chain management.',
  subtitle: 'Expected change in organizations’ workforce size over the next year due to AI in the given business functions', unit: '% of respondents in 2025 survey', series: SCALE,
  rows: by([
    [6, 12, 21, 38, 7, 2, 2, 12], [2, 7, 24, 40, 7, 1, 1, 18], [5, 7, 21, 42, 7, 3, 2, 14], [4, 7, 20, 30, 13, 4, 4, 17],
    [4, 9, 18, 42, 5, 1, 1, 20], [3, 0, 27, 46, 6, 3, 1, 15], [5, 8, 16, 37, 15, 4, 1, 15], [5, 7, 16, 45, 10, 1, 2, 13],
    [7, 5, 15, 43, 11, 2, 1, 16], [3, 8, 16, 46, 9, 1, 1, 16], [4, 6, 15, 44, 11, 3, 2, 15],
  ]),
  source: 'Survey on the state of AI, June 25–July 29, 2025',
}));
draw('ex17b-share-bars', shareBars({
  exhibit: '17B', title: 'The share of respondents reporting head count changes in many functions is smaller than the share in 2025 who predicted changes.',
  subtitle: 'Reported percent change in employees over the past year due to AI in the given business functions', unit: '% of respondents in 2026 survey', series: SCALE,
  rows: by([
    [3, 5, 16, 54, 4, 1, 1, 16], [1, 3, 19, 51, 3, 1, 0, 21], [2, 3, 9, 58, 5, 1, 0, 22], [4, 6, 12, 45, 7, 2, 2, 22],
    [3, 5, 14, 52, 2, 1, 0, 22], [2, 0, 11, 54, 3, 3, 0, 26], [2, 5, 14, 53, 5, 2, 0, 19], [2, 3, 10, 61, 5, 1, 0, 18],
    [3, 2, 6, 64, 6, 2, 1, 15], [0, 6, 11, 62, 1, 2, 1, 18], [3, 6, 11, 54, 6, 2, 1, 18],
  ]),
  source: SRC,
}));
draw('ex17c-share-bars', shareBars({
  exhibit: '17C', title: 'While expectations for head count reductions have increased, a plurality continue to expect no change in many functions.',
  subtitle: 'Expected percent change in employees over the next year due to AI in the given business functions', unit: '% of respondents in 2026 survey', series: SCALE,
  rows: by([
    [8, 11, 25, 37, 5, 2, 1, 11], [6, 6, 26, 41, 4, 1, 2, 14], [5, 6, 20, 47, 8, 1, 1, 12], [8, 11, 17, 36, 7, 4, 2, 15],
    [7, 8, 20, 48, 2, 2, 1, 13], [4, 5, 28, 43, 2, 1, 1, 16], [5, 9, 23, 43, 6, 2, 0, 12], [6, 7, 19, 53, 3, 1, 0, 10],
    [5, 8, 15, 50, 7, 2, 2, 11], [3, 8, 16, 52, 7, 1, 0, 13], [6, 8, 16, 46, 8, 1, 1, 14],
  ]),
  source: SRC,
}));
